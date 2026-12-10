import mongoose from 'mongoose';
import { pairKeyOf } from '../models/Connection.js';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import User from '../models/User.js';
import '../models/LostFoundItem.js';
import { createNotification } from '../services/notificationService.js';
import { discardRequestFiles, IMAGE_TYPES, removeStoredFile, sendStoredFile, storedFileInfo } from '../services/uploadService.js';
import { findAcceptedConnection, userCard } from './peopleController.js';

export const ATTACHMENT_FOLDER = 'message-attachments';
const isId = (value) => mongoose.Types.ObjectId.isValid(value) && String(new mongoose.Types.ObjectId(value)) === String(value);
const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);
const CARD_FIELDS = 'fullName email role profile student.major student.currentSemester';
const MESSAGE_PAGE = 300;

const otherParticipant = (conversation, viewerId) => conversation.participants.find((person) => !sameId(person, viewerId));

// Whether the viewer may send in this conversation now, and if not, why (shown under the box).
async function sendingState(conversation, viewer) {
  const other = otherParticipant(conversation, viewer._id);
  const otherName = other?.fullName ?? 'This user';
  if (conversation.status === 'closed') return { canSend: false, reason: 'This chat was finished. It stays here to read.' };
  if (conversation.blockedBy) {
    return sameId(conversation.blockedBy, viewer._id)
      ? { canSend: false, reason: `You blocked ${otherName}. Unblock them to send messages again.` }
      : { canSend: false, reason: `${otherName} has blocked you.` };
  }
  if (conversation.kind === 'direct') {
    const connection = await findAcceptedConnection(viewer._id, other?._id ?? other);
    if (!connection) return { canSend: false, reason: `You are no longer connected with ${otherName}. Connect again to send new messages.` };
  }
  return { canSend: true, reason: '' };
}

function shapeMessage(message, viewerId, names) {
  const base = { id: message._id, sender: message.sender, mine: sameId(message.sender, viewerId), sentAt: message.createdAt };
  if (message.deletedAt) {
    return { ...base, deleted: true, deletedAt: message.deletedAt, deletedBy: { id: message.deletedBy, fullName: names.get(String(message.deletedBy)) ?? 'A participant', isMe: sameId(message.deletedBy, viewerId) }, text: '', attachments: [] };
  }
  return {
    ...base,
    deleted: false,
    text: message.text,
    attachments: message.attachments.map((file) => ({ id: file._id, kind: file.kind, originalName: file.originalName, mimeType: file.mimeType, size: file.size }))
  };
}

async function shapeConversation(conversation, viewer, { lastMessage } = {}) {
  const other = otherParticipant(conversation, viewer._id);
  const myRead = conversation.readState?.find((entry) => sameId(entry.user, viewer._id))?.at ?? new Date(0);
  const unreadCount = await Message.countDocuments({ conversation: conversation._id, sender: { $ne: viewer._id }, createdAt: { $gt: myRead }, deletedAt: { $exists: false } });
  const state = await sendingState(conversation, viewer);
  return {
    id: conversation._id,
    kind: conversation.kind,
    status: conversation.status,
    outcome: conversation.outcome ?? null,
    otherUser: userCard(other),
    lostFoundItem: conversation.lostFoundItem && conversation.lostFoundItem._id
      ? { id: conversation.lostFoundItem._id, description: conversation.lostFoundItem.description, status: conversation.lostFoundItem.status, isFinder: sameId(conversation.lostFoundItem.finder, viewer._id) }
      : null,
    muted: conversation.mutedBy.some((id) => sameId(id, viewer._id)),
    blocked: conversation.blockedBy ? { byMe: sameId(conversation.blockedBy, viewer._id), at: conversation.blockedAt } : null,
    lastMessageAt: conversation.lastMessageAt ?? conversation.createdAt,
    lastMessage: lastMessage
      ? { mine: sameId(lastMessage.sender, viewer._id), deleted: Boolean(lastMessage.deletedAt), text: lastMessage.text, attachmentCount: lastMessage.attachments?.length ?? 0 }
      : null,
    unreadCount,
    ...state
  };
}

async function loadConversationFor(viewer, id) {
  if (!isId(id)) return { error: [400, 'Invalid conversation id.'] };
  const conversation = await Conversation.findOne({ _id: id, participants: viewer._id })
    .populate('participants', CARD_FIELDS)
    .populate('lostFoundItem', 'description status finder');
  if (!conversation) return { error: [404, 'Conversation not found.'] };
  return { conversation };
}

// 1.5 My conversations, newest first.
export async function listConversations(req, res) {
  const conversations = await Conversation.find({ participants: req.user._id })
    .populate('participants', CARD_FIELDS).populate('lostFoundItem', 'description status finder')
    .sort({ lastMessageAt: -1, updatedAt: -1 });
  const lastMessages = await Message.aggregate([
    { $match: { conversation: { $in: conversations.map((conversation) => conversation._id) } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$conversation', message: { $first: '$$ROOT' } } }
  ]);
  const lastByConversation = new Map(lastMessages.map((entry) => [String(entry._id), entry.message]));
  const shaped = await Promise.all(conversations.map((conversation) => shapeConversation(conversation, req.user, { lastMessage: lastByConversation.get(String(conversation._id)) })));
  return res.json({ conversations: shaped });
}

// 1.1 Open (or start) the regular conversation with an accepted connection.
export async function openDirectConversation(req, res) {
  const { userId } = req.body ?? {};
  if (!isId(userId) || sameId(userId, req.user._id)) return res.status(400).json({ message: 'Choose a connection to message.' });
  const other = await User.findOne({ _id: userId, isActive: true }).select('fullName');
  if (!other) return res.status(404).json({ message: 'User not found.' });
  const pairKey = pairKeyOf(userId, req.user._id);
  let conversation = await Conversation.findOne({ kind: 'direct', pairKey });
  if (!conversation) {
    const connection = await findAcceptedConnection(userId, req.user._id);
    if (!connection) return res.status(403).json({ message: `Connect with ${other.fullName} before starting a conversation.` });
    try {
      conversation = await Conversation.create({ kind: 'direct', pairKey, participants: [req.user._id, userId], lastMessageAt: new Date() });
    } catch (error) {
      if (error.code !== 11000) throw error;
      conversation = await Conversation.findOne({ kind: 'direct', pairKey });
    }
  }
  return res.status(201).json({ conversationId: conversation._id });
}

// 1.5 The conversation with its whole history; opening it marks it read.
export async function getConversation(req, res) {
  const { conversation, error } = await loadConversationFor(req.user, req.params.id);
  if (error) return res.status(error[0]).json({ message: error[1] });
  const messages = await Message.find({ conversation: conversation._id }).sort({ createdAt: -1 }).limit(MESSAGE_PAGE).lean();
  messages.reverse();
  const names = new Map(conversation.participants.map((person) => [String(person._id), person.fullName]));
  await Conversation.updateOne({ _id: conversation._id, 'readState.user': req.user._id }, { $set: { 'readState.$.at': new Date() } })
    .then(async (result) => { if (!result.matchedCount) await Conversation.updateOne({ _id: conversation._id }, { $push: { readState: { user: req.user._id, at: new Date() } } }); });
  conversation.readState = [...(conversation.readState ?? []).filter((entry) => !sameId(entry.user, req.user._id)), { user: req.user._id, at: new Date() }];
  return res.json({
    conversation: await shapeConversation(conversation, req.user),
    messages: messages.map((message) => shapeMessage(message, req.user._id, names))
  });
}

// 1.1 / 1.2 Send a message with optional pictures and documents; 1.4 notify the other person.
export async function sendMessage(req, res) {
  const { conversation, error } = await loadConversationFor(req.user, req.params.id);
  if (error) { await discardRequestFiles(ATTACHMENT_FOLDER, req); return res.status(error[0]).json({ message: error[1] }); }
  const text = String(req.body?.text ?? '').trim();
  const files = req.files ?? [];
  if (!text && files.length === 0) return res.status(400).json({ message: 'Write a message or attach a file.' });
  if (text.length > 4000) { await discardRequestFiles(ATTACHMENT_FOLDER, req); return res.status(400).json({ message: 'A message can be at most 4000 characters.' }); }
  const state = await sendingState(conversation, req.user);
  if (!state.canSend) { await discardRequestFiles(ATTACHMENT_FOLDER, req); return res.status(403).json({ message: state.reason }); }

  const message = await Message.create({
    conversation: conversation._id,
    sender: req.user._id,
    text,
    attachments: files.map((file) => ({ ...storedFileInfo(file), kind: IMAGE_TYPES.includes(file.mimetype) ? 'image' : 'document' }))
  });
  const now = message.createdAt;
  await Conversation.updateOne({ _id: conversation._id }, { $set: { lastMessageAt: now } });
  await Conversation.updateOne({ _id: conversation._id, 'readState.user': req.user._id }, { $set: { 'readState.$.at': now } })
    .then(async (result) => { if (!result.matchedCount) await Conversation.updateOne({ _id: conversation._id }, { $push: { readState: { user: req.user._id, at: now } } }); });

  const recipient = otherParticipant(conversation, req.user._id);
  if (recipient && !conversation.mutedBy.some((id) => sameId(id, recipient._id))) {
    const preview = text ? (text.length > 80 ? `${text.slice(0, 77)}…` : text) : `Sent ${files.length === 1 ? 'an attachment' : `${files.length} attachments`}.`;
    await createNotification({
      recipient: recipient._id,
      title: `New message from ${req.user.fullName}`,
      message: preview,
      type: 'message',
      relatedEntity: { model: 'Conversation', id: conversation._id }
    });
  }
  const names = new Map(conversation.participants.map((person) => [String(person._id), person.fullName]));
  return res.status(201).json({ message: shapeMessage(message.toObject(), req.user._id, names) });
}

// 1.3 Open an attachment (participants only; gone once the message is deleted).
export async function getAttachment(req, res) {
  const { conversation, error } = await loadConversationFor(req.user, req.params.id);
  if (error) return res.status(error[0]).json({ message: error[1] });
  if (!isId(req.params.messageId) || !isId(req.params.attachmentId)) return res.status(400).json({ message: 'Invalid attachment.' });
  const message = await Message.findOne({ _id: req.params.messageId, conversation: conversation._id }).lean();
  if (!message || message.deletedAt) return res.status(404).json({ message: 'This attachment was deleted.' });
  const file = message.attachments.find((item) => sameId(item._id, req.params.attachmentId));
  if (!file) return res.status(404).json({ message: 'Attachment not found.' });
  return sendStoredFile(res, ATTACHMENT_FOLDER, file, { download: req.query.download === '1' });
}

// 1.7 / 1.8 Delete my own message: text and attachments go; a notice keeps its place.
export async function deleteMessage(req, res) {
  const { conversation, error } = await loadConversationFor(req.user, req.params.id);
  if (error) return res.status(error[0]).json({ message: error[1] });
  if (!isId(req.params.messageId)) return res.status(400).json({ message: 'Invalid message id.' });
  const message = await Message.findOne({ _id: req.params.messageId, conversation: conversation._id });
  if (!message) return res.status(404).json({ message: 'Message not found.' });
  if (!sameId(message.sender, req.user._id)) return res.status(403).json({ message: 'You can only delete messages you sent.' });
  if (message.deletedAt) return res.status(409).json({ message: 'This message was already deleted.' });
  const files = message.attachments.map((file) => file.storedName);
  message.text = '';
  message.attachments = [];
  message.deletedAt = new Date();
  message.deletedBy = req.user._id;
  await message.save();
  await Promise.all(files.map((name) => removeStoredFile(ATTACHMENT_FOLDER, name)));
  const names = new Map(conversation.participants.map((person) => [String(person._id), person.fullName]));
  return res.json({ message: shapeMessage(message.toObject(), req.user._id, names) });
}

// 1.6 Mute or unmute notifications for this conversation (messages still arrive).
export async function setMuted(req, res) {
  const { muted } = req.body ?? {};
  if (typeof muted !== 'boolean') return res.status(400).json({ message: 'Say whether to mute or unmute.' });
  const { conversation, error } = await loadConversationFor(req.user, req.params.id);
  if (error) return res.status(error[0]).json({ message: error[1] });
  await Conversation.updateOne({ _id: conversation._id }, muted ? { $addToSet: { mutedBy: req.user._id } } : { $pull: { mutedBy: req.user._id } });
  return res.json({ muted, message: muted ? 'Notifications muted for this conversation.' : 'Notifications turned back on.' });
}

// 1.9 / 1.10 Block or unblock: while blocked, neither person can send.
export async function setBlocked(req, res) {
  const { blocked } = req.body ?? {};
  if (typeof blocked !== 'boolean') return res.status(400).json({ message: 'Say whether to block or unblock.' });
  const { conversation, error } = await loadConversationFor(req.user, req.params.id);
  if (error) return res.status(error[0]).json({ message: error[1] });
  if (blocked) {
    if (conversation.blockedBy && !sameId(conversation.blockedBy, req.user._id)) return res.status(409).json({ message: 'You were already blocked in this conversation.' });
    await Conversation.updateOne({ _id: conversation._id }, { $set: { blockedBy: req.user._id, blockedAt: new Date() } });
    return res.json({ message: 'Blocked. Neither of you can send new messages until you unblock.' });
  }
  if (!conversation.blockedBy) return res.json({ message: 'This conversation is not blocked.' });
  if (!sameId(conversation.blockedBy, req.user._id)) return res.status(403).json({ message: 'Only the person who blocked can unblock.' });
  await Conversation.updateOne({ _id: conversation._id }, { $unset: { blockedBy: 1, blockedAt: 1 } });
  return res.json({ message: 'Unblocked. You can message each other again.' });
}
