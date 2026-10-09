import PDFDocument from 'pdfkit';

// Same colours as the schedule PDF (schedulePdfService.js) and the web pages.
const BRAND = '#147968';
const INK = '#173532';
const MUTED = '#677b76';
const LINE = '#dfe8e3';
const ROW_FILL = '#f6f9f7';

const SEASON_LABELS = {
  winter: 'Winter',
  spring: 'Spring',
  summer: 'Summer',
  first_makeup: 'First makeup',
  second_makeup: 'Second makeup'
};

const RESULT_LABELS = {
  passed: 'Passed',
  failed: 'Failed',
  not_attended: 'Not attended',
  in_progress: 'In progress'
};

const RESULT_COLORS = {
  passed: '#176448',
  failed: '#9d3838',
  not_attended: '#8b5c12',
  in_progress: '#4864b8'
};

// e.g. countLabel(1, 'course') -> "1 course", countLabel(3, 'course') -> "3 courses"
const countLabel = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// e.g. 2.7 -> "2.70"; "-" when the season has no graded course.
const formatGpa = (gpa) => (gpa === null || gpa === undefined ? '-' : gpa.toFixed(2));

const ROW_HEIGHT = 18;
const HEADER_ROW_HEIGHT = 20;

// e.g. transcript-61-1001-2025-2026.pdf
export function buildTranscriptFileName(transcript) {
  const parts = ['transcript', transcript.student.studentId, transcript.academicYear];
  return `${parts.filter(Boolean).join('-').replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`;
}

// Column widths (in points) for a table of the given total width.
function columns(left, width) {
  const code = 70;
  const hours = 62;
  const grade = 48;
  const result = 82;
  const course = width - code - hours - grade - result;
  let x = left;
  const next = (w) => { const start = x; x += w; return { x: start, width: w }; };
  return {
    code: next(code),
    course: next(course),
    hours: next(hours),
    grade: next(grade),
    result: next(result)
  };
}

// Writes one line of text in a cell: never wraps, ends with "..." when it is too long.
function cell(doc, text, column, y, options = {}) {
  doc.text(String(text), column.x + 6, y, {
    width: column.width - 12,
    height: 11,
    lineBreak: false,
    ellipsis: true,
    ...options
  });
}

function drawHeader(doc, transcript, left, width) {
  const { student } = transcript;

  doc.font('Helvetica-Bold').fontSize(9).fillColor(BRAND).text('Nova University Schedule Management', left, 40);
  doc.font('Helvetica-Bold').fontSize(20).fillColor(INK).text('Academic transcript', left, 54);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(INK).text(`Academic year ${transcript.academicYear}`, left, 80);

  const facts = [
    ['Student', student.fullName],
    ['Student ID', student.studentId ?? '-'],
    ['Major', student.major ?? '-'],
    ['Cumulative GPA', student.gpa ?? '-'],
    ['Registered hours', transcript.registeredHours],
    ['Earned hours', transcript.earnedHours]
  ];

  const boxTop = 102;
  const boxHeight = 44;
  const factWidth = width / facts.length;
  doc.roundedRect(left, boxTop, width, boxHeight, 6).fill('#f4f8f6');
  facts.forEach(([label, value], index) => {
    const x = left + index * factWidth + 10;
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(label, x, boxTop + 9, { width: factWidth - 16, lineBreak: false, ellipsis: true });
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(String(value), x, boxTop + 22, { width: factWidth - 16, height: 13, lineBreak: false, ellipsis: true });
  });

  return boxTop + boxHeight + 18;
}

function drawTableHeader(doc, cols, left, width, y) {
  doc.rect(left, y, width, HEADER_ROW_HEIGHT).fill('#eef3f0');
  doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED);
  cell(doc, 'CODE', cols.code, y + 6);
  cell(doc, 'COURSE', cols.course, y + 6);
  cell(doc, 'HOURS', cols.hours, y + 6);
  cell(doc, 'GRADE', cols.grade, y + 6);
  cell(doc, 'RESULT', cols.result, y + 6);
  return y + HEADER_ROW_HEIGHT;
}

// Draws one season: its title, then a table of its courses. Starts a new page (and repeats
// the table header) whenever the next row would not fit.
function drawSeason(doc, season, left, width, startY, bottom) {
  const cols = columns(left, width);
  let y = startY;

  // Keep the season title together with its table header and first row.
  if (y + 22 + HEADER_ROW_HEIGHT + ROW_HEIGHT > bottom) {
    doc.addPage();
    y = doc.page.margins.top;
  }

  const title = SEASON_LABELS[season.season] ?? season.season;
  doc.font('Helvetica-Bold').fontSize(12).fillColor(INK).text(title, left, y);
  const titleWidth = doc.widthOfString(title);
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(MUTED)
    .text(`${countLabel(season.courses.length, 'course')} · ${season.earnedHours} of ${season.registeredHours} credit hours earned`, left, y + 2, { width, align: 'right' });
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor(BRAND)
    .text(`Semester GPA ${formatGpa(season.gpa)}`, left + titleWidth + 12, y + 2, { width: 140, lineBreak: false });
  y += 20;
  y = drawTableHeader(doc, cols, left, width, y);

  season.courses.forEach((course, index) => {
    if (y + ROW_HEIGHT > bottom) {
      doc.addPage();
      y = drawTableHeader(doc, cols, left, width, doc.page.margins.top);
    }

    if (index % 2 === 1) doc.rect(left, y, width, ROW_HEIGHT).fill(ROW_FILL);

    const textY = y + 5;
    doc.font('Helvetica-Bold').fontSize(9).fillColor(INK);
    cell(doc, course.code, cols.code, textY);
    doc.font('Helvetica').fontSize(9).fillColor(INK);
    cell(doc, course.name, cols.course, textY);
    cell(doc, course.creditHours, cols.hours, textY);
    doc.font('Helvetica-Bold');
    cell(doc, course.grade ?? '-', cols.grade, textY);
    doc.fillColor(RESULT_COLORS[course.result] ?? INK);
    cell(doc, RESULT_LABELS[course.result] ?? course.result, cols.result, textY);

    y += ROW_HEIGHT;
    doc.lineWidth(0.5).strokeColor(LINE).moveTo(left, y).lineTo(left + width, y).stroke();
  });

  return y + 18;
}

// Req 56: builds a PDF of the transcript shown on screen. `transcript` is the result of
// buildTranscript() in academicHistoryService.js. Resolves with the PDF as a Buffer.
export function createTranscriptPdf(transcript) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: `Transcript ${transcript.academicYear} - ${transcript.student.fullName}`,
        Author: 'Nova'
      }
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      const left = doc.page.margins.left;
      const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
      // Room is left at the bottom of each page for the two-line footer.
      const bottom = doc.page.height - doc.page.margins.bottom - 38;

      let y = drawHeader(doc, transcript, left, width);

      if (transcript.seasons.length === 0) {
        doc.font('Helvetica').fontSize(10).fillColor(MUTED).text('No courses for this academic year.', left, y);
      }
      transcript.seasons.forEach((season) => {
        y = drawSeason(doc, season, left, width, y, bottom);
      });

      // Footer on every page.
      const generatedOn = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      const { start, count } = doc.bufferedPageRange();
      for (let page = start; page < start + count; page += 1) {
        doc.switchToPage(page);
        const footerY = doc.page.height - doc.page.margins.bottom - 24;
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor('#83928e')
          .text(
            'Semester GPA uses the GUC scale (A+ = 0.7 ... F = 5.0, lower is better). Not attended counts as F. Courses in progress have no grade and are not counted.',
            left,
            footerY,
            { width, lineBreak: false }
          )
          .text(`Generated by Nova on ${generatedOn}.`, left, footerY + 11, { width: width - 60, lineBreak: false })
          .text(`Page ${page - start + 1} of ${count}`, left, footerY + 11, { width, align: 'right', lineBreak: false });
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}
