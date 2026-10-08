import WalletTransaction from '../models/WalletTransaction.js';

export async function getMyWallet(req, res, next) {
  try {
    const transactions = await WalletTransaction.find({
      student: req.user._id
    })
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    return res.status(200).json({
      balance: transactions[0]?.balanceAfter ?? 0,
      transactions: transactions.map(transaction => ({
        id: transaction._id,
        type: transaction.type,
        amount: transaction.amount,
        date: transaction.createdAt,
        description: transaction.description,
        relatedEntity: transaction.relatedEntity ?? null,
        balanceAfter: transaction.balanceAfter
      }))
    });
  } catch (error) {
    return next(error);
  }
}
