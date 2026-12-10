import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { people as api, messages } from '../../api/sprint3.js';
import { BusyButton, ConfirmDialog, EmptyState, FieldError, Pill, Skeleton, capitalize } from '../pageKit.jsx';
import { Avatar, FormDialog, Tabs, formatCampusDate, sentence } from '../sprint3Kit.jsx';

const roleLabel = (role) => sentence(role);

function relationPill(relation) {
  if (!relation || relation.status === 'none' || relation.status === 'declined') return null;
  if (relation.status === 'accepted') return <Pill tone="success">Connected</Pill>;
  return <Pill tone="warning">{relation.direction === 'incoming' ? 'Wants to connect' : 'Request sent'}</Pill>;
}

// Feature 2: profile picture and bio, finding people, connection requests, and per-connection
// schedule sharing (free/busy only).
export default function People({ session, onNavigate, onOpenConversation }) {
  const token = session.token;
  const [tab, setTab] = useState('connections');
  const [data, setData] = useState({ connections: [], incoming: [], outgoing: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [searchVersion, setSearchVersion] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.connections(token));
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function act(id, fn, success) {
    setBusyId(id);
    try {
      const result = await fn();
      toast.success(success ?? result.message);
      await load();
      return result;
    } catch (error) {
      toast.error(error.message);
      return null;
    } finally {
      setBusyId(null);
    }
  }

  async function openProfile(userId) {
    try {
      const result = await api.profile(token, userId);
      setViewing(result.user);
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function showAvailability(user) {
    try {
      const result = await api.availability(token, user.id);
      setAvailability(result);
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function startChat(userId) {
    try {
      const result = await messages.open(token, userId);
      onOpenConversation?.(result.conversationId);
    } catch (error) {
      toast.error(error.message);
    }
  }

  const tabs = [
    { value: 'connections', label: 'Connections', count: data.connections.length },
    { value: 'requests', label: 'Requests', count: data.incoming.length },
    { value: 'find', label: 'Find people' },
    { value: 'profile', label: 'My profile' }
  ];

  return (
    <div className="kit-page s3-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">People</p>
          <h1>Connections</h1>
          <p className="kit-hint">Find classmates and staff, connect, and choose who can see when you are free. Course and appointment details always stay private.</p>
        </div>
        <div className="kit-header-actions">
          <button type="button" className="secondary-button" onClick={() => onNavigate?.('messages')}>Open messages</button>
        </div>
      </header>

      <Tabs tabs={tabs} value={tab} onChange={setTab} label="People sections" />

      {loadError && <div className="notice error" role="alert">Connections could not be loaded: {loadError} <button type="button" className="kit-link-button" onClick={load}>Retry</button></div>}

      {tab === 'connections' && (
        <section className="kit-card" aria-labelledby="connections-title">
          <div className="kit-card-heading">
            <h2 id="connections-title">My connections</h2>
            {!loading && <span className="count-pill">{data.connections.length}</span>}
          </div>
          {loading && <Skeleton rows lines={3} label="Loading connections" />}
          {!loading && data.connections.length === 0 && (
            <EmptyState title="No connections yet" action={<button type="button" className="primary-button" onClick={() => setTab('find')}>Find people</button>}>
              Search for someone by name, email or student ID and send them a request.
            </EmptyState>
          )}
          {data.connections.map((item) => (
            <article key={item.id} className="s3-person">
              <Avatar user={item.user} token={token} size={48} />
              <div className="s3-person-copy">
                <strong>{item.user.fullName}</strong>
                <small>{roleLabel(item.user.role)} · connected {formatCampusDate(String(item.since).slice(0, 10), { weekday: false })}</small>
                <label className="s3-switch">
                  <input
                    type="checkbox" checked={item.iShareSchedule} disabled={busyId === item.id}
                    onChange={(event) => act(item.id, () => api.setScheduleAccess(token, item.id, event.target.checked))}
                  />
                  Let {item.user.fullName.split(' ')[0]} see my free/busy times
                </label>
                {item.theyShareSchedule && <small>{item.user.fullName.split(' ')[0]} shares their free/busy times with you.</small>}
              </div>
              <div className="s3-person-actions">
                <button type="button" className="secondary-button" onClick={() => openProfile(item.user.id)}>Profile</button>
                {item.theyShareSchedule && <button type="button" className="secondary-button" onClick={() => showAvailability(item.user)}>View availability</button>}
                <button type="button" className="primary-button" onClick={() => startChat(item.user.id)}>Message</button>
                <button type="button" className="danger-button" onClick={() => setConfirmRemove(item)}>Remove</button>
              </div>
            </article>
          ))}
        </section>
      )}

      {tab === 'requests' && (
        <section className="kit-card" aria-labelledby="requests-title">
          <div className="kit-card-heading"><h2 id="requests-title">Requests to you</h2></div>
          {!loading && data.incoming.length === 0 && <EmptyState title="No pending requests">When someone asks to connect, it shows up here.</EmptyState>}
          {data.incoming.map((item) => (
            <article key={item.id} className="s3-person">
              <Avatar user={item.user} token={token} size={48} />
              <div className="s3-person-copy">
                <strong>{item.user.fullName}</strong>
                <small>{roleLabel(item.user.role)}{item.user.major ? ` · ${item.user.major}` : ''}</small>
                {item.user.bio && <p>{item.user.bio}</p>}
              </div>
              <div className="s3-person-actions">
                <button type="button" className="secondary-button" onClick={() => openProfile(item.user.id)}>View profile</button>
                <button type="button" className="secondary-button" disabled={busyId === item.id} onClick={() => act(item.id, () => api.respond(token, item.id, 'decline'))}>Decline</button>
                <BusyButton type="button" busy={busyId === item.id} busyLabel="Saving" onClick={() => act(item.id, () => api.respond(token, item.id, 'accept'))}>Accept</BusyButton>
              </div>
            </article>
          ))}
          <div className="kit-card-heading" style={{ marginTop: 24 }}><h2>Requests you sent</h2></div>
          {!loading && data.outgoing.length === 0 && <p className="s3-muted">No requests waiting for an answer.</p>}
          {data.outgoing.map((item) => (
            <article key={item.id} className="s3-person">
              <Avatar user={item.user} token={token} size={40} />
              <div className="s3-person-copy"><strong>{item.user.fullName}</strong><small>Waiting for an answer</small></div>
              <div className="s3-person-actions">
                <button type="button" className="secondary-button" disabled={busyId === item.id} onClick={() => act(item.id, () => api.remove(token, item.id))}>Cancel request</button>
              </div>
            </article>
          ))}
        </section>
      )}

      {tab === 'find' && <FindPeople token={token} onOpenProfile={openProfile} onChanged={load} version={searchVersion} />}
      {tab === 'profile' && <MyProfile session={session} />}

      {viewing && (
        <ProfileDialog
          user={viewing} token={token} onClose={() => setViewing(null)}
          onChanged={async () => { await load(); setSearchVersion((value) => value + 1); openProfile(viewing.id); }}
          onMessage={() => { setViewing(null); startChat(viewing.id); }}
          onAvailability={() => { setViewing(null); showAvailability(viewing); }}
        />
      )}
      {availability && <AvailabilityDialog data={availability} onClose={() => setAvailability(null)} />}
      {confirmRemove && (
        <ConfirmDialog
          title={`Remove ${confirmRemove.user.fullName}?`} confirmLabel="Remove connection" busyLabel="Removing" busy={busyId === confirmRemove.id}
          onConfirm={async () => { await act(confirmRemove.id, () => api.remove(token, confirmRemove.id)); setConfirmRemove(null); }}
          onCancel={() => setConfirmRemove(null)}
        >
          Schedule access ends for both of you and neither of you can send new messages. Your old messages stay readable.
        </ConfirmDialog>
      )}
    </div>
  );
}

function FindPeople({ token, onOpenProfile, onChanged, version }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const controller = useRef(null);

  const search = useCallback(async (value) => {
    controller.current?.abort();
    if (value.trim().length < 2) { setResults([]); return; }
    controller.current = new AbortController();
    setSearching(true);
    try {
      const result = await api.search(token, value.trim(), controller.current.signal);
      setResults(result.users);
    } catch (error) {
      if (error.name !== 'AbortError') toast.error(error.message);
    } finally {
      setSearching(false);
    }
  }, [token]);

  useEffect(() => { const timer = setTimeout(() => search(query), 250); return () => clearTimeout(timer); }, [query, search, version]);

  async function connect(user) {
    setBusyId(user.id);
    try {
      const result = await api.request(token, user.id);
      toast.success(result.message);
      setResults((items) => items.map((item) => (item.id === user.id ? { ...item, relation: { status: 'pending', direction: 'outgoing', connectionId: result.connectionId } } : item)));
      onChanged();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="kit-card" aria-labelledby="find-title">
      <div className="kit-card-heading"><h2 id="find-title">Find people</h2></div>
      <div className="kit-field">
        <label htmlFor="people-search">Name, email or student ID</label>
        <input id="people-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Type at least 2 characters" autoComplete="off" />
      </div>
      {searching && <Skeleton rows lines={2} label="Searching" />}
      {!searching && query.trim().length >= 2 && results.length === 0 && <EmptyState title="No one found">Try a different spelling or the full email.</EmptyState>}
      <div style={{ marginTop: 14 }}>
        {results.map((user) => (
          <article key={user.id} className="s3-person">
            <Avatar user={user} token={token} size={44} />
            <div className="s3-person-copy">
              <strong>{user.fullName}</strong>
              <small>{roleLabel(user.role)}{user.major ? ` · ${user.major}` : ''}</small>
            </div>
            {relationPill(user.relation)}
            <div className="s3-person-actions">
              <button type="button" className="secondary-button" onClick={() => onOpenProfile(user.id)}>View profile</button>
              {['none', 'declined'].includes(user.relation.status) && (
                <BusyButton type="button" busy={busyId === user.id} busyLabel="Sending" onClick={() => connect(user)}>Connect</BusyButton>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProfileDialog({ user, token, onClose, onChanged, onMessage, onAvailability }) {
  const [busy, setBusy] = useState(false);
  const relation = user.relation ?? { status: 'none' };
  async function run(fn) {
    setBusy(true);
    try {
      const result = await fn();
      toast.success(result.message);
      await onChanged();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog title={user.fullName} onClose={onClose} busy={busy}>
      <div className="s3-profile-head">
        <Avatar user={user} token={token} size={72} />
        <div className="s3-person-copy">
          <small>{roleLabel(user.role)}{user.major ? ` · ${user.major}` : ''}{user.currentSemester ? ` · semester ${user.currentSemester}` : ''}</small>
          <small>{user.email}</small>
          {relationPill(relation)}
        </div>
      </div>
      <p style={{ marginTop: 14 }}>{user.bio || <span className="s3-muted">No bio yet.</span>}</p>
      <div className="kit-actions">
        <button type="button" className="secondary-button" onClick={onClose}>Close</button>
        {relation.status === 'self' ? null : ['none', 'declined'].includes(relation.status) ? (
          <BusyButton type="button" busy={busy} busyLabel="Sending" onClick={() => run(() => api.request(token, user.id))}>Send connection request</BusyButton>
        ) : relation.status === 'pending' && relation.direction === 'incoming' ? (
          <>
            <button type="button" className="secondary-button" disabled={busy} onClick={() => run(() => api.respond(token, relation.connectionId, 'decline'))}>Decline</button>
            <BusyButton type="button" busy={busy} busyLabel="Saving" onClick={() => run(() => api.respond(token, relation.connectionId, 'accept'))}>Accept</BusyButton>
          </>
        ) : relation.status === 'accepted' ? (
          <>
            {relation.theyShareSchedule && <button type="button" className="secondary-button" onClick={onAvailability}>View availability</button>}
            <button type="button" className="primary-button" onClick={onMessage}>Message</button>
          </>
        ) : null}
      </div>
    </FormDialog>
  );
}

function AvailabilityDialog({ data, onClose }) {
  return (
    <FormDialog title={`${data.user.fullName}: free and busy times`} onClose={onClose} wide={false} className="s3-preview">
      <p className="s3-muted">The next 7 days between {data.availability.dayStart} and {data.availability.dayEnd}. Only free and busy times are shared.</p>
      <div className="s3-week" style={{ marginTop: 12 }}>
        {data.availability.days.map((day) => (
          <div key={day.date} className="s3-day">
            <header><strong>{capitalize(day.day)}</strong><small>{formatCampusDate(day.date, { weekday: false, year: false })}</small></header>
            {[...day.busy.map((block) => ({ ...block, busy: true })), ...day.free.map((block) => ({ ...block, busy: false }))]
              .sort((a, b) => a.startTime.localeCompare(b.startTime))
              .map((block) => (
                <span key={`${block.startTime}-${block.busy}`} className={`s3-block ${block.busy ? 'is-busy' : 'is-free'}`}>
                  {block.busy ? 'Busy' : 'Free'} {block.startTime}–{block.endTime}
                </span>
              ))}
          </div>
        ))}
      </div>
      <div className="kit-actions"><button type="button" className="secondary-button" onClick={onClose}>Close</button></div>
    </FormDialog>
  );
}

function MyProfile({ session }) {
  const token = session.token;
  const [profile, setProfile] = useState(null);
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef(null);

  useEffect(() => {
    api.myProfile(token).then((result) => { setProfile(result.profile); setBio(result.profile.bio); }).catch((err) => setError(err.message));
  }, [token]);

  async function saveBio(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await api.saveBio(token, bio);
      setProfile(result.profile);
      toast.success(result.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function uploadPhoto(file) {
    if (!file) return;
    setPhotoBusy(true);
    try {
      const result = await api.uploadPhoto(token, file);
      setProfile(result.profile);
      window.dispatchEvent(new CustomEvent('nova:profile-photo', { detail: result.profile }));
      toast.success(result.message);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPhotoBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    try {
      const result = await api.removePhoto(token);
      setProfile(result.profile);
      window.dispatchEvent(new CustomEvent('nova:profile-photo', { detail: result.profile }));
      toast.success(result.message);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPhotoBusy(false);
    }
  }

  if (!profile) return <section className="kit-card">{error ? <div className="notice error">{error}</div> : <Skeleton lines={3} label="Loading profile" />}</section>;

  return (
    <section className="kit-card" aria-labelledby="my-profile-title">
      <div className="kit-card-heading"><h2 id="my-profile-title">My profile</h2></div>
      <div className="s3-profile-head">
        <Avatar user={profile} token={token} size={88} />
        <div className="s3-inline">
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(event) => uploadPhoto(event.target.files?.[0])} />
          <BusyButton type="button" className="secondary-button" busy={photoBusy} busyLabel="Uploading" onClick={() => fileInput.current?.click()}>
            {profile.hasPhoto ? 'Change picture' : 'Upload picture'}
          </BusyButton>
          {profile.hasPhoto && <button type="button" className="text-button" disabled={photoBusy} onClick={removePhoto}>Remove picture</button>}
        </div>
      </div>
      <form onSubmit={saveBio} style={{ marginTop: 18 }}>
        <div className="kit-field">
          <label htmlFor="profile-bio">Bio</label>
          <textarea id="profile-bio" className="s3-notes" value={bio} onChange={(event) => setBio(event.target.value)} maxLength={300} placeholder="A line or two about you" aria-describedby="bio-count bio-error" />
          <small id="bio-count" className="s3-muted">{bio.length}/300</small>
          <FieldError id="bio-error" message={error} />
        </div>
        <div className="kit-actions">
          <BusyButton type="submit" busy={saving} busyLabel="Saving" disabled={bio === profile.bio}>Save bio</BusyButton>
        </div>
      </form>
    </section>
  );
}
