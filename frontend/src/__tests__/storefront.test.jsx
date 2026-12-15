// Frontend integration tests: real pages, routing, contexts and components.
// Only the HTTP layer (services/api) is replaced so no server is needed.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import * as api from '../services/api';
import { supabase } from '../services/supabase';

const BOOKS = [
  { _id: 'b1', title: 'Data Base Management System (DBMS)', description: 'Database notes', author: 'Tegron', category: 'CS', price: 40, thumbnail: '' },
  { _id: 'b2', title: 'Universal Human Values', description: 'Values notes', author: 'Tegron', category: 'General', price: 19, thumbnail: '' },
  { _id: 'b3', title: 'Quantum Computing', description: 'IQTA notes', author: 'Tegron', category: 'General', price: 40, thumbnail: '' },
];

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getAllBooks: vi.fn(),
    getBook: vi.fn(),
    getMe: vi.fn(),
    getPurchasedBooks: vi.fn(),
    getCart: vi.fn(),
    mergeCart: vi.fn(),
    supabaseExchange: vi.fn(),
  };
});

// Stand-in for the Supabase Auth client (no network)
vi.mock('../services/supabase', async (importOriginal) => {
  const actual = await importOriginal();
  const auth = {
    signInWithPassword: vi.fn(), signUp: vi.fn(), signInWithOAuth: vi.fn(), resend: vi.fn(),
    resetPasswordForEmail: vi.fn(), getSession: vi.fn(), updateUser: vi.fn(),
    signOut: vi.fn(async () => ({ error: null })),
  };
  const supabase = { auth };
  return { ...actual, supabase, getSupabase: () => supabase };
});
const CUSTOMER = { _id: 'u1', username: 'Rohitha', email: 'r@test.local', role: 'user', token: 't' };

let currentLocation;
const LocationSpy = () => { currentLocation = useLocation(); return null; };

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <AuthProvider>
      <CartProvider>
        <App />
        <LocationSpy />
      </CartProvider>
    </AuthProvider>
  </MemoryRouter>
);

beforeEach(() => {
  localStorage.clear();
  api.getAllBooks.mockResolvedValue({ data: { data: BOOKS } });
  api.getBook.mockImplementation(async (id) => ({ data: { data: { ...BOOKS.find(b => b._id === id), hasBookUrl: true } } }));
  api.getPurchasedBooks.mockResolvedValue({ data: { data: [] } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Public storefront (signed out)', () => {
  test('homepage shows every book without asking to sign in', async () => {
    renderAt('/');
    for (const b of BOOKS) expect(await screen.findByText(b.title)).toBeTruthy();
    expect(screen.getByText(/Showing/).textContent).toMatch(/3\s*books/);
    expect(currentLocation.pathname).toBe('/');
    expect(api.getPurchasedBooks).not.toHaveBeenCalled();
  });

  test('search filters the catalogue', async () => {
    renderAt('/');
    await screen.findByText(BOOKS[0].title);
    fireEvent.change(screen.getByPlaceholderText(/search/i), { target: { value: 'quantum' } });
    await waitFor(() => expect(screen.queryByText(BOOKS[0].title)).toBeNull());
    expect(screen.getByText('Quantum Computing')).toBeTruthy();
  });

  test('a failed catalogue request shows an error with Retry, not "No books found"', async () => {
    api.getAllBooks.mockRejectedValueOnce({ response: { data: { message: 'Cannot reach the server.' } } });
    renderAt('/');
    expect(await screen.findByText('Cannot reach the server.')).toBeTruthy();
    fireEvent.click(screen.getByText('Retry'));
    expect(await screen.findByText(BOOKS[0].title)).toBeTruthy();
  });

  test('book details page is public', async () => {
    renderAt('/books/b2');
    expect(await screen.findByRole('heading', { name: 'Universal Human Values' })).toBeTruthy();
    expect(screen.getByText('External link access')).toBeTruthy();
    expect(currentLocation.pathname).toBe('/books/b2');
  });

  test('guest add to cart is saved and shown in the cart', async () => {
    renderAt('/');
    await screen.findByText(BOOKS[0].title);
    fireEvent.click(screen.getAllByText('Add to Cart')[0]);
    await waitFor(() => expect(JSON.parse(localStorage.getItem('tl_guest_cart'))).toEqual(['b1']));
    expect(await screen.findByText('In Cart')).toBeTruthy();

    fireEvent.click(screen.getAllByText('Cart')[0]);
    expect(await screen.findByText('Sign in to Checkout')).toBeTruthy();
    expect(screen.getAllByText('₹40.00').length).toBeGreaterThan(0);
  });

  test('checkout as a guest goes to login and comes back to the cart', async () => {
    localStorage.setItem('tl_guest_cart', JSON.stringify(['b2']));
    renderAt('/cart');
    fireEvent.click(await screen.findByText('Sign in to Checkout'));
    await waitFor(() => expect(currentLocation.pathname).toBe('/login'));
    expect(new URLSearchParams(currentLocation.search).get('redirect')).toBe('/cart?checkout=1');
    expect(JSON.parse(localStorage.getItem('tl_guest_cart'))).toEqual(['b2']);
  });

  test('Buy Now as a guest goes to login, keeping the book', async () => {
    renderAt('/');
    await screen.findByText(BOOKS[1].title);
    fireEvent.click(screen.getAllByText('Buy Now')[1]);
    await waitFor(() => expect(currentLocation.pathname).toBe('/login'));
    expect(new URLSearchParams(currentLocation.search).get('redirect')).toBe('/books/b2?buy=1');
  });

  test('My Books asks guests to sign in and returns there', async () => {
    renderAt('/my-books');
    await waitFor(() => expect(currentLocation.pathname).toBe('/login'));
    expect(new URLSearchParams(currentLocation.search).get('redirect')).toBe('/my-books');
  });

  test('admin pages are not reachable by guests', async () => {
    renderAt('/admin');
    await waitFor(() => expect(currentLocation.pathname).toBe('/'));
  });
});

describe('Signed-in customer', () => {
  test('guest cart is merged into the account after sign-in', async () => {
    localStorage.setItem('tl_guest_cart', JSON.stringify(['b1', 'b3']));
    localStorage.setItem('tn_token', 'token');
    api.getMe.mockResolvedValue({ data: { data: { _id: 'u1', username: 'Rohitha', email: 'r@test.local', role: 'user' } } });
    api.mergeCart.mockResolvedValue({ data: { data: { items: [{ _id: 'i1', book: BOOKS[0] }, { _id: 'i3', book: BOOKS[2] }] } } });
    renderAt('/cart');
    expect(await screen.findByText('Proceed to Checkout')).toBeTruthy();
    expect(api.mergeCart).toHaveBeenCalledWith(['b1', 'b3']);
    expect(localStorage.getItem('tl_guest_cart')).toBeNull();
    expect(screen.getByText('₹80.00')).toBeTruthy();
  });

  test('login returns the customer to the page they came from', async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({ data: { session: { access_token: 'sb-token' } }, error: null });
    api.supabaseExchange.mockResolvedValue({ data: { data: CUSTOMER } });
    renderAt('/login?redirect=%2Fbooks%2Fb2');
    fireEvent.change(await screen.findByPlaceholderText('you@example.com'), { target: { value: 'r@test.local' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'secret12' } });
    fireEvent.click(screen.getByText('Sign In'));
    await waitFor(() => expect(currentLocation.pathname).toBe('/books/b2'));
    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'r@test.local', password: 'secret12' });
    expect(api.supabaseExchange).toHaveBeenCalledWith('sb-token');
    expect(localStorage.getItem('tn_token')).toBe('t');
  });
});

describe('Auth forms', () => {
  test('login shows a cancelled Google sign-in and offers to resend the confirmation email', async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: 'email_not_confirmed', message: 'Email not confirmed' } });
    supabase.auth.resend.mockResolvedValue({ error: null });
    renderAt('/login?error=access_denied');
    expect(await screen.findByText('Sign-in was cancelled.')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'x@test.local' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'secret12' } });
    fireEvent.click(screen.getByText('Sign In'));
    fireEvent.click(await screen.findByText('Resend confirmation email'));
    expect(await screen.findByText(/sent a new confirmation link/)).toBeTruthy();
    expect(supabase.auth.resend.mock.calls[0][0]).toMatchObject({ type: 'signup', email: 'x@test.local' });
  });

  test('wrong password tells returning customers how to move to the new sign-in', async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: 'invalid_credentials', message: 'Invalid login credentials' } });
    renderAt('/login');
    fireEvent.change(await screen.findByPlaceholderText('you@example.com'), { target: { value: 'x@test.local' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'secret12' } });
    fireEvent.click(screen.getByText('Sign In'));
    expect(await screen.findByText('Incorrect email or password.')).toBeTruthy();
    expect(screen.getByText(/Your purchased books will still be there/)).toBeTruthy();
    expect(api.supabaseExchange).not.toHaveBeenCalled();
  });

  test('Continue with Google starts Supabase Google sign-in and returns to the same page', async () => {
    supabase.auth.signInWithOAuth.mockResolvedValue({ error: null });
    renderAt('/login?redirect=%2Fcart');
    fireEvent.click(await screen.findByText('Continue with Google'));
    await waitFor(() => expect(supabase.auth.signInWithOAuth).toHaveBeenCalled());
    const arg = supabase.auth.signInWithOAuth.mock.calls[0][0];
    expect(arg.provider).toBe('google');
    expect(arg.options.redirectTo).toBe(`${window.location.origin}/auth/callback?redirect=%2Fcart`);
  });

  test('Google/email-link callback signs the customer in and returns them', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: 'sb-google' } }, error: null });
    api.supabaseExchange.mockResolvedValue({ data: { data: CUSTOMER } });
    renderAt('/auth/callback?redirect=%2Fcart');
    await waitFor(() => expect(currentLocation.pathname).toBe('/cart'));
    expect(api.supabaseExchange).toHaveBeenCalledWith('sb-google');
  });

  test('signup validates password strength and confirmation before calling the API', async () => {
    renderAt('/signup');
    fireEvent.change(await screen.findByPlaceholderText('Your name'), { target: { value: 'Rohitha' } });
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'r@test.local' } });
    fireEvent.change(screen.getByPlaceholderText('Create a password'), { target: { value: 'password' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter password'), { target: { value: 'password' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Create Account' }).closest('form'));
    expect((await screen.findAllByText('Password must contain at least one letter and one number')).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByPlaceholderText('Create a password'), { target: { value: 'password1' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Create Account' }).closest('form'));
    expect(await screen.findByText('Passwords do not match')).toBeTruthy();
    expect(supabase.auth.signUp).not.toHaveBeenCalled();
  });

  test('signup success shows the verify-email screen', async () => {
    supabase.auth.signUp.mockResolvedValue({ data: { user: { id: 'sb1', identities: [{ id: 'i' }] }, session: null }, error: null });
    renderAt('/signup');
    fireEvent.change(await screen.findByPlaceholderText('Your name'), { target: { value: 'Rohitha' } });
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'r@test.local' } });
    fireEvent.change(screen.getByPlaceholderText('Create a password'), { target: { value: 'password1' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter password'), { target: { value: 'password1' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Create Account' }).closest('form'));
    expect(await screen.findByText('Verify Your Email')).toBeTruthy();
    expect(supabase.auth.signUp.mock.calls[0][0]).toMatchObject({
      email: 'r@test.local', password: 'password1', options: { data: { full_name: 'Rohitha' } },
    });
  });

  test('forgot password asks Supabase to email a reset link', async () => {
    supabase.auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    renderAt('/forgot-password');
    fireEvent.change(await screen.findByPlaceholderText('you@example.com'), { target: { value: 'r@test.local' } });
    fireEvent.click(screen.getByText('Send Reset Link'));
    expect(await screen.findByText('Check Your Email')).toBeTruthy();
    expect(screen.getByText(/check your inbox and spam folder/i)).toBeTruthy();
    expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith('r@test.local', { redirectTo: `${window.location.origin}/reset-password` });
  });

  test('reset password sets the new password and signs the customer in', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: 'sb-recovery' } }, error: null });
    supabase.auth.updateUser.mockResolvedValue({ data: {}, error: null });
    api.supabaseExchange.mockResolvedValue({ data: { data: CUSTOMER } });
    renderAt('/reset-password');
    fireEvent.change(await screen.findByPlaceholderText('New password'), { target: { value: 'newPass123' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), { target: { value: 'newPass123' } });
    fireEvent.click(screen.getByText('Update Password'));
    await waitFor(() => expect(currentLocation.pathname).toBe('/'));
    expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: 'newPass123' });
    expect(localStorage.getItem('tn_token')).toBe('t');
  });

  test('reset password page rejects an invalid link', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    renderAt('/reset-password');
    expect(await screen.findByText('Link Not Valid')).toBeTruthy();
    expect(screen.getByText('Request a New Link')).toBeTruthy();
  });

  test('show/hide password toggle works', async () => {
    renderAt('/login');
    const input = await screen.findByPlaceholderText('••••••••');
    expect(input.type).toBe('password');
    fireEvent.click(screen.getByLabelText('Show password'));
    expect(input.type).toBe('text');
  });
});
