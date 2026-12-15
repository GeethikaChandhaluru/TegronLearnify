import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getSupabase, authCallbackUrl, authErrorMessage } from '../../services/supabase';
import { GoogleButton, PasswordInput, PasswordStrength } from '../../components/AuthFields';
import { passwordProblem } from '../../utils/password';
import { loginPath, postLoginPath, safeRedirect } from '../../utils/authRedirect';

const MailIcon = () => (
  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="2"/>
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
  </svg>
);

export default function Signup() {
  const [params] = useSearchParams();
  const redirect = safeRedirect(params.get('redirect'));
  const navigate = useNavigate();
  const { completeSignIn } = useAuth();

  const [form, setForm] = useState({ username: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(null);      // { email }
  const [notice, setNotice] = useState('');
  const [resending, setResending] = useState(false);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.username.trim().length < 3) { setError('Name must be at least 3 characters'); return; }
    const problem = passwordProblem(form.password);
    if (problem) { setError(problem); return; }
    if (form.password !== form.confirm) { setError('Passwords do not match'); return; }
    setLoading(true); setError('');
    try {
      const email = form.email.trim();
      const { data, error: signUpError } = await getSupabase().auth.signUp({
        email,
        password: form.password,
        options: { data: { full_name: form.username.trim() }, emailRedirectTo: authCallbackUrl(redirect) },
      });
      if (signUpError) throw signUpError;
      // Supabase hides whether an email is taken: an existing account comes back with no identities
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError('An account with this email already exists. Please sign in or reset your password.');
        return;
      }
      if (data.session) {
        // Email confirmation is switched off in Supabase: signed in straight away
        const user = await completeSignIn(data.session);
        navigate(postLoginPath(redirect, user), { replace: true });
        return;
      }
      setSent({ email });
    } catch (err) {
      setError(authErrorMessage(err, 'Signup failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true); setNotice(''); setError('');
    try {
      const { error: resendError } = await getSupabase().auth.resend({
        type: 'signup', email: sent.email, options: { emailRedirectTo: authCallbackUrl(redirect) },
      });
      if (resendError) throw resendError;
      setNotice('We have sent a new confirmation link. Please check your inbox.');
    } catch (err) {
      setError(authErrorMessage(err, 'Could not send the confirmation email.'));
    } finally { setResending(false); }
  };

  return (
    <div className="auth-layout">
      <div className="auth-brand">
        <div className="auth-brand-logo">Tegron <span>Learnify</span></div>
        <p className="auth-brand-tagline">
          Join thousands of students who trust Tegron Learnify for their learning journey.
        </p>
        <div className="auth-brand-tags">
          {['Read Anywhere', 'Secure', 'Expert Authors', 'Any Device'].map(t => (
            <span key={t} className="auth-brand-tag">{t}</span>
          ))}
        </div>
      </div>

      <div className="auth-form-area">
        <div className="auth-card">
          {sent ? (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
                <MailIcon />
              </div>
              <h2 style={{ marginBottom: 12 }}>Verify Your Email</h2>
              <p className="subtitle">
                We've sent a confirmation link to <strong>{sent.email}</strong>.
                Click the link to activate your account.
              </p>

              {error && <div className="error-msg">{error}</div>}
              {notice && <div className="success-msg">{notice}</div>}

              <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Didn't get the email?{' '}
                <button type="button" className="link-btn" onClick={handleResend} disabled={resending}>
                  {resending ? 'Sending...' : 'Resend confirmation email'}
                </button>
              </p>
              <Link to={loginPath(redirect)} className="btn btn-primary" style={{ marginTop: 24, display: 'inline-flex' }}>
                Back to Login
              </Link>
            </div>
          ) : (
            <>
              <h2>Create Account</h2>
              <p className="subtitle">Start your reading journey today</p>

              {error && <div className="error-msg">{error}</div>}

              <GoogleButton redirect={redirect} />

              <form onSubmit={handleSubmit}>
                <div className="form-group">
                  <label>Name</label>
                  <input
                    type="text" name="username" value={form.username}
                    onChange={handleChange} required minLength={3} maxLength={60} autoComplete="name" placeholder="Your name"
                  />
                </div>
                <div className="form-group">
                  <label>Email Address</label>
                  <input
                    type="email" name="email" value={form.email}
                    onChange={handleChange} required autoComplete="email" placeholder="you@example.com"
                  />
                </div>
                <div className="form-group">
                  <label>Password</label>
                  <PasswordInput value={form.password} onChange={handleChange} minLength={8} placeholder="Create a password" autoComplete="new-password" />
                  <PasswordStrength value={form.password} />
                </div>
                <div className="form-group">
                  <label>Confirm Password</label>
                  <PasswordInput name="confirm" value={form.confirm} onChange={handleChange} minLength={8} placeholder="Re-enter password" autoComplete="new-password" />
                </div>

                <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                  {loading ? 'Creating account...' : 'Create Account'}
                </button>
              </form>

              <div className="auth-links">
                Already have an account?{' '}
                <Link to={loginPath(redirect)}>Sign in</Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
