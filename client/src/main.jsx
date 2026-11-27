import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import CalendarConnectionResult from './pages/advising/CalendarConnectionResult.jsx';
import SandboxCheckout from './pages/extraHoursFinance/SandboxCheckout.jsx';
import NebulaSky from './theme/NebulaSky.jsx';
import './design-system.css';
// Nebula theme tokens and shared styles: must come AFTER design-system.css.
import './theme/nebula-theme.css';

// The sandbox payment gateway's hosted checkout (Reqs 91 and 93) is a separate page outside Nova.
const checkout = window.location.pathname.match(/^\/sandbox-gateway\/checkout\/([^/]+)$/);
const calendarResult = new URLSearchParams(window.location.search).get('calendar');

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {checkout ? <SandboxCheckout sessionId={decodeURIComponent(checkout[1])} /> : (
      <>
        {/* The living sky behind the whole app, rendered once. */}
        <NebulaSky />
        {['connected', 'cancelled', 'failed'].includes(calendarResult)
          ? <CalendarConnectionResult result={calendarResult} />
          : <App />}
      </>
    )}
  </React.StrictMode>
);
