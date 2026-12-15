import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getMe, supabaseExchange, invalidateCache, SESSION_EXPIRED_EVENT } from '../services/api';
import { supabase, getSupabase, authErrorMessage } from '../services/supabase';
import toast from 'react-hot-toast';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore session on mount (an expired token is renewed from the
  // Supabase session by the API layer when possible)
  useEffect(() => {
    const token = localStorage.getItem('tn_token');
    if (!token) { setLoading(false); return; }
    getMe()
      .then(({ data }) => setUser(data.data))
      .catch(() => localStorage.removeItem('tn_token'))
      .finally(() => setLoading(false));
  }, []);

  // Signed-in session could not be renewed: sign out cleanly
  useEffect(() => {
    const onExpired = () => {
      setUser((current) => {
        if (current) toast.error('Your session has expired. Please sign in again.');
        return null;
      });
      invalidateCache('/');
      supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const setSession = useCallback((userData) => {
    invalidateCache('/');
    localStorage.setItem('tn_token', userData.token);
    setUser(userData);
    return userData;
  }, []);

  // Turns a Supabase session into a Tegron Learnify session (customer account,
  // purchases and role live in our database). Signs out of Supabase again if
  // that fails, so the two never disagree.
  const completeSignIn = useCallback(async (supabaseSession) => {
    try {
      const { data } = await supabaseExchange(supabaseSession.access_token);
      return setSession(data.data);
    } catch (err) {
      await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
      throw err;
    }
  }, [setSession]);

  // Email + password sign-in through Supabase
  const login = async (email, password) => {
    const { data, error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    const userData = await completeSignIn(data.session);
    toast.success(`Welcome back, ${userData.username}! 👋`);
    return userData;
  };

  const logout = () => {
    localStorage.removeItem('tn_token');
    invalidateCache('/');
    setUser(null);
    supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
    toast('Logged out. See you soon!', { icon: '👋' });
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, setSession, completeSignIn, authErrorMessage }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
