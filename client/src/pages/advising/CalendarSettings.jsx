import { useEffect, useState } from 'react';
import { CalendarSync } from 'lucide-react';
import { apiRequest } from '../../api/apiClient.js';
import { openCalendarAuthorization } from '../../api/calendarNavigation.js';
import '../dashboard/dashboard.css';

export default function CalendarSettings({ token }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('calendar');
    if (result) { setMessage(result === 'connected' ? 'Google Calendar connected.' : 'Google Calendar could not be connected.'); window.history.replaceState({}, '', window.location.pathname); }
    apiRequest('/calendar/status', { token }).then(setStatus).catch(e => setError(e.message));
  }, [token]);
  async function connect() {
    setLoading(true); setError('');
    try {
      const result = await apiRequest('/calendar/google/connect', { method: 'POST', body: {}, token });
      openCalendarAuthorization(result.authorizationUrl, () => setLoading(false));
    }
    catch (e) { setError(e.message); setLoading(false); }
  }
  async function sync() {
    setLoading(true); setError(''); setMessage('');
    try { const result = await apiRequest('/calendar/sync', { method: 'POST', body: {}, token }); setMessage(`${result.message} ${result.synchronizedEvents} recurring events updated.`); setStatus(await apiRequest('/calendar/status', { token })); }
    catch (e) { setError(e.message); } finally { setLoading(false); }
  }
  async function disconnect() {
    setLoading(true); setError('');
    try { const result = await apiRequest('/calendar/google', { method: 'DELETE', token }); setMessage(result.message); setStatus(current => ({ ...current, connected: false, lastSyncedAt: null })); }
    catch (e) { setError(e.message); } finally { setLoading(false); }
  }
  return <section className="advising-panel calendar-settings nb-glass" aria-labelledby="calendar-title"><div className="calendar-card">
    <span className="calendar-card-icon" aria-hidden="true"><CalendarSync size={24} strokeWidth={1.6} /></span><div>
    <p className="requirement-label">Calendar sync</p><h2 id="calendar-title">Connect your calendar</h2>
    <p>Connect Google Calendar using OAuth. NOVA syncs recurring events for your processed schedule during the teaching period, using the university timezone.</p>
    {message && <div className="notice success" role="status">{message}</div>}
    {error && <div className="notice error" role="alert">{error}</div>}
    {!status && !error && <div className="profile-skeleton" role="status" aria-label="Checking calendar setup"><span /><span /></div>}
    {status && !status.configured && <p className="calendar-card-status"><span className="nb-pill is-warning">Not configured</span>Google Calendar credentials are not configured for this NOVA server.</p>}
    {status?.configured && status.connected && <p className="calendar-connected calendar-card-status"><span className="nb-pill is-success">Connected</span>Google Calendar{status.lastSyncedAt ? ` · Last synced ${new Date(status.lastSyncedAt).toLocaleString()}` : ''}</p>}
    {status?.configured && !status.connected && <p className="calendar-card-status"><span className="nb-pill">Not connected</span></p>}
    <div className="button-row">{status?.configured && !status.connected && <button className="primary-button compact-button" onClick={connect} disabled={loading}>{loading && <span className="orbit-spinner" aria-hidden="true" />}{loading ? 'Opening Google…' : 'Connect Google Calendar'}</button>}{status?.connected && <><button className="primary-button compact-button" onClick={sync} disabled={loading}>{loading && <span className="orbit-spinner" aria-hidden="true" />}{loading ? 'Syncing…' : 'Sync processed schedule'}</button><button className="text-button" onClick={disconnect} disabled={loading}>Disconnect</button></>}</div>
  </div></div></section>;
}
