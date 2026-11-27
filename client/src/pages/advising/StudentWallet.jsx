import { useEffect, useState } from 'react';
import { WalletCards } from 'lucide-react';
import { CountUp } from '../../theme/nebulaMotion.jsx';
import '../dashboard/dashboard.css';

const API_URL =
  import.meta.env.VITE_API_URL || '/api';

const amountFormat = new Intl.NumberFormat('en', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

// "+12.00" / "−12.00", but just "0.00" when nothing moved.
const signed = (sign, value) => `${value > 0 ? sign : ''}${amountFormat.format(value)}`;

export default function StudentWallet({ token }) {
  const [wallet, setWallet] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    fetch(`${API_URL}/advising-students/me/wallet`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message || 'Unable to load your wallet.');
        }
        if (!cancelled) setWallet(data);
      })
      .catch(error => {
        if (!cancelled) setError(error.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [token, refreshVersion]);

  const credits = wallet ? wallet.transactions.filter(item => item.type === 'credit').reduce((sum, item) => sum + item.amount, 0) : 0;
  const debits = wallet ? wallet.transactions.filter(item => item.type !== 'credit').reduce((sum, item) => sum + item.amount, 0) : 0;

  return (
    <section className="role-dashboard wallet-page" aria-label="My wallet">
      {/* Heading row: "Refresh wallet" on the right (same button and handler as before). */}
      <div className="dashboard-intro wallet-heading">
        <h2>My wallet</h2>
        <button
          className="secondary-button compact-button"
          type="button"
          disabled={loading}
          onClick={() => setRefreshVersion(value => value + 1)}
        >
          {loading ? 'Loading…' : 'Refresh wallet'}
        </button>
      </div>

      {loading && <div className="profile-skeleton" role="status" aria-label="Loading your wallet"><span /><span /></div>}
      {error && <p className="notice error" role="alert">{error}</p>}

      {!loading && !error && wallet && (
        <>
          {/* Balance card beside a short summary of the transactions already loaded (no empty half). */}
          <div className="wallet-overview">
          <article className="wallet-card nb-aurora-border" aria-label="Current balance">
            <span className="wallet-card-chip" aria-hidden="true" />
            <h3 className="wallet-card-label"><WalletCards size={16} strokeWidth={1.75} aria-hidden="true" />Current balance</h3>
            <p className="wallet-card-amount"><CountUp value={wallet.balance} decimals={2} /></p>
          </article>
          <dl className="wallet-summary">
            <div><dt>Transactions</dt><dd>{wallet.transactions.length}</dd></div>
            <div><dt>Money in</dt><dd className={credits > 0 ? 'is-credit' : undefined}>{signed('+', credits)}</dd></div>
            <div><dt>Money out</dt><dd className={debits > 0 ? 'is-debit' : undefined}>{signed('−', debits)}</dd></div>
          </dl>
          </div>

          <h3>Transaction history</h3>

          {wallet.transactions.length === 0 ? (
            <p className="empty-state">No wallet transactions yet.</p>
          ) : (
            <div className="wallet-table-wrap">
              <table className="wallet-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="is-number">Amount</th>
                    <th scope="col">Description</th>
                    <th scope="col">Related request or payment</th>
                    <th scope="col" className="is-number">Resulting balance</th>
                  </tr>
                </thead>
                <tbody>
                  {wallet.transactions.map(transaction => (
                    <tr key={transaction.id}>
                      <td data-label="Date">{new Date(transaction.date).toLocaleString()}</td>
                      <td data-label="Type">{transaction.type === 'credit' ? 'Credit' : 'Debit'}</td>
                      <td data-label="Amount" className={`is-number ${transaction.type === 'credit' ? 'is-credit' : 'is-debit'}`}>
                        {transaction.type === 'credit' ? '+' : '−'}
                        {amountFormat.format(transaction.amount)}
                      </td>
                      <td data-label="Description">{transaction.description}</td>
                      <td data-label="Related request or payment">
                        {transaction.relatedEntity?.id
                          ? `${transaction.relatedEntity.model || 'Reference'}: ${transaction.relatedEntity.id}`
                          : 'No reference recorded'}
                      </td>
                      <td data-label="Resulting balance" className="is-number">{amountFormat.format(transaction.balanceAfter)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
