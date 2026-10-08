import { useEffect, useState } from 'react';

const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const amountFormat = new Intl.NumberFormat('en', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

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

  return (
    <section className="role-dashboard" aria-label="My wallet">
      <div className="dashboard-intro">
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

      {loading && <p role="status">Loading your wallet…</p>}
      {error && <p className="notice error" role="alert">{error}</p>}

      {!loading && !error && wallet && (
        <>
          <article className="advising-panel">
            <h3>Current balance</h3>
            <p>{amountFormat.format(wallet.balance)}</p>
          </article>

          <h3>Transaction history</h3>

          {wallet.transactions.length === 0 ? (
            <p className="empty-state">No wallet transactions yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', textAlign: 'left' }}>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Type</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Description</th>
                    <th scope="col">Related request or payment</th>
                    <th scope="col">Resulting balance</th>
                  </tr>
                </thead>
                <tbody>
                  {wallet.transactions.map(transaction => (
                    <tr key={transaction.id}>
                      <td>{new Date(transaction.date).toLocaleString()}</td>
                      <td>{transaction.type === 'credit' ? 'Credit' : 'Debit'}</td>
                      <td>
                        {transaction.type === 'credit' ? '+' : '−'}
                        {amountFormat.format(transaction.amount)}
                      </td>
                      <td>{transaction.description}</td>
                      <td>
                        {transaction.relatedEntity?.id
                          ? `${transaction.relatedEntity.model || 'Reference'}: ${transaction.relatedEntity.id}`
                          : 'No reference recorded'}
                      </td>
                      <td>{amountFormat.format(transaction.balanceAfter)}</td>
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
