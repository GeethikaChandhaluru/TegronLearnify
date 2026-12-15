import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Loader from './components/Loader';
import { loginPath, postLoginPath } from './utils/authRedirect';

// ── Lazy-loaded pages ──────────────────────────────────────
// Auth
const Login          = lazy(() => import('./pages/auth/Login'));
const Signup         = lazy(() => import('./pages/auth/Signup'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const ResetPassword  = lazy(() => import('./pages/auth/ResetPassword'));
const AuthCallback   = lazy(() => import('./pages/auth/AuthCallback'));

// User
const Home           = lazy(() => import('./pages/user/Home'));
const BookDetails    = lazy(() => import('./pages/user/BookDetails'));
const CartPage       = lazy(() => import('./pages/user/Cart'));
const PurchasedBooks = lazy(() => import('./pages/user/PurchasedBooks'));

// Admin
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const AddBook        = lazy(() => import('./pages/admin/AddBook'));
const ManageBooks    = lazy(() => import('./pages/admin/ManageBooks'));
const ViewUsers      = lazy(() => import('./pages/admin/ViewUsers'));
const ViewOrders     = lazy(() => import('./pages/admin/ViewOrders'));
const Payments       = lazy(() => import('./pages/admin/Payments'));

const NotFound       = lazy(() => import('./pages/NotFound'));

// ── Route guards ───────────────────────────────────────────
// Account-only pages: send guests to sign in, then bring them back here
const RequireAuth = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loader />;
  if (!user) return <Navigate to={loginPath(location.pathname + location.search)} replace />;
  return children;
};

const RequireAdmin = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <Loader />;
  if (!user || user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
};

const GuestOnly = ({ children }) => {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  if (loading) return <Loader />;
  if (user) return <Navigate to={postLoginPath(params.get('redirect'), user)} replace />;
  return children;
};

// ── App ────────────────────────────────────────────────────
export default function App() {
  return (
    // Suspense wraps everything — shows Loader while any chunk downloads
    <Suspense fallback={<Loader />}>
      <Routes>
        {/* Auth */}
        <Route path="/login"           element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/signup"          element={<GuestOnly><Signup /></GuestOnly>} />
        <Route path="/forgot-password" element={<GuestOnly><ForgotPassword /></GuestOnly>} />
        <Route path="/reset-password"  element={<ResetPassword />} />
        <Route path="/auth/callback"   element={<AuthCallback />} />

        {/* Public storefront — browse and build a cart without signing in */}
        <Route path="/"          element={<Home />} />
        <Route path="/books/:id" element={<BookDetails />} />

        {/* Account pages */}
        <Route path="/cart"      element={<CartPage />} />
        <Route path="/my-books"  element={<RequireAuth><PurchasedBooks /></RequireAuth>} />

        {/* Admin */}
        <Route path="/admin"              element={<RequireAdmin><AdminDashboard /></RequireAdmin>} />
        <Route path="/admin/add-book"     element={<RequireAdmin><AddBook /></RequireAdmin>} />
        <Route path="/admin/books"        element={<RequireAdmin><ManageBooks /></RequireAdmin>} />
        <Route path="/admin/edit-book/:id" element={<RequireAdmin><AddBook /></RequireAdmin>} />
        <Route path="/admin/users"        element={<RequireAdmin><ViewUsers /></RequireAdmin>} />
        <Route path="/admin/orders"       element={<RequireAdmin><ViewOrders /></RequireAdmin>} />
        <Route path="/admin/payments"     element={<RequireAdmin><Payments /></RequireAdmin>} />

        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
