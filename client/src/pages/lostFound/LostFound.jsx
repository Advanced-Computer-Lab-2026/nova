import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { lostFound as api } from '../../api/sprint3.js';
import { BusyButton, ConfirmDialog, EmptyState, FieldError, Pill, Skeleton, formatDateTime, formatDay } from '../pageKit.jsx';
import { AuthImage, FormDialog, Tabs } from '../sprint3Kit.jsx';

const STATUS_TONE = { pending: 'warning', approved: 'success', rejected: 'danger', returned: 'violet', expired: 'muted' };
const STATUS_LABEL = { pending: 'Waiting for review', approved: 'Listed', rejected: 'Rejected', returned: 'Returned', expired: 'Expired' };
const Photo = ({ item, token, className = 's3-card-photo' }) => (
  <span className={className}>
    <AuthImage path={api.photoPath(item.id)} token={token} alt={item.description} version={item.photoVersion} fallback={<span className="s3-image-loading" />} />
  </span>
);

// Feature 4 (students): browse approved listings, submit found items, follow my submissions,
// and open a temporary chat with the finder ("This might be mine").
export default function LostFound({ session, onOpenConversation, initialTab = 'browse' }) {
  const token = session.token;
  const [tab, setTab] = useState(initialTab);
  const [listed, setListed] = useState([]);
  const [mine, setMine] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [confirmReturn, setConfirmReturn] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, b] = await Promise.all([api.listed(token), api.mine(token)]);
      setListed(a.items);
      setMine(b.items);
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function claim(item) {
    if (item.myClaimConversationId) { onOpenConversation?.(item.myClaimConversationId); return; }
    setBusyId(item.id);
    try {
      const result = await api.claim(token, item.id);
      toast.success(result.message);
      onOpenConversation?.(result.conversationId);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmReturned() {
    setBusyId(confirmReturn.id);
    try {
      const result = await api.confirmReturned(token, confirmReturn.id);
      toast.success(result.message);
      setConfirmReturn(null);
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusyId(null);
    }
  }

  const others = listed.filter((item) => !item.isMine);
  const tabs = [
    { value: 'browse', label: 'Found items', count: others.length },
    { value: 'mine', label: 'My submissions', count: mine.length }
  ];

  return (
    <div className="kit-page s3-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Lost and Found</p>
          <h1>Lost and Found</h1>
          <p className="kit-hint">Found something on campus? Post it for review. Lost something? Browse the listings and message the finder privately.</p>
        </div>
        <div className="kit-header-actions">
          <button type="button" className="primary-button" onClick={() => setSubmitting(true)}>Report a found item</button>
        </div>
      </header>

      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Lost and Found views" />
      {loadError && <div className="notice error" role="alert">Listings could not be loaded: {loadError} <button type="button" className="kit-link-button" onClick={load}>Retry</button></div>}
      {loading && <section className="kit-card"><Skeleton rows lines={3} label="Loading listings" /></section>}

      {!loading && tab === 'browse' && (
        <section className="kit-card" aria-labelledby="lf-browse-title">
          <div className="kit-card-heading"><h2 id="lf-browse-title">Items waiting for their owners</h2></div>
          {others.length === 0 ? <EmptyState title="Nothing listed right now">Approved found items appear here for one month.</EmptyState> : (
            <div className="s3-cards">
              {others.map((item) => (
                <article key={item.id} className="s3-card">
                  <Photo item={item} token={token} />
                  <h3>{item.description}</h3>
                  <dl className="s3-meta">
                    <div><dt>Found at</dt><dd>{item.location}</dd></div>
                    <div><dt>Listed</dt><dd>{formatDay(item.approvedAt)}</dd></div>
                    <div><dt>Until</dt><dd>{formatDay(item.expiresAt)}</dd></div>
                  </dl>
                  <div className="kit-actions">
                    <BusyButton type="button" busy={busyId === item.id} busyLabel="Opening" onClick={() => claim(item)}>
                      {item.myClaimConversationId ? 'Open my chat' : 'This might be mine'}
                    </BusyButton>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {!loading && tab === 'mine' && (
        <section className="kit-card" aria-labelledby="lf-mine-title">
          <div className="kit-card-heading"><h2 id="lf-mine-title">Items I reported</h2></div>
          {mine.length === 0 ? <EmptyState title="No submissions yet" action={<button type="button" className="primary-button" onClick={() => setSubmitting(true)}>Report a found item</button>}>Items you report show their review status here.</EmptyState> : (
            <div className="kit-table-wrap">
              <table className="kit-table">
                <thead><tr><th scope="col">Item</th><th scope="col">Found at</th><th scope="col">Status</th><th scope="col">Details</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
                <tbody>
                  {mine.map((item) => (
                    <tr key={item.id}>
                      <td><div className="s3-inline"><Photo item={item} token={token} className="s3-thumb" /><strong>{item.description}</strong></div></td>
                      <td>{item.location}</td>
                      <td><Pill tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Pill></td>
                      <td>
                        {item.status === 'rejected' && <span>Reason: {item.rejectionReason}</span>}
                        {item.status === 'pending' && <span className="s3-muted">Submitted {formatDateTime(item.submittedAt)}</span>}
                        {item.status === 'approved' && (
                          <span>
                            Listed until {formatDay(item.expiresAt)} · {item.activeClaims} open chat{item.activeClaims === 1 ? '' : 's'}
                            {item.claimantReportedReturned && <><br /><strong>A claimant says they got it back. Confirm if so.</strong></>}
                          </span>
                        )}
                        {item.status === 'returned' && <span>Returned {formatDay(item.returnedAt)}</span>}
                        {item.status === 'expired' && <span className="s3-muted">Not claimed within a month</span>}
                      </td>
                      <td>
                        {item.status === 'approved' && (
                          <div className="kit-row-actions">
                            <button type="button" className="secondary-button" onClick={() => setConfirmReturn(item)}>Mark as returned</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {submitting && <SubmitDialog token={token} onClose={() => setSubmitting(false)} onDone={() => { setSubmitting(false); setTab('mine'); load(); }} />}
      {confirmReturn && (
        <ConfirmDialog title="Was the item returned to its owner?" confirmLabel="Yes, mark as returned" busyLabel="Saving" tone="primary" busy={busyId === confirmReturn.id} onConfirm={confirmReturned} onCancel={() => setConfirmReturn(null)}>
          The listing is marked Returned and removed from the Lost and Found page. Open chats about it are closed.
        </ConfirmDialog>
      )}
    </div>
  );
}

function SubmitDialog({ token, onClose, onDone }) {
  const [form, setForm] = useState({ description: '', location: '', photo: null });
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pickPhoto(file) {
    if (!file) return;
    setForm({ ...form, photo: file });
    setPreview(URL.createObjectURL(file));
    setErrors((current) => ({ ...current, photo: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const result = await api.submit(token, form);
      toast.success(result.message);
      onDone();
    } catch (error) {
      setErrors({ ...(error.response?.fields ?? {}), form: error.response?.fields ? '' : error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog title="Report a found item" onClose={onClose} busy={busy}>
      <p className="s3-muted">An administrator reviews every item before it is listed.</p>
      <form onSubmit={submit} noValidate>
        {errors.form && <div className="notice error" role="alert">{errors.form}</div>}
        <div className="kit-field">
          <span className="kit-field-label" id="lf-photo-label">Photo</span>
          <input ref={fileInput} id="lf-photo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(event) => pickPhoto(event.target.files?.[0])} />
          <div className="s3-inline">
            <button type="button" className="secondary-button" aria-labelledby="lf-photo-label" aria-invalid={Boolean(errors.photo)} onClick={() => fileInput.current?.click()}>{form.photo ? 'Change photo' : 'Choose photo'}</button>
            {form.photo && <span className="s3-muted">{form.photo.name}</span>}
          </div>
          {preview && <img src={preview} alt="Selected item" style={{ maxWidth: 220, borderRadius: 8, marginTop: 8 }} />}
          <FieldError message={errors.photo} />
        </div>
        <div className="kit-field">
          <label htmlFor="lf-description">Description</label>
          <textarea id="lf-description" className="s3-notes" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} maxLength={500} placeholder="e.g. Black Casio calculator with a sticker on the back" aria-invalid={Boolean(errors.description)} />
          <FieldError message={errors.description} />
        </div>
        <div className="kit-field">
          <label htmlFor="lf-location">Where you found it</label>
          <input id="lf-location" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} maxLength={120} placeholder="e.g. C7 lecture hall" aria-invalid={Boolean(errors.location)} />
          <FieldError message={errors.location} />
        </div>
        <div className="kit-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button>
          <BusyButton type="submit" busy={busy} busyLabel="Submitting">Submit for review</BusyButton>
        </div>
      </form>
    </FormDialog>
  );
}

// Feature 4 (administrators): approve or reject submitted items (4.2).
export function LostFoundReview({ session }) {
  const token = session.token;
  const [status, setStatus] = useState('pending');
  const [data, setData] = useState({ items: [], counts: {} });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [photo, setPhoto] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.reviewQueue(token, status));
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, [token, status]);
  useEffect(() => { load(); }, [load]);

  async function decide(item, decision, why) {
    setBusyId(item.id);
    try {
      const result = await api.review(token, item.id, decision, why);
      toast.success(result.message);
      setRejecting(null);
      setReason('');
      await load();
    } catch (error) {
      if (decision === 'reject') setReasonError(error.message); else toast.error(error.message);
    } finally {
      setBusyId(null);
    }
  }

  const tabs = ['pending', 'approved', 'rejected', 'returned', 'expired'].map((value) => ({ value, label: STATUS_LABEL[value], count: data.counts[value] ?? 0 }));

  return (
    <div className="kit-page s3-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Lost and Found review</h1>
          <p className="kit-hint">Approve found items so they are listed for a month, or reject them with a reason the finder can see.</p>
        </div>
      </header>
      <Tabs tabs={tabs} value={status} onChange={setStatus} label="Review status" />
      <section className="kit-card" aria-labelledby="lf-review-title">
        <div className="kit-card-heading"><h2 id="lf-review-title">{STATUS_LABEL[status]}</h2><span className="count-pill">{data.items.length}</span></div>
        {loading && <Skeleton rows lines={3} label="Loading submissions" />}
        {loadError && <div className="notice error" role="alert">{loadError} <button type="button" className="kit-link-button" onClick={load}>Retry</button></div>}
        {!loading && !loadError && data.items.length === 0 && <EmptyState title="Nothing here">{status === 'pending' ? 'No submissions are waiting for review.' : 'No items with this status.'}</EmptyState>}
        {data.items.length > 0 && (
          <div className="kit-table-wrap">
            <table className="kit-table">
              <thead><tr><th scope="col">Photo</th><th scope="col">Item</th><th scope="col">Found at</th><th scope="col">Finder</th><th scope="col">Submitted</th><th scope="col">{status === 'pending' ? <span className="visually-hidden">Actions</span> : 'Review'}</th></tr></thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td><button type="button" className="s3-attachment-image" onClick={() => setPhoto(item)} aria-label={`View photo of ${item.description}`}><Photo item={item} token={token} className="s3-thumb" /></button></td>
                    <td><strong>{item.description}</strong></td>
                    <td>{item.location}</td>
                    <td>{item.finder?.fullName}<small>{item.finder?.studentId ?? item.finder?.email}</small></td>
                    <td className="is-nowrap">{formatDateTime(item.submittedAt)}</td>
                    <td>
                      {status === 'pending' ? (
                        <div className="kit-row-actions">
                          <button type="button" className="danger-button" disabled={busyId === item.id} onClick={() => { setRejecting(item); setReason(''); setReasonError(''); }}>Reject</button>
                          <BusyButton type="button" busy={busyId === item.id} busyLabel="Approving" onClick={() => decide(item, 'approve')}>Approve</BusyButton>
                        </div>
                      ) : (
                        <span>{item.reviewedBy ? `${item.reviewedBy}, ${formatDay(item.reviewedAt)}` : '—'}{item.rejectionReason ? <small>Reason: {item.rejectionReason}</small> : null}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {rejecting && (
        <FormDialog title={`Reject "${rejecting.description}"?`} onClose={() => setRejecting(null)} busy={busyId === rejecting.id}>
          <form onSubmit={(event) => { event.preventDefault(); decide(rejecting, 'reject', reason); }}>
            <div className="kit-field">
              <label htmlFor="lf-reason">Reason shown to the finder</label>
              <textarea id="lf-reason" className="s3-notes" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} placeholder="e.g. The photo is too blurry to identify the item." aria-invalid={Boolean(reasonError)} />
              <FieldError message={reasonError} />
            </div>
            <div className="kit-actions">
              <button type="button" className="secondary-button" onClick={() => setRejecting(null)}>Cancel</button>
              <BusyButton type="submit" className="danger-button" busy={busyId === rejecting.id} busyLabel="Rejecting">Reject item</BusyButton>
            </div>
          </form>
        </FormDialog>
      )}
      {photo && (
        <FormDialog title={photo.description} onClose={() => setPhoto(null)} wide={false} className="s3-preview">
          <AuthImage path={api.photoPath(photo.id)} token={token} alt={photo.description} />
          <div className="kit-actions"><button type="button" className="secondary-button" onClick={() => setPhoto(null)}>Close</button></div>
        </FormDialog>
      )}
    </div>
  );
}
