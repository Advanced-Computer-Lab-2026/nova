import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchFile } from '../api/sprint3.js';
import './sprint3Kit.css';

// A dialog with its own content (forms, previews), in the same kit-dialog shell as ConfirmDialog.
export function FormDialog({ title, children, onClose, busy = false, wide = true, className = '' }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);
  const host = (typeof document !== 'undefined' && (document.querySelector('.app-shell') || document.body)) || null;
  const dialog = (
    <div className="kit-dialog-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div className={`kit-dialog ${wide ? 's3-dialog-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-labelledby="s3-dialog-title">
        <h2 id="s3-dialog-title">{title}</h2>
        {children}
      </div>
    </div>
  );
  return host ? createPortal(dialog, host) : dialog;
}

// Opens a protected file (attachment / document) in a new tab, or downloads it.
export async function openProtectedFile(path, token, fileName, { download = false } = {}) {
  const blob = await fetchFile(path, token);
  const url = URL.createObjectURL(blob);
  if (download) {
    const link = document.createElement('a');
    link.href = url; link.download = fileName || 'file'; document.body.appendChild(link); link.click(); link.remove();
  } else {
    window.open(url, '_blank', 'noopener');
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Small pieces shared by the Sprint 3 pages (built on pageKit; same tokens and classes).

// An image that needs the login token: fetched as a blob and shown through an object URL.
export function AuthImage({ path, token, alt, className, fallback = null, version }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!path) return undefined;
    let objectUrl = null;
    let cancelled = false;
    setFailed(false);
    fetchFile(path, token)
      .then((blob) => { if (!cancelled) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); } })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [path, token, version]);
  if (!path || failed) return fallback;
  if (!url) return <span className={`s3-image-loading ${className ?? ''}`} aria-hidden="true" />;
  return <img src={url} alt={alt} className={className} />;
}

export const initialsOf = (name) => (name || 'N').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

// A user's picture, or their initials (same look as the sidebar avatar).
export function Avatar({ user, token, size = 40 }) {
  const initials = <span className="s3-avatar-initials" aria-hidden="true">{initialsOf(user?.fullName)}</span>;
  return (
    <span className="s3-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      {user?.hasPhoto
        ? <AuthImage path={`/people/users/${user.id}/photo`} token={token} alt="" version={user.photoVersion} fallback={initials} />
        : initials}
    </span>
  );
}

// Segmented tabs (same look as the exit-exam status filter).
export function Tabs({ tabs, value, onChange, label }) {
  return (
    <div className="s3-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.value} type="button" role="tab" aria-selected={value === tab.value}
          className={value === tab.value ? 'is-active' : ''} onClick={() => onChange(tab.value)}
        >
          {tab.label}{typeof tab.count === 'number' ? ` (${tab.count})` : ''}
        </button>
      ))}
    </div>
  );
}

export const sentence = (text) => { const value = String(text ?? '').replaceAll('_', ' ').trim(); return value ? value.charAt(0).toUpperCase() + value.slice(1) : ''; };

// "2026-12-14" -> "Mon 14 Dec 2026" (a campus date, shown as written).
export function formatCampusDate(date, { weekday = true, year = true } = {}) {
  if (!date) return '—';
  const value = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(value.getTime())) return date;
  return value.toLocaleDateString('en-GB', { ...(weekday ? { weekday: 'short' } : {}), day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
}

export const timeRange = (start, end) => `${start}–${end}`;

// "7 Dec at 3:42 PM" (the wording of the deleted-message notice, 1.8).
export function formatNoticeTime(value) {
  const date = new Date(value);
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day} at ${time}`;
}

export function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Today as a campus date for date inputs (the browser's local date).
export function todayInput() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
