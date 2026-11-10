import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';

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
    try { const result = await apiRequest('/calendar/google/connect', { method: 'POST', body: {}, token }); window.location.assign(result.authorizationUrl); }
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
  return <section className="advising-panel calendar-settings" aria-labelledby="calendar-title">
    <p className="requirement-label">Calendar sync</p><h2 id="calendar-title">Connect your calendar</h2>
    <p>Connect Google Calendar using OAuth. NOVA syncs recurring events for your processed schedule during the teaching period, using the university timezone.</p>
    {message && <div className="notice success" role="status">{message}</div>}
    {error && <div className="notice error" role="alert">{error}</div>}
    {!status && !error && <p role="status">Checking calendar setup…</p>}
    {status && !status.configured && <p className="empty-state">Google Calendar credentials are not configured for this NOVA server.</p>}
    {status?.connected && <p className="calendar-connected">Connected to Google Calendar{status.lastSyncedAt ? ` · Last synced ${new Date(status.lastSyncedAt).toLocaleString()}` : ''}</p>}
    <div className="button-row">{status?.configured && !status.connected && <button className="primary-button compact-button" onClick={connect} disabled={loading}>{loading ? 'Opening Google…' : 'Connect Google Calendar'}</button>}{status?.connected && <><button className="primary-button compact-button" onClick={sync} disabled={loading}>{loading ? 'Syncing…' : 'Sync processed schedule'}</button><button className="text-button" onClick={disconnect} disabled={loading}>Disconnect</button></>}</div>
  </section>;
}
