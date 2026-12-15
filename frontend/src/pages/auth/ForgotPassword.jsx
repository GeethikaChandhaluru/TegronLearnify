import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getSupabase, resetPasswordUrl, authErrorMessage } from '../../services/supabase';
import toast from 'react-hot-toast';

const MailIcon = () => (
  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="2"/>
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
  </svg>
);

export default function ForgotPassword() {
  const [email, setEmail]     = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent]       = useState(false);
  const [error, setError]     = useState('');
  const [notice, setNotice]   = useState('');

  const handleSubmit = async (e) => {
    e?.preventDefault();
    setLoading(true); setError(''); setNotice('');
    try {
      const { error: resetError } = await getSupabase().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: resetPasswordUrl(),
      });
      if (resetError) throw resetError;
      setNotice(sent
        ? 'Another reset link has been sent. Please check your inbox and spam folder.'
        : 'Reset link sent! Please check your inbox and spam folder.');
      setSent(true);
      toast.success('Reset link sent! Check your inbox and spam folder.');
    } catch (err) {
      setError(authErrorMessage(err, 'Could not send the reset email. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-layout">
      <div className="auth-brand">
        <div className="auth-brand-logo">Tegron <span>Learnify</span></div>
        <p className="auth-brand-tagline">
          No worries. We'll send a reset link to your registered email address.
        </p>
      </div>

      <div className="auth-form-area">
        <div className="auth-card">
          {sent ? (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
                <MailIcon />
              </div>
              <h2 style={{ marginBottom: 12 }}>Check Your Email</h2>
              <p className="subtitle">
                If an account exists for <strong>{email}</strong>, we've sent a password reset link.
                The link is valid for a limited time.
              </p>
              {notice && <div className="success-msg">{notice}</div>}
              {error && <div className="error-msg">{error}</div>}
              <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Didn't get the email?{' '}
                <button type="button" className="link-btn" onClick={handleSubmit} disabled={loading}>
                  {loading ? 'Sending...' : 'Resend reset link'}
                </button>
              </p>
              <Link to="/login" className="btn btn-primary" style={{ marginTop: 24, display: 'inline-flex' }}>
                Back to Login
              </Link>
            </div>
          ) : (
            <>
              <h2>Forgot Password?</h2>
              <p className="subtitle">Enter your email to receive a reset link</p>

              {error && <div className="error-msg">{error}</div>}

              <form onSubmit={handleSubmit}>
                <div className="form-group">
                  <label>Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(''); }}
                    placeholder="you@example.com"
                    required
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                  {loading ? 'Sending...' : 'Send Reset Link'}
                </button>
              </form>

              <div className="auth-links">
                Remember your password?{' '}
                <Link to="/login">Sign in</Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
