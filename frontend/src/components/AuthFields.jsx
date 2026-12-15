import { useState } from 'react';
import toast from 'react-hot-toast';
import { getSupabase, authCallbackUrl, authErrorMessage } from '../services/supabase';
import { passwordProblem, passwordScore } from '../utils/password';

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
  </svg>
);

// "Continue with Google" — Supabase sends the visitor to Google and back to /auth/callback
export function GoogleButton({ redirect }) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const { error } = await getSupabase().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: authCallbackUrl(redirect), queryParams: { prompt: 'select_account' } },
      });
      if (error) throw error;
    } catch (err) {
      toast.error(authErrorMessage(err, 'Google sign-in is not available right now.'));
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" onClick={start} disabled={busy} className="btn btn-outline btn-full btn-google">
        <GoogleIcon /> {busy ? 'Opening Google...' : 'Continue with Google'}
      </button>
      <div className="divider">or</div>
    </>
  );
}

// Password input with a show/hide toggle
export function PasswordInput({ value, onChange, name = 'password', placeholder = '••••••••', minLength, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="password-field">
      <input
        type={show ? 'text' : 'password'}
        name={name}
        value={value}
        onChange={onChange}
        required
        minLength={minLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setShow(s => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
      >
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

const STRENGTH = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];

// Small strength bar + rule hint shown under new-password fields
export function PasswordStrength({ value }) {
  if (!value) {
    return <p className="password-hint">At least 8 characters, including a letter and a number.</p>;
  }
  const score = passwordProblem(value) ? 0 : Math.max(passwordScore(value), 1);
  return (
    <div className="password-strength" aria-live="polite">
      <div className="password-strength-bar">
        {[1, 2, 3, 4].map(n => <span key={n} className={n <= score ? `on s${score}` : ''} />)}
      </div>
      <span className="password-strength-label">{passwordProblem(value) || STRENGTH[score]}</span>
    </div>
  );
}
