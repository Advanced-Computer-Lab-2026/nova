// Shared CSV export helpers (reqs 126 and 127).

// One CSV cell: quoted, inner quotes doubled, and a leading = + - @ neutralised so spreadsheet
// apps do not run it as a formula. Values like 64-12345 start with a digit, so they are unaffected.
export function csvCell(value) {
  let text = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

// A whole CSV file from a header row and data rows. The byte-order mark lets Excel read Arabic names.
export function toCsv(header, rows) {
  return `﻿${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

// "12 Nov 2026, 18:45" in the university's time zone, the same format the pages show.
export function formatCsvDate(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo',
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
  }).format(new Date(value));
}
