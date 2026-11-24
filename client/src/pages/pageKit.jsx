import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './pageKit.css';

// A small planet (Nebula guide, Section 4: "EmptyState with a small planet icon").
function PlanetIcon() {
  return (
    <svg className="kit-empty-icon" width="36" height="36" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="9" />
      <ellipse cx="20" cy="20" rx="16" ry="5" transform="rotate(-24 20 20)" />
    </svg>
  );
}

// Small building blocks shared by the workspace pages, so loading, empty, busy and
// confirmation states look and behave the same everywhere (NOVA UI/UX guide, page 2).

// Skeleton lines shaped like the content that is loading. Use `rows` for table-like content.
export function Skeleton({ lines = 4, rows = false, label = 'Loading' }) {
  return (
    <div className={`kit-skeleton ${rows ? 'is-rows' : ''}`} role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, index) => <span key={index} />)}
    </div>
  );
}

// Explains why a list is empty and what to do next.
export function EmptyState({ title, children, action }) {
  return (
    <div className="kit-empty">
      <PlanetIcon />
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

// A button that shows a spinner and a busy label, ignores repeated clicks and keeps its size.
export function BusyButton({ busy, busyLabel, children, className = 'primary-button', disabled, ...props }) {
  return (
    <button {...props} className={`${className} kit-busy`} disabled={busy || disabled} aria-busy={busy || undefined}>
      {busy && <span className="kit-spinner" aria-hidden="true" />}
      {busy ? busyLabel : children}
    </button>
  );
}

// Status shown as text plus a tone; colour is never the only signal.
export function Pill({ tone = 'muted', children }) {
  return <span className={`kit-pill is-${tone}`}>{children}</span>;
}

// Field-level error placed directly under its field.
export function FieldError({ id, message }) {
  if (!message) return null;
  return <small id={id} className="kit-field-error" role="alert">{message}</small>;
}

// Confirmation dialog for irreversible actions. Escape or Cancel closes it; focus starts on Cancel.
export function ConfirmDialog({ title, children, confirmLabel, busyLabel, busy, tone = 'danger', onConfirm, onCancel }) {
  const cancelRef = useRef(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  // Rendered into the app shell (not inside the page), so it always covers the screen, even while
  // a page transition is running, and keeps the Nebula theme styles.
  const host = (typeof document !== 'undefined' && (document.querySelector('.app-shell') || document.body)) || null;
  const dialog = (
    <div className="kit-dialog-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
      <div className="kit-dialog" role="alertdialog" aria-modal="true" aria-labelledby="kit-dialog-title">
        <h2 id="kit-dialog-title">{title}</h2>
        <p>{children}</p>
        <div className="kit-actions">
          <button ref={cancelRef} type="button" className="secondary-button" onClick={onCancel} disabled={busy}>Cancel</button>
          <BusyButton type="button" className={tone === 'danger' ? 'danger-button' : 'primary-button'} busy={busy} busyLabel={busyLabel} onClick={onConfirm}>
            {confirmLabel}
          </BusyButton>
        </div>
      </div>
    </div>
  );
  return host ? createPortal(dialog, host) : dialog;
}

// Formats a stored date (saved at midnight UTC) without shifting it into the local time zone.
export function formatDay(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const capitalize = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '');
