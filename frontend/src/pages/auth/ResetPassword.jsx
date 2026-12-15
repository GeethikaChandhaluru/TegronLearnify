import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { supabase, authErrorFromUrl, authErrorMessage, AUTH_NOT_CONFIGURED } from '../../services/supabase';
import { postLoginPath } from '../../utils/authRedirect';
import { PasswordInput, PasswordStrength } from '../../components/AuthFields';
import { passwordProblem } from '../../utils/password';
import Loader from '../../components/Loader';
import toast from 'react-hot-toast';

export default function ResetPassword() {
  const navigate = useNavigate();
  const location = useLocation();
  const { completeSignIn } = useAuth();
  const [status, setStatus]   = useState('checking'); // checking | valid | invalid | done
  const [form, setForm]       = useState({ password: '', confirm: '' });
  const [error, setError]     = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // The Supabase client reads the recovery session from the link's URL
    const urlError = authErrorFromUrl(location);
    if (urlError || !supabase) {
      setError(urlError || AUTH_NOT_CONFIGURED);
      setStatus('invalid');
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        window.history.replaceState(null, '', window.location.pathname);
        setStatus('valid');
      } else {
        setError('This password reset link is invalid or has expired.');
        setStatus('invalid');
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- read the link once

  const handleChange = (e) => { setForm({ ...form, [e.target.name]: e.target.value }); setError(''); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = passwordProblem(form.password);
    if (problem) { setError(problem); return; }
    if (form.password !== form.confirm) { setError('Passwords do not match'); return; }
    setLoading(true); setError('');
    try {
      const { data, error: updateError } = await supabase.auth.updateUser({ password: form.password });
      if (updateError) throw updateError;
      toast.success('Password updated');
      // The recovery link already proved who they are: sign them straight in
      try {
        const { data: s } = await supabase.auth.getSession();
        const user = await completeSignIn(s.session || data.session);
        navigate(postLoginPath('', user), { replace: true });
      } catch {
        setStatus('done');
      }
    } catch (err) {
      setError(authErrorMessage(err, 'Could not reset password. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-layout">
      <div className="auth-brand">
        <div className="auth-brand-logo">Tegron <span>Learnify</span></div>
        <p className="auth-brand-tagline">
          Choose a new password for your account: at least 8 characters, including a letter and a number.
        </p>
      </div>

      <div className="auth-form-area">
        <div className="auth-card">
          {status === 'checking' && <Loader />}

          {status === 'invalid' && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <h2 style={{ marginBottom: 12 }}>Link Not Valid</h2>
              <div className="error-msg">{error}</div>
              <Link to="/forgot-password" className="btn btn-primary" style={{ marginTop: 8, display: 'inline-flex' }}>
                Request a New Link
              </Link>
            </div>
          )}

          {status === 'done' && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <h2 style={{ marginBottom: 12 }}>Password Updated</h2>
              <p className="subtitle">Your password has been changed. You can now sign in with your new password.</p>
              <Link to="/login" className="btn btn-primary" style={{ marginTop: 8, display: 'inline-flex' }}>
                Sign In
              </Link>
            </div>
          )}

          {status === 'valid' && (
            <>
              <h2>Reset Password</h2>
              <p className="subtitle">Enter and confirm your new password</p>

              {error && <div className="error-msg">{error}</div>}

              <form onSubmit={handleSubmit}>
                <div className="form-group">
                  <label>New Password</label>
                  <PasswordInput value={form.password} onChange={handleChange} minLength={8} placeholder="New password" autoComplete="new-password" />
                  <PasswordStrength value={form.password} />
                </div>
                <div className="form-group">
                  <label>Confirm New Password</label>
                  <PasswordInput name="confirm" value={form.confirm} onChange={handleChange} minLength={8} placeholder="Re-enter new password" autoComplete="new-password" />
                </div>
                <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                  {loading ? 'Saving...' : 'Update Password'}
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
