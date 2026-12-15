import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from '../../components/Navbar';
import Loader from '../../components/Loader';
import ConfirmModal from '../../components/ConfirmModal';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { startCheckout } from '../../utils/checkout';
import { loginPath } from '../../utils/authRedirect';
import toast from 'react-hot-toast';
import { getImageUrl } from '../../utils/urlHelper';

const TrashIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/>
    <path d="M10 11v6"/><path d="M14 11v6"/>
    <path d="M9 6V4h6v2"/>
  </svg>
);

const BookIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);

const CartEmptyIcon = () => (
  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
  </svg>
);

export default function CartPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { cart, removeFromCart, loadCart } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();
  const [checkingOut, setCheckingOut] = useState(false);
  const [toRemove, setToRemove] = useState(null);
  const [showCheckout, setShowCheckout] = useState(false);
  const resumed = useRef(false);

  const items = cart?.items || [];
  const totalAmt = items.reduce((s, i) => s + (i.book?.price || 0), 0);

  // Back from sign-in with ?checkout=1: continue to the order confirmation
  useEffect(() => {
    if (!user || !cart || resumed.current || searchParams.get('checkout') !== '1') return;
    resumed.current = true;
    setSearchParams({}, { replace: true });
    if (items.length) setShowCheckout(true);
  }, [user, cart, items.length, searchParams, setSearchParams]);

  const proceed = () => {
    if (!user) { navigate(loginPath('/cart?checkout=1')); return; }
    setShowCheckout(true);
  };

  const handleCheckout = async () => {
    setShowCheckout(false);
    if (items.length === 0) { toast.error('Your cart is empty'); return; }
    setCheckingOut(true);
    const result = await startCheckout({ source: 'cart' }, { user, description: 'Book purchase' });
    setCheckingOut(false);
    if (result === 'success') {
      await loadCart();
      toast.success('Order confirmed!');
      navigate('/my-books');
    }
  };

  const doRemove = () => {
    if (toRemove) { removeFromCart(toRemove.bookId); setToRemove(null); }
  };

  if (!cart) return <><Navbar /><Loader /></>;

  return (
    <>
      <Navbar />
      <div className="page-body">
        <div className="page-header">
          <h1>Your Cart</h1>
          <p>{items.length} item{items.length !== 1 ? 's' : ''} in your cart</p>
        </div>

        {items.length === 0 ? (
          <div className="empty-state card card-pad">
            <CartEmptyIcon />
            <h3>Your cart is empty</h3>
            <p>Browse our collection and add books you love</p>
            <button className="btn btn-primary" onClick={() => navigate('/')}>Browse Books</button>
          </div>
        ) : (
          <div className="cart-layout">
            {/* Items */}
            <div>
              <p className="cart-section-title">Cart Items ({items.length})</p>
              <div className="cart-items-list">
                {items.map((item) => (
                  <div key={item._id} className="cart-item">
                    {item.book?.thumbnail ? (
                      <img src={getImageUrl(item.book.thumbnail, 160)} alt={item.book.title} className="cart-item-img" />
                    ) : (
                      <div className="cart-item-img-placeholder">
                        <BookIcon />
                      </div>
                    )}
                    <div className="cart-item-info">
                      <div className="cart-item-title">{item.book?.title}</div>
                      {item.book?.category && (
                        <div className="cart-item-cat">{item.book.category}</div>
                      )}
                    </div>
                    <div className="cart-item-price">
                      {item.book?.price === 0 ? 'FREE' : `₹${item.book?.price?.toFixed(2)}`}
                    </div>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--danger)' }}
                      onClick={() => setToRemove({ bookId: item.book._id, title: item.book.title })}
                      aria-label={`Remove ${item.book?.title} from cart`}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Summary */}
            <div className="order-summary-card">
              <h3>Order Summary</h3>
              {items.map((item) => (
                <div key={item._id} className="summary-row">
                  <span>{item.book?.title?.length > 24 ? item.book.title.slice(0, 24) + '...' : item.book?.title}</span>
                  <span style={{ fontWeight: 600 }}>
                    {item.book?.price === 0 ? 'FREE' : `₹${item.book?.price?.toFixed(2)}`}
                  </span>
                </div>
              ))}
              <div className="summary-row total">
                <span>Total</span>
                <span className="tot-price">{`₹${totalAmt.toFixed(2)}`}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '16px' }}>
                <button
                  className="btn btn-primary btn-full"
                  onClick={proceed}
                  disabled={checkingOut}
                >
                  {checkingOut ? 'Processing...' : user ? 'Proceed to Checkout' : 'Sign in to Checkout'}
                </button>
                {!user && (
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}>
                    Your cart is saved and will be kept after you sign in.
                  </p>
                )}
                <button className="btn btn-secondary btn-full" onClick={() => navigate('/')}>
                  Continue Shopping
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {toRemove && (
        <ConfirmModal
          title="Remove Item?"
          message={`Remove "${toRemove.title}" from your cart?`}
          confirmText="Remove"
          cancelText="Keep"
          variant="danger"
          onConfirm={doRemove}
          onCancel={() => setToRemove(null)}
        />
      )}

      {showCheckout && (
        <ConfirmModal
          title="Confirm Order"
          message={`Place order for ${items.length} book${items.length > 1 ? 's' : ''} totalling ₹${totalAmt.toFixed(2)}?`}
          confirmText="Place Order"
          cancelText="Review Cart"
          variant="success"
          onConfirm={handleCheckout}
          onCancel={() => setShowCheckout(false)}
        />
      )}
    </>
  );
}
