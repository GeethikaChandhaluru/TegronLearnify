import { useNavigate } from 'react-router-dom';

const BookIcon = () => (
  <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);

export default function NotFound() {
  const navigate = useNavigate();
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      background: 'var(--navy)',
      color: 'white', textAlign: 'center', padding: 24,
    }}>
      <div style={{ marginBottom: 24 }}>
        <BookIcon />
      </div>
      <h1 style={{ fontSize: '4rem', fontWeight: 800, color: 'var(--teal)', marginBottom: 8, letterSpacing: '-1px' }}>
        404
      </h1>
      <h2 style={{ fontSize: '1.4rem', fontWeight: 600, marginBottom: 12 }}>Page Not Found</h2>
      <p style={{ color: 'rgba(255,255,255,0.55)', marginBottom: 32, maxWidth: 380, fontSize: '0.95rem' }}>
        This page doesn't exist. Let's get you back on track.
      </p>
      <button className="btn btn-primary" onClick={() => navigate('/')}>
        Back to Home
      </button>
    </div>
  );
}
