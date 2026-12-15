import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { supabase, authErrorFromUrl, authErrorMessage, AUTH_NOT_CONFIGURED } from '../../services/supabase';
import { loginPath, postLoginPath, safeRedirect } from '../../utils/authRedirect';
import Loader from '../../components/Loader';
import toast from 'react-hot-toast';

// Supabase sends people here after Google sign-in and after they click the
// email-confirmation link. The Supabase client reads the session from the URL.
export default function AuthCallback() {
  const navigate = useNavigate();
  const { completeSignIn } = useAuth();
  const started = useRef(false);
  const [problem, setProblem] = useState('');
  const location = useLocation();
  const [params] = useSearchParams();
  const redirect = safeRedirect(params.get('redirect'));

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const urlError = authErrorFromUrl(location);
    if (urlError) { setProblem(urlError); return; }
    if (!supabase) { setProblem(AUTH_NOT_CONFIGURED); return; }

    supabase.auth.getSession()
      .then(async ({ data, error }) => {
        if (error) throw error;
        if (!data.session) {
          setProblem('Your email is confirmed. Please sign in to continue.');
          return;
        }
        const user = await completeSignIn(data.session);
        window.history.replaceState(null, '', window.location.pathname);
        toast.success(`Welcome, ${user.username}!`);
        navigate(postLoginPath(redirect, user), { replace: true });
      })
      .catch((err) => setProblem(authErrorMessage(err, 'Sign-in failed. Please try again.')));
  }, [completeSignIn, navigate, redirect, location]);

  if (!problem) return <Loader />;

  return (
    <div className="auth-layout">
      <div className="auth-brand">
        <div className="auth-brand-logo">Tegron <span>Learnify</span></div>
      </div>
      <div className="auth-form-area">
        <div className="auth-card" style={{ textAlign: 'center' }}>
          <h2 style={{ marginBottom: 12 }}>Sign In</h2>
          <div className={/confirmed/.test(problem) ? 'success-msg' : 'error-msg'}>{problem}</div>
          <Link to={loginPath(redirect)} className="btn btn-primary" style={{ marginTop: 8, display: 'inline-flex' }}>
            Go to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
