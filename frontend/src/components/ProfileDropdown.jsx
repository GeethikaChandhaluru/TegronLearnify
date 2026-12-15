import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';

const HomeIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
    <polyline points="9 22 9 12 15 12 15 22"/>
  </svg>
);

const BookIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);

const CartIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="21" r="1"/>
    <circle cx="20" cy="21" r="1"/>
    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
  </svg>
);

const LogoutIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
    <polyline points="16 17 21 12 16 7"/>
    <line x1="21" y1="12" x2="9" y2="12"/>
  </svg>
);

export default function ProfileDropdown({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const initial = (user?.username || user?.email || 'U').charAt(0).toUpperCase();

  return (
    <div className="profile-dropdown" ref={ref}>
      <div className="profile-avatar" onClick={() => setOpen(o => !o)} title={user?.username || user?.email}>
        {initial}
      </div>

      {open && (
        <div className="profile-menu">
          <div className="profile-menu-header">
            <div className="name">{user?.username || 'User'}</div>
            <div className="email">{user?.email}</div>
          </div>

          <Link to="/" onClick={() => setOpen(false)}>
            <HomeIcon /> Home
          </Link>
          <Link to="/my-books" onClick={() => setOpen(false)}>
            <BookIcon /> My Books
          </Link>
          <Link to="/cart" onClick={() => setOpen(false)}>
            <CartIcon /> Cart
          </Link>

          <div style={{ borderTop: '1px solid #E2E8F0', margin: '4px 0' }} />

          <button className="logout-btn" onClick={() => { setOpen(false); onLogout(); }}>
            <LogoutIcon /> Logout
          </button>
        </div>
      )}
    </div>
  );
}
