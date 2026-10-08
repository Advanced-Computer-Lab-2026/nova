import React, { useEffect, useState } from 'react';

const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function UserAccounts({ session, onAccountChange }) {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    fetch(`${API_URL}/admin/users`, {
      headers: { Authorization: `Bearer ${session.token}` }
    })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message || 'Unable to load accounts.');
        }
        if (!cancelled) setUsers(data.users);
      })
      .catch(error => {
        if (!cancelled) setError(error.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [session.token]);

  async function changeStatus(user) {
    setBusyId(user._id);
    setMessage('');
    setError('');

    try {
      const response = await fetch(
        `${API_URL}/admin/users/${user._id}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`
          },
          body: JSON.stringify({ isActive: !user.isActive })
        }
      );

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Unable to update account.');
      }

      setUsers(current => current.map(account =>
        account._id === user._id ? data.user : account
      ));
      setMessage(`${data.user.fullName}: ${data.message}`);
      onAccountChange?.(data.user);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusyId(null);
    }
  }

  const query = search.trim().toLowerCase();
  const visibleUsers = users.filter(user =>
    `${user.fullName} ${user.email} ${user.role.replaceAll('_', ' ')}`
      .toLowerCase().includes(query)
  );

  return (
    <section className="card">
      <h2>User accounts</h2>
      <p className="note">
        Deactivation prevents access while preserving academic,
        scheduling and audit history.
      </p>

      <label className="label">
        Search accounts
        <input
          type="search"
          placeholder="Search by name, GUC email or role"
          value={search}
          onChange={event => setSearch(event.target.value)}
        />
      </label>

      {message && <p className="response success" role="status">{message}</p>}
      {error && <p className="response error" role="alert">{error}</p>}
      {loading && <p role="status">Loading accounts…</p>}

      {!loading && !error && visibleUsers.length === 0 && (
        <p className="empty-state">No matching accounts.</p>
      )}

      <div className="group-list">
        {visibleUsers.map(user => (
          <article className="group-card" key={user._id}>
            <h3>{user.fullName}</h3>
            <p>{user.email}</p>
            <p>
              {user.role.replaceAll('_', ' ')} ·
              {' '}{user.isActive ? 'Active' : 'Inactive'}
            </p>
            <button
              type="button"
              className={user.isActive ? 'danger-button' : 'primary-button'}
              disabled={busyId !== null}
              onClick={() => changeStatus(user)}
              aria-label={`${user.isActive ? 'Deactivate' : 'Activate'} ${user.fullName}`}
            >
              {busyId === user._id
                ? 'Updating…'
                : user.isActive ? 'Deactivate' : 'Activate'}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
