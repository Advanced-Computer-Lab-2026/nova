import React, { useEffect, useState } from 'react';

function App() {
  const [status, setStatus] = useState('Checking backend...');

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
    </div>
  );
}

export default App;