import React, { useEffect, useId, useRef } from 'react';

// A small accessible dialog on the browser's native <dialog>, shared by the advising overview
// (missing courses) and the exit-exam request (form and read-only view):
// - the page behind is dimmed and cannot be used, focus stays inside;
// - Esc and the × close it (not while busy), and focus returns to the element that opened it;
// - focus starts on the first field, or on an element marked data-autofocus (e.g. "Close").
function OverviewDialog({ open, title, onClose, returnFocusTo, children, busy = false, compact = false }) {
  const dialogRef = useRef(null);
  const ids = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Not the × button: the first field of a form, otherwise the marked element.
      dialog.querySelector('form input, form textarea, [data-autofocus]')?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      // compact: less padding and only as wide as its content (e.g. the missing-courses list).
      className={compact ? 'exit-dialog is-compact' : 'exit-dialog'}
      aria-labelledby={`${ids}-title`}
      // Only this dialog's own events: React also passes up the close / Esc of a pop-up opened
      // inside it (e.g. the decision confirmation), which must not close this dialog.
      // Esc: do not close while something is being sent.
      onCancel={(event) => { if (event.target === event.currentTarget && busy) event.preventDefault(); }}
      onClose={(event) => {
        if (event.target !== event.currentTarget) return;
        onClose();
        returnFocusTo?.current?.focus();
      }}
    >
      <div className="exit-dialog-header">
        <h3 className="exit-dialog-title" id={`${ids}-title`}>{title}</h3>
        <button type="button" className="exit-dialog-close" aria-label="Close" onClick={() => dialogRef.current?.close()} disabled={busy}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {open && children}
    </dialog>
  );
}

export default OverviewDialog;
