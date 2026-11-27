import { CalendarCheck, CalendarX } from 'lucide-react';
import './calendarResult.css';

const outcomes = {
  connected: ['Google Calendar connected', 'You can now sync your processed schedule from the Calendar page.'],
  cancelled: ['Calendar connection cancelled', 'You can return to the Calendar page whenever you’re ready to connect.'],
  failed: ['Google Calendar connection failed', 'Open Calendar from your dashboard and try connecting again.']
};

export default function CalendarConnectionResult({ result }) {
  const [title, message] = outcomes[result];
  const Icon = result === 'connected' ? CalendarCheck : CalendarX;
  return <main className="nova-theme calendar-result">
    <section className="kit-card" aria-labelledby="calendar-result-title">
      <Icon size={36} aria-hidden="true" />
      <h1 id="calendar-result-title">{title}</h1>
      <p>{message}</p>
      <button type="button" className="primary-button" onClick={() => {
        const dashboard = new URL(window.location.href);
        dashboard.searchParams.delete('calendar');
        dashboard.hash = 'dashboard';
        window.location.replace(dashboard.href);
      }}>Go to dashboard</button>
    </section>
  </main>;
}
