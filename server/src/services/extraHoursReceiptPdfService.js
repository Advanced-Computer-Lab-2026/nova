import PDFDocument from 'pdfkit';

// Req 94: PDF of a paid receipt or of a deferred-payment confirmation. The two documents have
// different titles, colours and wording, and the confirmation states that it is not a receipt.
const INK = '#173532';
const MUTED = '#677b76';
const LINE = '#dfe8e3';
const PAID = '#147968';
const DEFERRED = '#9a5b00';

const money = (amount, currency = 'EGP') => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(amount)} ${currency}`;
const day = value => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo' }).format(new Date(value)) : '-');
const dateTime = value => (value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo' }).format(new Date(value)) : '-');

export function settlementDocumentFileName(document) {
  const kind = document.kind === 'payment_receipt' ? 'receipt' : 'deferred-payment-confirmation';
  const reference = document.transactionReference ?? document.deferredChargeReference;
  return `nova-${kind}-${reference}.pdf`.replace(/[^A-Za-z0-9._-]+/g, '-');
}

function facts(doc, rows, left, width) {
  const labelWidth = 170;
  for (const [label, value] of rows) {
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(label, left, y, { width: labelWidth });
    doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(String(value ?? '-'), left + labelWidth, y, { width: width - labelWidth });
    doc.moveDown(0.45);
  }
}

function itemsTable(doc, document, left, width) {
  const columns = [
    ['Course', 0.46, 'left'], ['Credit hours', 0.16, 'right'], ['Price / hour', 0.19, 'right'], ['Subtotal', 0.19, 'right']
  ];
  const row = (values, bold) => {
    const y = doc.y;
    let x = left;
    columns.forEach(([, share, align], index) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor(INK).text(values[index], x + 4, y, { width: width * share - 8, align });
      x += width * share;
    });
    doc.y = y + 18;
    doc.moveTo(left, doc.y - 4).lineTo(left + width, doc.y - 4).strokeColor(LINE).lineWidth(0.8).stroke();
  };
  row(columns.map(([title]) => title), true);
  for (const item of document.items) {
    row([`${item.code}  ${item.name}`, String(item.creditHours), money(item.pricePerHour, document.currency), money(item.subtotal, document.currency)]);
  }
  row(['Total', String(document.requestedHours), '', money(document.amountPaid ?? document.amountDue, document.currency)], true);
}

export function renderSettlementDocumentPdf(document) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `${document.title} ${document.transactionReference ?? document.deferredChargeReference}` } });
  const left = 50;
  const width = doc.page.width - 100;
  const isReceipt = document.kind === 'payment_receipt';
  const accent = isReceipt ? PAID : DEFERRED;

  doc.font('Helvetica-Bold').fontSize(9).fillColor(PAID).text('Nova University Schedule Management', left, 45);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('German University in Cairo · Extra credit hours', left, 58);
  doc.font('Helvetica-Bold').fontSize(22).fillColor(INK).text(document.title, left, 84);
  doc.roundedRect(left, 116, width, 30, 6).fill(isReceipt ? '#e2f1ec' : '#fdf1d8');
  doc.font('Helvetica-Bold').fontSize(11).fillColor(accent)
    .text(isReceipt ? `PAID · ${money(document.amountPaid, document.currency)}` : `NOT PAID · AMOUNT DUE ${money(document.amountDue, document.currency)}`, left + 12, 126, { width: width - 24 });
  doc.y = 162;

  if (!isReceipt) {
    doc.font('Helvetica-Bold').fontSize(10).fillColor(DEFERRED).text(document.notice, left, doc.y, { width });
    doc.moveDown(0.9);
  }

  facts(doc, [
    ['Student', `${document.student.fullName} (${document.student.studentId})`],
    ['Email', document.student.email],
    ['Term', document.term],
    ['Extra-hours request ID', document.requestId],
    ...(isReceipt
      ? [
        ['Payment method', document.paymentMethod],
        ['Transaction reference', document.transactionReference],
        ...(document.gatewayTransactionId ? [['Gateway transaction ID', document.gatewayTransactionId]] : []),
        ['Payment date', dateTime(document.paidAt)],
        ['Amount paid', money(document.amountPaid, document.currency)]
      ]
      : [
        ['Deferred-charge reference', document.deferredChargeReference],
        ['Related installment', document.installment],
        ['Installment due date', day(document.installmentDueDate)],
        ['Amount due', money(document.amountDue, document.currency)],
        ['Confirmation date', dateTime(document.confirmedAt)]
      ])
  ], left, width);

  doc.moveDown(0.8);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(INK).text('Approved extra credit hours', left, doc.y);
  doc.moveDown(0.5);
  itemsTable(doc, document, left, width);

  doc.moveDown(1.2);
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(isReceipt
    ? 'This receipt confirms that the amount above was paid in full. The approved extra hours are active.'
    : 'The approved extra hours are active. The amount above will be added to the installment shown and remains outstanding until that installment is paid.',
  left, doc.y, { width });
  doc.text(`Generated by Nova on ${dateTime(new Date())}.`, left, doc.y + 4, { width });
  doc.end();
  return doc;
}
