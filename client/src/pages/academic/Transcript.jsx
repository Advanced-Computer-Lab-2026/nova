import React, { useEffect, useState } from 'react';
import { downloadTranscriptPdf, getTranscript } from '../../api/academicHistory.js';
import { coursesLabel, EMPTY, seasonLabel, TRANSCRIPT_RESULT } from './academicFormat.js';
import { AcademicLoading, GpaValue } from './AcademicHistory.jsx';
import { EmptyState } from '../pageKit.jsx';

// Req 56: saves the PDF in the browser by clicking a temporary download link.
function saveFile(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Req 55: select an attended academic year and view its transcript, grouped by Winter,
// Spring, Summer, First makeup and Second makeup (only the seasons that apply).
// studentId = null shows the logged-in advising student's own transcript.
function Transcript({ token, studentId = null }) {
  // '' asks the server for the newest attended year.
  const [year, setYear] = useState('');
  const [transcript, setTranscript] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getTranscript(token, studentId, year)
      .then((result) => { if (!cancelled) setTranscript(result); })
      .catch((fetchError) => { if (!cancelled) setError(fetchError.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, studentId, year]);

  // Req 56: downloads exactly the year that is displayed.
  async function handleDownload() {
    setDownloading(true);
    setDownloadError('');
    try {
      const pdf = await downloadTranscriptPdf(token, studentId, transcript.academicYear);
      const parts = ['transcript', transcript.student.studentId, transcript.academicYear];
      saveFile(pdf, `${parts.filter(Boolean).join('-').replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`);
    } catch (downloadFailure) {
      setDownloadError(downloadFailure.message);
    } finally {
      setDownloading(false);
    }
  }

  if (!transcript && loading) return <AcademicLoading text="Loading transcript…" />;
  if (!transcript) return <div className="notice error academic-notice" role="alert">{error}</div>;

  const { student, attendedYears, academicYear, seasons } = transcript;

  if (attendedYears.length === 0) {
    return <EmptyState title="There are no attended academic years to show yet." />;
  }

  return (
    <div className="academic-transcript">
      <div className="transcript-toolbar">
        <label className="transcript-year">
          <span>Academic year</span>
          <select value={academicYear ?? ''} onChange={(event) => setYear(event.target.value)} disabled={loading}>
            {attendedYears.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <button
          type="button"
          className="primary-button academic-download-button"
          onClick={handleDownload}
          disabled={downloading || loading}
        >
          {downloading ? 'Preparing PDF…' : 'Download PDF'}
        </button>
      </div>

      {error && <div className="notice error academic-notice" role="alert">{error}</div>}
      {downloadError && <div className="notice error academic-notice" role="alert">{downloadError}</div>}

      <div className="transcript-header">
        <div>
          <h4>Transcript · {academicYear}</h4>
          <p>{student.fullName} · {student.studentId ?? EMPTY} · {student.major ?? EMPTY}</p>
        </div>
        <dl>
          <div><dt>Registered hours</dt><dd>{transcript.registeredHours}</dd></div>
          <div><dt>Earned hours</dt><dd>{transcript.earnedHours}</dd></div>
          <div><dt>Cumulative GPA</dt><dd><GpaValue value={student.gpa} /></dd></div>
        </dl>
      </div>

      {/* The seasons of the year as a vertical timeline, one glass block each. */}
      <div className="academic-timeline">
      {seasons.map((season) => (
        <section className="academic-section is-done" key={season.season}>
          <div className="academic-section-heading">
            <h4>{seasonLabel(season.season)}</h4>
            <span className="semester-gpa">
              Semester GPA {season.gpa === null || season.gpa === undefined ? EMPTY : <GpaValue value={season.gpa} decimals={2} />}
            </span>
            <span className="count-pill">
              {coursesLabel(season.courses.length)} · {season.earnedHours} of {season.registeredHours} hours earned
            </span>
          </div>
          <div className="academic-table-wrap">
            <table className="academic-table">
              <thead>
                <tr><th scope="col">Code</th><th scope="col">Course</th><th scope="col" className="academic-number">Credit hours</th><th scope="col">Grade</th><th scope="col">Result</th></tr>
              </thead>
              <tbody>
                {season.courses.map((course, index) => {
                  const result = TRANSCRIPT_RESULT[course.result];
                  return (
                    <tr key={`${course.courseId}-${index}`}>
                      <td className="academic-code">{course.code}</td>
                      <td>{course.name}</td>
                      <td className="academic-number">{course.creditHours}</td>
                      <td>{course.grade ? <span className="academic-grade">{course.grade}</span> : EMPTY}</td>
                      <td>{result ? <span className={result.className}>{result.label}</span> : EMPTY}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      </div>

      <p className="section-hint transcript-note">
        Semester GPA uses the GUC scale (A+ = 0.7 … F = 5.0, lower is better); courses not attended count as F.
        Courses in progress have no grade yet and are not counted in the GPA or the earned hours.
      </p>
    </div>
  );
}

export default Transcript;
