import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getSupabase, authCallbackUrl, authErrorMessage, authErrorFromUrl } from '../../services/supabase';
import { GoogleButton, PasswordInput } from '../../components/AuthFields';
import { loginPath, postLoginPath, safeRedirect } from '../../utils/authRedirect';


export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = safeRedirect(params.get('redirect'));
  const { login } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const location = useLocation();
  const [error, setError] = useState(() => authErrorFromUrl(location));
  const [legacyHint, setLegacyHint] = useState(false);
  const [notice, setNotice] = useState('');
  const [unverified, setUnverified] = useState(false);
  const [resending, setResending] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => { setForm({ ...form, [e.target.name]: e.target.value }); setError(''); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError(''); setNotice(''); setUnverified(false); setLegacyHint(false);
    try {
      const userData = await login(form.email, form.password);
      navigate(postLoginPath(redirect, userData), { replace: true });
    } catch (err) {
      setUnverified(err.code === 'email_not_confirmed' || err.response?.data?.code === 'EMAIL_NOT_VERIFIED');
      setLegacyHint(err.code === 'invalid_credentials' || /invalid login credentials/i.test(err.message || ''));
      setError(authErrorMessage(err, 'Sign-in failed. Please try again.'));
    } finally { setLoading(false); }
  };

  const handleResend = async () => {
    setResending(true); setNotice('');
    try {
      const { error: resendError } = await getSupabase().auth.resend({
        type: 'signup', email: form.email.trim(), options: { emailRedirectTo: authCallbackUrl(redirect) },
      });
      if (resendError) throw resendError;
      setError('');
      setNotice('We have sent a new confirmation link. Please check your inbox.');
    } catch (err) {
      setError(authErrorMessage(err, 'Could not send the confirmation email.'));
    } finally { setResending(false); }
  };

  return (
    <div className="auth-layout">
      <div className="auth-brand">
        <div className="auth-brand-logo">Tegron<span>Learnify</span></div>
        <p className="auth-brand-tagline">
          Your ultimate digital library. Thousands of books, one platform.
          Learn, grow, and read at your own pace.
        </p>
        <div className="auth-brand-tags">
          {['10,000+ Books', 'Instant Access', 'Student Friendly', 'Secure Payments'].map(t => (
            <span key={t} className="auth-brand-tag">{t}</span>
          ))}
        </div>
      </div>

      <div className="auth-form-area">
        <div className="auth-card">
          <h2>Welcome Back</h2>
          <p className="subtitle">Sign in to your TegronLearnify account</p>

          {error && (
            <div className="error-msg">
              {error}
              {legacyHint && (
                <div style={{ marginTop: 8, fontSize: 13 }}>
                  Had an account before our new sign-in? <Link to={loginPath(redirect, '/signup')}>Create an account</Link> with
                  the same email or continue with Google. Your purchased books will still be there.
                </div>
              )}
              {unverified && (
                <div style={{ marginTop: 8 }}>
                  <button type="button" className="link-btn" onClick={handleResend} disabled={resending}>
                    {resending ? 'Sending...' : 'Resend confirmation email'}
                  </button>
                </div>
              )}
            </div>
          )}
          {notice && <div className="success-msg">{notice}</div>}

          <GoogleButton redirect={redirect} />

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>Email Address</label>
              <input type="email" name="email" value={form.email} onChange={handleChange} required placeholder="you@example.com" autoComplete="email" />
            </div>
            <div className="form-group">
              <label>Password</label>
              <PasswordInput value={form.password} onChange={handleChange} autoComplete="current-password" />
            </div>
            <div style={{ textAlign: 'right', marginBottom: '20px' }}>
              <Link to="/forgot-password" style={{ fontSize: '13px', color: 'var(--teal)', fontWeight: 500 }}>
                Forgot password?
              </Link>
            </div>
            <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="auth-links">
            Don't have an account?{' '}<Link to={loginPath(redirect, '/signup')}>Create one</Link>
          </div>
          <div className="auth-links" style={{ marginTop: 10 }}>
            <Link to="/">Continue browsing</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
