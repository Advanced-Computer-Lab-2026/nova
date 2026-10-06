import React, { useEffect, useState } from 'react';
import CreateCourseOfferingPage from './pages/admin/CreateCourseOfferingPage.jsx';
import EditCourseOfferingPage from './pages/admin/EditCourseOfferingPage.jsx';

function App() {
  const [status, setStatus] = useState('Checking backend...');
  const [page, setPage] = useState('create-offering');

  useEffect(() => {
    fetch('http://localhost:5000/api/health')
      .then(res => res.json())
      .then(data => setStatus(`Backend Status: ${data.status} - ${data.message}`))
      .catch(() => setStatus('Backend Status: Offline (Check if server is running)'));
  }, []);

  return (
    <div style={{ fontFamily: 'sans-serif', textAlign: 'center', marginTop: '50px' }}>
      <h1>Nova - University Schedule Management System</h1>
      <p>{status}</p>

      {/* Temporary: until the team adds routing/navigation, switch pages here. */}
      <nav className="temp-nav">
        <button
          type="button"
          aria-pressed={page === 'create-offering'}
          onClick={() => setPage('create-offering')}
        >
          Create offering
        </button>
        <button
          type="button"
          aria-pressed={page === 'edit-offering'}
          onClick={() => setPage('edit-offering')}
        >
          Manage offerings
        </button>
      </nav>

      {page === 'create-offering' ? <CreateCourseOfferingPage /> : <EditCourseOfferingPage />}
    </div>
  );
}

export default App;
