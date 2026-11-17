import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import SandboxCheckout from './pages/extraHoursFinance/SandboxCheckout.jsx';
import './design-system.css';

// The sandbox payment gateway's hosted checkout (Reqs 91 and 93) is a separate page outside Nova.
const checkout = window.location.pathname.match(/^\/sandbox-gateway\/checkout\/([^/]+)$/);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {checkout ? <SandboxCheckout sessionId={decodeURIComponent(checkout[1])} /> : <App />}
  </React.StrictMode>
);
