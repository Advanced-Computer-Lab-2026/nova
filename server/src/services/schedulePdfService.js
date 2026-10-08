import PDFDocument from 'pdfkit';
import { toMinutes } from './scheduleViewService.js';

const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const TYPE_COLORS = {
  lecture: { fill: '#e2f1ec', bar: '#147968', text: '#0f4f45' },
  tutorial: { fill: '#fdf1d8', bar: '#c98a1b', text: '#6f4a0d' },
  lab: { fill: '#e7ecfa', bar: '#4864b8', text: '#2b3f7e' }
};

const INK = '#173532';
const MUTED = '#677b76';
const LINE = '#dfe8e3';

function formatTerm(term) {
  if (!term) return 'Unknown term';
  return `${term.season.charAt(0).toUpperCase()}${term.season.slice(1)} ${term.academicYear}`;
}

// e.g. nova-schedule-52-1001-winter-2026-2027.pdf
export function buildScheduleFileName(schedule) {
  const parts = ['nova-schedule', schedule.student.studentId, schedule.term?.season, schedule.term?.academicYear];
  return `${parts.filter(Boolean).join('-').replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`;
}

function drawHeader(doc, schedule, left, width) {
  const { student } = schedule;
  const totalCreditHours = schedule.courses.reduce((total, course) => total + course.creditHours, 0);

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#147968').text('Nova University Schedule Management', left, 36);
  doc.font('Helvetica-Bold').fontSize(20).fillColor(INK).text('Weekly schedule', left, 50);
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor(INK)
    .text(
      `${student.fullName}   ID ${student.studentId}   ${student.major}, semester ${student.currentSemester}`,
      left,
      77,
      { width }
    );

  const facts = [
    `Term: ${formatTerm(schedule.term)}`,
    schedule.groupNumber ? `Group: ${schedule.groupNumber}` : null,
    `Total credit hours: ${totalCreditHours}`,
    `Days off: ${schedule.daysOff.length ? schedule.daysOff.join(', ') : 'None'}`
  ].filter(Boolean);
  doc.fontSize(9).fillColor(MUTED).text(facts.join('     '), left, 93, { width });
}

// Wraps text to at most `maxLines` lines of `width`, ending with "..." when it is cut short.
// Uses the font and size currently set on the document.
function wrapText(doc, text, width, maxLines) {
  const lines = [];
  let current = '';

  String(text).split(/\s+/).forEach((word) => {
    const candidate = current ? `${current} ${word}` : word;
    if (current && doc.widthOfString(candidate) > width) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  });
  if (current) lines.push(current);

  if (lines.length <= maxLines) return lines;

  let last = lines[maxLines - 1];
  while (last && doc.widthOfString(`${last}...`) > width) last = last.slice(0, -1);
  return [...lines.slice(0, maxLines - 1), `${last.trimEnd()}...`];
}

// Draws one class inside its day column. When a class is too short for every line, the course
// name is left out first, then the room, time and type, so the course code always shows.
function drawSession(doc, session, x, y, width, height) {
  const colors = TYPE_COLORS[session.type] ?? TYPE_COLORS.lecture;
  doc.roundedRect(x, y, width, height, 3).fill(colors.fill);
  doc.rect(x, y, 2.5, height).fill(colors.bar);

  const textX = x + 7;
  const textWidth = width - 11;
  const padding = Math.max(1, Math.min(4, (height - 10.5) / 2));
  const available = height - padding - 3;

  const code = { text: session.courseCode, font: 'Helvetica-Bold', size: 8.5, lineHeight: 10.5 };
  const name = { text: session.courseName, font: 'Helvetica', size: 7.5, lineHeight: 9 };
  const details = [
    { text: `${TYPE_LABELS[session.type] ?? session.type} ${session.groupNumber}`, font: 'Helvetica-Bold', size: 7.5, lineHeight: 9.5 },
    { text: `${session.startTime} to ${session.endTime}`, font: 'Helvetica', size: 7.5, lineHeight: 9 },
    { text: `Room ${session.room}`, font: 'Helvetica', size: 7.5, lineHeight: 9 }
  ];

  let used = code.lineHeight;
  const shownDetails = details.filter((line) => {
    if (used + line.lineHeight > available) return false;
    used += line.lineHeight;
    return true;
  });
  const nameRows =
    shownDetails.length === details.length
      ? Math.min(2, Math.floor((available - used) / name.lineHeight))
      : 0;

  let cursor = y + padding;
  const draw = (line, maxRows) => {
    doc.font(line.font).fontSize(line.size).fillColor(colors.text);
    wrapText(doc, line.text, textWidth, maxRows).forEach((row) => {
      doc.text(row, textX, cursor, { lineBreak: false });
      cursor += line.lineHeight;
    });
  };

  draw(code, 1);
  if (nameRows > 0) draw(name, nameRows);
  shownDetails.forEach((line) => draw(line, 1));
}

function drawWeek(doc, schedule, left, top, width, maxHeight) {
  const sessions = schedule.days.flatMap((day) => day.sessions);
  const earliest = sessions.length ? Math.min(...sessions.map((s) => toMinutes(s.startTime))) : 8 * 60;
  const latest = sessions.length ? Math.max(...sessions.map((s) => toMinutes(s.endTime))) : 17 * 60;
  const rangeStart = Math.floor(earliest / 60) * 60;
  const rangeEnd = Math.ceil(latest / 60) * 60;

  const axisWidth = 34;
  const headerHeight = 20;
  const scale = Math.min((maxHeight - headerHeight) / (rangeEnd - rangeStart), 0.95); // points per minute
  const bodyTop = top + headerHeight;
  const bodyHeight = (rangeEnd - rangeStart) * scale;
  const dayWidth = (width - axisWidth) / schedule.days.length;
  const gridLeft = left + axisWidth;

  doc.lineWidth(0.5).strokeColor(LINE);
  for (let minute = rangeStart; minute <= rangeEnd; minute += 60) {
    const y = bodyTop + (minute - rangeStart) * scale;
    doc.moveTo(gridLeft, y).lineTo(left + width, y).stroke();
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#83928e')
      .text(`${String(minute / 60).padStart(2, '0')}:00`, left, y - 3, { width: axisWidth - 6, align: 'right' });
  }

  // Days off are shaded over the hour lines, so the label stays readable.
  schedule.days.forEach((day, index) => {
    if (!day.isDayOff) return;
    const x = gridLeft + index * dayWidth;
    doc.rect(x, bodyTop, dayWidth, bodyHeight).fill('#f1f5f3');
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#6f827c')
      .text('Day off', x, bodyTop + bodyHeight / 2 - 5, { width: dayWidth, align: 'center' });
  });
  doc.moveTo(gridLeft, bodyTop).lineTo(left + width, bodyTop).stroke();
  doc.moveTo(gridLeft, bodyTop + bodyHeight).lineTo(left + width, bodyTop + bodyHeight).stroke();

  schedule.days.forEach((day, index) => {
    const x = gridLeft + index * dayWidth;
    doc.moveTo(x, top).lineTo(x, bodyTop + bodyHeight).stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(day.isDayOff ? '#83928e' : INK)
      .text(day.day, x, top + 6, { width: dayWidth, align: 'center' });

    day.sessions.forEach((session) => {
      const start = toMinutes(session.startTime);
      const y = bodyTop + (start - rangeStart) * scale + 1;
      const height = (toMinutes(session.endTime) - start) * scale - 2;
      drawSession(doc, session, x + 2, y, dayWidth - 4, height);
    });
  });
  doc.moveTo(left + width, top).lineTo(left + width, bodyTop + bodyHeight).stroke();
}

// Req 49: builds a one-page PDF of a processed schedule (weekly calendar with days off).
// `schedule` is the view built by buildScheduleView. Resolves with the PDF as a Buffer.
export function createSchedulePdf(schedule) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 36,
      info: { Title: `Weekly schedule - ${schedule.student.fullName}`, Author: 'Nova' }
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      const left = doc.page.margins.left;
      const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
      const footerY = doc.page.height - doc.page.margins.bottom - 12;

      drawHeader(doc, schedule, left, width);
      drawWeek(doc, schedule, left, 116, width, footerY - 12 - 116);

      const processedOn = schedule.processedAt
        ? `Processed on ${new Date(schedule.processedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. `
        : '';
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor('#83928e')
        .text(`${processedOn}Generated by Nova.`, left, footerY, { width, lineBreak: false });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}
