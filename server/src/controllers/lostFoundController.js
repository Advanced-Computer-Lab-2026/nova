import mongoose from 'mongoose';
import Conversation from '../models/Conversation.js';
import LostFoundItem from '../models/LostFoundItem.js';
import User from '../models/User.js';
import Role from '../data/enums/role.enum.js';
import { createNotification } from '../services/notificationService.js';
import { discardRequestFiles, sendStoredFile, storedFileInfo } from '../services/uploadService.js';

export const LOST_FOUND_FOLDER = 'lost-found';
const LISTING_DAYS = 30;
const isId = (value) => mongoose.Types.ObjectId.isValid(value) && String(new mongoose.Types.ObjectId(value)) === String(value);
const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);
const STUDENT_ROLES = [Role.NORMAL_STUDENT, Role.ADVISING_STUDENT];

// 4.9 Approved listings that were not resolved within a month expire (checked before each read).
export async function expireOldListings() {
  await LostFoundItem.updateMany({ status: 'approved', expiresAt: { $lte: new Date() } }, { $set: { status: 'expired' } });
}

function shapeItem(item, viewer, extra = {}) {
  return {
    id: item._id,
    description: item.description,
    location: item.location,
    status: item.status,
    rejectionReason: item.status === 'rejected' ? item.rejectionReason : undefined,
    submittedAt: item.createdAt,
    approvedAt: item.approvedAt ?? null,
    expiresAt: item.expiresAt ?? null,
    returnedAt: item.returnedAt ?? null,
    isMine: sameId(item.finder, viewer._id),
    photoVersion: item.updatedAt ? new Date(item.updatedAt).getTime() : null,
    ...extra
  };
}

// 4.1 Submit a found item (photo, description, place) for admin review.
export async function submitItem(req, res) {
  const description = String(req.body?.description ?? '').trim();
  const location = String(req.body?.location ?? '').trim();
  const fields = {};
  if (!req.file) fields.photo = 'Add a photo of the item.';
  if (!description) fields.description = 'Describe the item.';
  else if (description.length > 600) fields.description = 'Keep the description under 600 characters.';
  if (!location) fields.location = 'Enter where you found it.';
  else if (location.length > 160) fields.location = 'Keep the location under 160 characters.';
  if (Object.keys(fields).length) {
    await discardRequestFiles(LOST_FOUND_FOLDER, req);
    return res.status(400).json({ message: 'Check the highlighted fields.', fields });
  }
  const item = await LostFoundItem.create({ finder: req.user._id, description, location, photo: storedFileInfo(req.file) });
  const admins = await User.find({ role: Role.ADMINISTRATOR, isActive: true }).select('_id').lean();
  await Promise.all(admins.map((admin) => createNotification({
    recipient: admin._id,
    title: 'Lost and Found item to review',
    message: `${req.user.fullName} submitted a found item: ${description.slice(0, 60)}`,
    type: 'lost_found_pending',
    relatedEntity: { model: 'LostFoundItem', id: item._id }
  })));
  return res.status(201).json({ message: 'Submitted for review. You will be notified when an admin decides.', item: shapeItem(item, req.user) });
}

// 4.3 My submissions with their status (and the reason for a rejection).
export async function listMyItems(req, res) {
  await expireOldListings();
  const items = await LostFoundItem.find({ finder: req.user._id }).sort({ createdAt: -1 }).lean();
  const openClaims = await Conversation.aggregate([
    { $match: { kind: 'lost_found', lostFoundItem: { $in: items.map((item) => item._id) } } },
    { $group: { _id: '$lostFoundItem', active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } }, reportedReturned: { $sum: { $cond: [{ $eq: ['$outcome', 'claimant_reported_returned'] }, 1, 0] } } } }
  ]);
  const claimsByItem = new Map(openClaims.map((entry) => [String(entry._id), entry]));
  return res.json({
    items: items.map((item) => shapeItem(item, req.user, {
      activeClaims: claimsByItem.get(String(item._id))?.active ?? 0,
      claimantReportedReturned: (claimsByItem.get(String(item._id))?.reportedReturned ?? 0) > 0
    }))
  });
}

// 4.4 Approved, unexpired, unreturned listings for everyone browsing.
export async function listApprovedItems(req, res) {
  await expireOldListings();
  const items = await LostFoundItem.find({ status: 'approved' }).sort({ approvedAt: -1 }).lean();
  const myChats = await Conversation.find({ kind: 'lost_found', participants: req.user._id, status: 'active', lostFoundItem: { $in: items.map((item) => item._id) } }).select('lostFoundItem').lean();
  const chatByItem = new Map(myChats.map((chat) => [String(chat.lostFoundItem), chat._id]));
  return res.json({ items: items.map((item) => shapeItem(item, req.user, { myClaimConversationId: chatByItem.get(String(item._id)) ?? null })) });
}

export async function getItemPhoto(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid item id.' });
  const item = await LostFoundItem.findById(req.params.id).lean();
  if (!item) return res.status(404).json({ message: 'Item not found.' });
  const canSee = item.status === 'approved' || sameId(item.finder, req.user._id) || req.user.role === Role.ADMINISTRATOR
    || await Conversation.exists({ kind: 'lost_found', lostFoundItem: item._id, participants: req.user._id });
  if (!canSee) return res.status(404).json({ message: 'Item not found.' });
  return sendStoredFile(res, LOST_FOUND_FOLDER, item.photo);
}

// 4.2 Admin review queue.
export async function listForReview(req, res) {
  await expireOldListings();
  const status = ['pending', 'approved', 'rejected', 'returned', 'expired', 'all'].includes(req.query.status) ? req.query.status : 'pending';
  const items = await LostFoundItem.find(status === 'all' ? {} : { status }).populate('finder', 'fullName email student.studentId').populate('reviewedBy', 'fullName')
    .sort({ createdAt: status === 'pending' ? 1 : -1 }).lean();
  const counts = await LostFoundItem.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
  return res.json({
    items: items.map((item) => shapeItem(item, req.user, {
      rejectionReason: item.rejectionReason ?? null,
      finder: item.finder ? { id: item.finder._id, fullName: item.finder.fullName, email: item.finder.email, studentId: item.finder.student?.studentId ?? null } : null,
      reviewedBy: item.reviewedBy?.fullName ?? null,
      reviewedAt: item.reviewedAt ?? null
    })),
    counts: Object.fromEntries(counts.map((entry) => [entry._id, entry.count]))
  });
}

export async function reviewItem(req, res) {
  const { decision } = req.body ?? {};
  const reason = String(req.body?.reason ?? '').trim();
  if (!['approve', 'reject'].includes(decision)) return res.status(400).json({ message: 'Choose approve or reject.' });
  if (decision === 'reject' && !reason) return res.status(400).json({ message: 'Give the finder a reason for the rejection.', fields: { reason: 'Give a reason.' } });
  if (reason.length > 500) return res.status(400).json({ message: 'Keep the reason under 500 characters.' });
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid item id.' });
  const now = new Date();
  const update = decision === 'approve'
    ? { status: 'approved', approvedAt: now, expiresAt: new Date(now.getTime() + LISTING_DAYS * 86400000), reviewedBy: req.user._id, reviewedAt: now }
    : { status: 'rejected', rejectionReason: reason, reviewedBy: req.user._id, reviewedAt: now };
  const item = await LostFoundItem.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { $set: update }, { returnDocument: 'after' });
  if (!item) {
    const exists = await LostFoundItem.exists({ _id: req.params.id });
    return res.status(exists ? 409 : 404).json({ message: exists ? 'This submission was already reviewed.' : 'Item not found.' });
  }
  await createNotification({
    recipient: item.finder,
    title: decision === 'approve' ? 'Your found item is listed' : 'Your found item was not approved',
    message: decision === 'approve'
      ? 'Your Lost and Found submission was approved and is now on the Lost and Found page for one month.'
      : `Your Lost and Found submission was rejected: ${reason}`,
    type: 'lost_found_review',
    relatedEntity: { model: 'LostFoundItem', id: item._id }
  });
  return res.json({ message: decision === 'approve' ? 'Approved. The item is now public.' : 'Rejected. The finder was told why.', item: shapeItem(item, req.user) });
}

// 4.5 "This might be mine": a temporary private chat with the finder (no connection needed).
export async function claimItem(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid item id.' });
  await expireOldListings();
  const item = await LostFoundItem.findById(req.params.id);
  if (!item || item.status !== 'approved') return res.status(404).json({ message: 'This item is no longer listed.' });
  if (sameId(item.finder, req.user._id)) return res.status(400).json({ message: 'You found this item yourself.' });
  let conversation = await Conversation.findOne({ kind: 'lost_found', lostFoundItem: item._id, participants: req.user._id, status: 'active' });
  // An earlier, finished chat about the same item is reopened (one conversation per claimant and item).
  if (!conversation) {
    conversation = await Conversation.findOneAndUpdate(
      { kind: 'lost_found', lostFoundItem: item._id, participants: req.user._id, status: 'closed' },
      { $set: { status: 'active', lastMessageAt: new Date() }, $unset: { closedAt: '', closedBy: '', outcome: '' } },
      { returnDocument: 'after', sort: { updatedAt: -1 } }
    );
  }
  if (!conversation) {
    conversation = await Conversation.create({ kind: 'lost_found', lostFoundItem: item._id, participants: [req.user._id, item.finder], lastMessageAt: new Date() });
    await createNotification({
      recipient: item.finder,
      title: 'Someone thinks they lost your found item',
      message: `${req.user.fullName} selected "This might be mine" on: ${item.description.slice(0, 60)}`,
      type: 'lost_found_claim',
      relatedEntity: { model: 'Conversation', id: conversation._id }
    });
  }
  return res.status(201).json({ message: 'Chat opened with the finder.', conversationId: conversation._id });
}

// 4.6 / 4.7 / 4.8 "Finish chat" with the answer to "Was the item returned to its owner?".
// - finder says yes: the item becomes Returned and leaves the public page; other claim chats close
// - claimant says yes: the chat closes and the finder is asked to confirm (the listing stays)
// - anyone says no: only this chat closes; the listing stays for the rest of its month
export async function finishClaimChat(req, res) {
  const { returned } = req.body ?? {};
  if (typeof returned !== 'boolean') return res.status(400).json({ message: 'Answer whether the item was returned to its owner.' });
  if (!isId(req.params.conversationId)) return res.status(400).json({ message: 'Invalid chat id.' });
  const conversation = await Conversation.findOne({ _id: req.params.conversationId, kind: 'lost_found', participants: req.user._id });
  if (!conversation) return res.status(404).json({ message: 'Chat not found.' });
  if (conversation.status === 'closed') return res.status(409).json({ message: 'This chat was already finished.' });
  const item = await LostFoundItem.findById(conversation.lostFoundItem);
  if (!item) return res.status(404).json({ message: 'The item of this chat no longer exists.' });
  const isFinder = sameId(item.finder, req.user._id);
  const otherId = conversation.participants.find((person) => !sameId(person, req.user._id));

  conversation.status = 'closed';
  conversation.closedAt = new Date();
  conversation.closedBy = req.user._id;
  conversation.outcome = !returned ? 'not_returned' : isFinder ? 'returned' : 'claimant_reported_returned';
  await conversation.save();

  if (returned && isFinder) {
    if (['approved', 'expired'].includes(item.status)) {
      item.status = 'returned';
      item.returnedAt = new Date();
      await item.save();
    }
    await Conversation.updateMany({ kind: 'lost_found', lostFoundItem: item._id, status: 'active' }, { $set: { status: 'closed', closedAt: new Date(), outcome: 'not_returned' } });
    await createNotification({ recipient: otherId, title: 'Item marked as returned', message: `${req.user.fullName} confirmed the item was handed back.`, type: 'lost_found_returned', relatedEntity: { model: 'Conversation', id: conversation._id } });
    return res.json({ message: 'Marked as returned. The listing was removed from the Lost and Found page.', itemStatus: item.status });
  }
  if (returned) {
    await createNotification({ recipient: item.finder, title: 'Confirm the item was returned', message: `${req.user.fullName} says the item was returned. Confirm it under My submissions to take the listing down.`, type: 'lost_found_confirm', relatedEntity: { model: 'LostFoundItem', id: item._id } });
    return res.json({ message: 'Chat finished. The finder was asked to confirm the return before the listing is removed.', itemStatus: item.status });
  }
  await createNotification({ recipient: otherId, title: 'Lost and Found chat finished', message: `${req.user.fullName} finished the chat: the item was not returned.`, type: 'lost_found_chat_closed', relatedEntity: { model: 'Conversation', id: conversation._id } });
  return res.json({ message: isFinder ? 'Chat finished. Your listing stays available to other possible owners.' : 'Chat finished. The listing stays available.', itemStatus: item.status });
}

// 4.8 The finder confirms the hand-back from My submissions.
export async function confirmReturned(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid item id.' });
  const item = await LostFoundItem.findOne({ _id: req.params.id, finder: req.user._id });
  if (!item) return res.status(404).json({ message: 'Item not found.' });
  if (!['approved', 'expired'].includes(item.status)) return res.status(409).json({ message: 'Only a listed item can be marked as returned.' });
  item.status = 'returned';
  item.returnedAt = new Date();
  await item.save();
  await Conversation.updateMany({ kind: 'lost_found', lostFoundItem: item._id, status: 'active' }, { $set: { status: 'closed', closedAt: new Date(), outcome: 'not_returned' } });
  return res.json({ message: 'Marked as returned. The listing was removed from the Lost and Found page.', item: shapeItem(item, req.user) });
}

export const studentRoles = STUDENT_ROLES;
