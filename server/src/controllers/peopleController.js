import mongoose from 'mongoose';
import Connection, { pairKeyOf } from '../models/Connection.js';
import User from '../models/User.js';
import { createNotification } from '../services/notificationService.js';
import { weeklyAvailability } from '../services/personalCalendarService.js';
import { discardRequestFiles, removeStoredFile, sendStoredFile, storedFileInfo } from '../services/uploadService.js';

export const PHOTO_FOLDER = 'profile-photos';
const isId = (value) => mongoose.Types.ObjectId.isValid(value) && String(new mongoose.Types.ObjectId(value)) === String(value);
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);

// The public card of a user, as other signed-in users see it.
export function userCard(user) {
  if (!user) return null;
  return {
    id: user._id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    bio: user.profile?.bio ?? '',
    hasPhoto: Boolean(user.profile?.photo?.storedName),
    photoVersion: user.profile?.photo?.updatedAt ? new Date(user.profile.photo.updatedAt).getTime() : null,
    major: user.student?.major ?? null,
    currentSemester: user.student?.currentSemester ?? null
  };
}

const CARD_FIELDS = 'fullName email role profile student.major student.currentSemester isActive';

// How the viewer is related to another user.
function relation(connection, viewerId) {
  if (!connection) return { status: 'none' };
  const otherId = sameId(connection.requester, viewerId) ? connection.recipient : connection.requester;
  return {
    connectionId: connection._id,
    status: connection.status,
    direction: sameId(connection.requester, viewerId) ? 'outgoing' : 'incoming',
    iShareSchedule: connection.scheduleSharedBy.some((id) => sameId(id, viewerId)),
    theyShareSchedule: connection.scheduleSharedBy.some((id) => sameId(id, otherId))
  };
}

export async function findAcceptedConnection(firstUserId, secondUserId) {
  return Connection.findOne({ pairKey: pairKeyOf(firstUserId, secondUserId), status: 'accepted' });
}

// ---- 2.1 My profile: picture and bio ----
export async function getMyProfile(req, res) {
  return res.json({ profile: userCard(req.user) });
}

export async function updateMyProfile(req, res) {
  const { bio } = req.body ?? {};
  if (typeof bio !== 'string') return res.status(400).json({ message: 'Write a bio (it can be empty).' });
  if (bio.trim().length > 300) return res.status(400).json({ message: 'The bio can be at most 300 characters.' });
  req.user.set('profile.bio', bio.trim());
  await req.user.save();
  return res.json({ message: 'Profile saved.', profile: userCard(req.user) });
}

export async function uploadMyPhoto(req, res) {
  if (!req.file) return res.status(400).json({ message: 'Choose a picture to upload.' });
  const previous = req.user.profile?.photo?.storedName;
  try {
    req.user.set('profile.photo', { ...storedFileInfo(req.file), updatedAt: new Date() });
    await req.user.save();
  } catch (error) {
    await discardRequestFiles(PHOTO_FOLDER, req);
    throw error;
  }
  if (previous) await removeStoredFile(PHOTO_FOLDER, previous);
  return res.json({ message: 'Profile picture updated.', profile: userCard(req.user) });
}

export async function removeMyPhoto(req, res) {
  const previous = req.user.profile?.photo?.storedName;
  req.user.set('profile.photo', undefined);
  await req.user.save();
  if (previous) await removeStoredFile(PHOTO_FOLDER, previous);
  return res.json({ message: 'Profile picture removed.', profile: userCard(req.user) });
}

export async function getUserPhoto(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid user id.' });
  const user = await User.findById(req.params.id).select('profile.photo isActive').lean();
  if (!user?.profile?.photo?.storedName) return res.status(404).json({ message: 'This user has no profile picture.' });
  return sendStoredFile(res, PHOTO_FOLDER, user.profile.photo);
}

// ---- 2.2 Find users and view a profile ----
export async function searchUsers(req, res) {
  const search = String(req.query.search ?? '').trim();
  if (search.length < 2) return res.json({ users: [] });
  const pattern = new RegExp(escapeRegex(search), 'i');
  const users = await User.find({
    _id: { $ne: req.user._id },
    isActive: true,
    $or: [{ fullName: pattern }, { email: pattern }, { 'student.studentId': pattern }]
  }).select(CARD_FIELDS).sort({ fullName: 1 }).limit(20).lean();
  const connections = await Connection.find({ pairKey: { $in: users.map((user) => pairKeyOf(user._id, req.user._id)) } }).lean();
  const byPair = new Map(connections.map((connection) => [connection.pairKey, connection]));
  return res.json({
    users: users.map((user) => ({ ...userCard(user), relation: relation(byPair.get(pairKeyOf(user._id, req.user._id)), req.user._id) }))
  });
}

export async function getUserProfile(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid user id.' });
  const user = await User.findOne({ _id: req.params.id, isActive: true }).select(CARD_FIELDS).lean();
  if (!user) return res.status(404).json({ message: 'User not found.' });
  const connection = sameId(user._id, req.user._id) ? null : await Connection.findOne({ pairKey: pairKeyOf(user._id, req.user._id) }).lean();
  return res.json({ user: { ...userCard(user), relation: sameId(user._id, req.user._id) ? { status: 'self' } : relation(connection, req.user._id) } });
}

// ---- 2.2 / 2.3 Connection requests ----
export async function sendConnectionRequest(req, res) {
  const { userId } = req.body ?? {};
  if (!isId(userId)) return res.status(400).json({ message: 'Choose the user to connect with.' });
  if (sameId(userId, req.user._id)) return res.status(400).json({ message: 'You cannot connect with yourself.' });
  const recipient = await User.findOne({ _id: userId, isActive: true }).select('fullName');
  if (!recipient) return res.status(404).json({ message: 'User not found.' });

  const pairKey = pairKeyOf(userId, req.user._id);
  const existing = await Connection.findOne({ pairKey });
  if (existing?.status === 'accepted') return res.status(409).json({ message: `You are already connected with ${recipient.fullName}.` });
  if (existing?.status === 'pending') {
    return res.status(409).json({
      message: sameId(existing.requester, req.user._id)
        ? `Your request to ${recipient.fullName} is still waiting for an answer.`
        : `${recipient.fullName} already sent you a request. Accept it from your requests.`
    });
  }

  let connection;
  try {
    connection = existing
      ? Object.assign(existing, { requester: req.user._id, recipient: userId, status: 'pending', respondedAt: undefined, scheduleSharedBy: [] })
      : new Connection({ requester: req.user._id, recipient: userId, pairKey });
    await connection.save();
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A request between you two already exists.' });
    throw error;
  }
  await createNotification({
    recipient: userId,
    title: 'New connection request',
    message: `${req.user.fullName} wants to connect with you.`,
    type: 'connection_request',
    relatedEntity: { model: 'Connection', id: connection._id }
  });
  return res.status(201).json({ message: `Request sent to ${recipient.fullName}.`, connectionId: connection._id });
}

export async function listConnections(req, res) {
  const me = req.user._id;
  const connections = await Connection.find({ $or: [{ requester: me }, { recipient: me }], status: { $in: ['pending', 'accepted'] } })
    .populate('requester recipient', CARD_FIELDS).sort({ updatedAt: -1 }).lean();
  const shaped = connections.map((connection) => {
    const other = sameId(connection.requester, me) ? connection.recipient : connection.requester;
    return { id: connection._id, user: userCard(other), since: connection.respondedAt ?? connection.createdAt, requestedAt: connection.createdAt, ...relation(connection, me) };
  });
  return res.json({
    connections: shaped.filter((item) => item.status === 'accepted'),
    incoming: shaped.filter((item) => item.status === 'pending' && item.direction === 'incoming'),
    outgoing: shaped.filter((item) => item.status === 'pending' && item.direction === 'outgoing')
  });
}

export async function respondToConnection(req, res) {
  const { decision } = req.body ?? {};
  if (!['accept', 'decline'].includes(decision)) return res.status(400).json({ message: 'Choose accept or decline.' });
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid request id.' });
  const connection = await Connection.findOne({ _id: req.params.id, recipient: req.user._id });
  if (!connection) return res.status(404).json({ message: 'Connection request not found.' });
  if (connection.status !== 'pending') return res.status(409).json({ message: 'This request was already answered.' });
  connection.status = decision === 'accept' ? 'accepted' : 'declined';
  connection.respondedAt = new Date();
  await connection.save();
  if (decision === 'accept') {
    await createNotification({
      recipient: connection.requester,
      title: 'Connection request accepted',
      message: `${req.user.fullName} accepted your connection request. You can now message each other.`,
      type: 'connection_accepted',
      relatedEntity: { model: 'Connection', id: connection._id }
    });
  }
  return res.json({ message: decision === 'accept' ? 'Request accepted.' : 'Request declined.' });
}

// Cancels my pending request, or (2.7) removes an accepted connection: schedule access ends in both
// directions and the regular conversation stays readable but closed to new messages.
export async function removeConnection(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid connection id.' });
  const connection = await Connection.findOne({ _id: req.params.id, $or: [{ requester: req.user._id }, { recipient: req.user._id }] });
  if (!connection || connection.status === 'declined') return res.status(404).json({ message: 'Connection not found.' });
  if (connection.status === 'pending' && !sameId(connection.requester, req.user._id)) {
    return res.status(409).json({ message: 'Accept or decline this request instead.' });
  }
  const wasAccepted = connection.status === 'accepted';
  await connection.deleteOne();
  return res.json({ message: wasAccepted ? 'Connection removed.' : 'Request cancelled.' });
}

// ---- 2.4 / 2.6 Grant or revoke schedule access for one connection ----
export async function setScheduleAccess(req, res) {
  const { grant } = req.body ?? {};
  if (typeof grant !== 'boolean') return res.status(400).json({ message: 'Say whether to grant or revoke access.' });
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid connection id.' });
  const connection = await Connection.findOne({ _id: req.params.id, status: 'accepted', $or: [{ requester: req.user._id }, { recipient: req.user._id }] });
  if (!connection) return res.status(404).json({ message: 'Connection not found.' });
  const already = connection.scheduleSharedBy.some((id) => sameId(id, req.user._id));
  if (grant && !already) connection.scheduleSharedBy.push(req.user._id);
  if (!grant) connection.scheduleSharedBy = connection.scheduleSharedBy.filter((id) => !sameId(id, req.user._id));
  await connection.save();
  const otherId = sameId(connection.requester, req.user._id) ? connection.recipient : connection.requester;
  if (grant && !already) {
    await createNotification({
      recipient: otherId,
      title: 'Schedule shared with you',
      message: `${req.user.fullName} shared their weekly availability with you.`,
      type: 'schedule_access_granted',
      relatedEntity: { model: 'User', id: req.user._id }
    });
  }
  return res.json({ message: grant ? 'Schedule access granted.' : 'Schedule access revoked.', iShareSchedule: grant });
}

// ---- 2.5 View a connection's free and busy times (checked on every request, so a revoked or
// removed connection cannot keep using an old link) ----
export async function getUserAvailability(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid user id.' });
  const owner = await User.findOne({ _id: req.params.id, isActive: true }).select('fullName');
  if (!owner) return res.status(404).json({ message: 'User not found.' });
  if (!sameId(owner._id, req.user._id)) {
    const connection = await findAcceptedConnection(owner._id, req.user._id);
    if (!connection || !connection.scheduleSharedBy.some((id) => sameId(id, owner._id))) {
      return res.status(403).json({ message: `${owner.fullName} has not shared their schedule with you.` });
    }
  }
  const availability = await weeklyAvailability(owner._id);
  return res.json({ user: { id: owner._id, fullName: owner.fullName }, availability });
}
