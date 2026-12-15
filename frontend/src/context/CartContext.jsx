import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  getCart as fetchCart,
  addToCart as apiAddToCart,
  removeFromCart as apiRemove,
  mergeCart as apiMerge,
  getAllBooks,
} from '../services/api';
import { useAuth } from './AuthContext';
import toast from 'react-hot-toast';

const CartContext = createContext(null);
const GUEST_KEY = 'tl_guest_cart';

// Guest cart = list of book ids in localStorage (digital books: one copy each)
const readGuestIds = () => {
  try {
    const ids = JSON.parse(localStorage.getItem(GUEST_KEY) || '[]');
    return Array.isArray(ids) ? [...new Set(ids.filter(id => typeof id === 'string'))] : [];
  } catch { return []; }
};
const writeGuestIds = (ids) => localStorage.setItem(GUEST_KEY, JSON.stringify(ids));

// Builds the same { items: [{ _id, book }] } shape the server cart uses
const buildGuestCart = async (ids) => {
  if (!ids.length) return { items: [] };
  const { data } = await getAllBooks();
  const byId = new Map(data.data.map(b => [b._id, b]));
  const items = ids.filter(id => byId.has(id)).map(id => ({ _id: id, book: byId.get(id) }));
  if (items.length !== ids.length) writeGuestIds(items.map(i => i._id)); // drop removed books
  return { items };
};

export const CartProvider = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const [cart, setCart] = useState(null);
  const mergedFor = useRef(null);

  const loadCart = useCallback(async () => {
    if (authLoading) return;
    try {
      if (!user) {
        setCart(await buildGuestCart(readGuestIds()));
        return;
      }
      // First load after sign-in: move the guest cart into the account
      const guestIds = readGuestIds();
      if (guestIds.length && mergedFor.current !== user._id) {
        mergedFor.current = user._id;
        const { data } = await apiMerge(guestIds);
        localStorage.removeItem(GUEST_KEY);
        setCart(data.data);
        return;
      }
      const { data } = await fetchCart();
      setCart(data.data);
    } catch {
      setCart({ items: [] });
    }
  }, [user, authLoading]);

  useEffect(() => { loadCart(); }, [loadCart]);

  const addToCart = async (bookId) => {
    if (!user) {
      const ids = readGuestIds();
      if (ids.includes(bookId)) { toast('Already in your cart'); return true; }
      writeGuestIds([...ids, bookId]);
      setCart(await buildGuestCart([...ids, bookId]));
      toast.success('Added to cart!');
      return true;
    }
    try {
      const { data } = await apiAddToCart(bookId);
      setCart(data.data);
      toast.success('Added to cart!');
      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add to cart');
      return false;
    }
  };

  const removeFromCart = async (bookId) => {
    if (!user) {
      const ids = readGuestIds().filter(id => id !== bookId);
      writeGuestIds(ids);
      setCart(c => ({ items: (c?.items || []).filter(i => (i.book?._id || i._id) !== bookId) }));
      toast.success('Removed from cart');
      return;
    }
    try {
      const { data } = await apiRemove(bookId);
      setCart(data.data);
      toast.success('Removed from cart');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove');
    }
  };

  const clearCartLocal = () => setCart({ items: [] });

  const value = useMemo(() => ({
    cart,
    cartCount: cart?.items?.length || 0,
    isInCart: (bookId) => Boolean(cart?.items?.some(i => (i.book?._id || i.book) === bookId)),
    loadCart, addToCart, removeFromCart, clearCartLocal,
  }), [cart, loadCart]); // eslint-disable-line react-hooks/exhaustive-deps

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
};
