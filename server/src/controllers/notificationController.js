import Notification from '../models/Notification.js';

export async function listMyNotifications(req, res, next) {
  try {
    const notifications = await Notification.find({ recipient: req.user._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.status(200).json({ notifications });
  } catch (error) {
    return next(error);
  }
}

export async function markMyNotificationRead(req, res, next) {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.notificationId, recipient: req.user._id },
      { $set: { isRead: true, readAt: new Date() } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!notification) {
      return res.status(404).json({ message: 'Notification was not found.' });
    }
    return res.status(200).json({ notification });
  } catch (error) {
    if (error.name === 'CastError') return res.status(404).json({ message: 'Notification was not found.' });
    return next(error);
  }
}
