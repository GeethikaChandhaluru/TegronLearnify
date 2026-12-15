import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from '../../components/Navbar';
import Loader from '../../components/Loader';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { loginPath } from '../../utils/authRedirect';
import { getBook, getPurchasedBooks } from '../../services/api';
import { startCheckout } from '../../utils/checkout';
import toast from 'react-hot-toast';
import { getImageUrl } from '../../utils/urlHelper';

const BookPlaceholderIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);

const CheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12"/>
  </svg>
);

const BackIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="15 18 9 12 15 6"/>
  </svg>
);

export default function BookDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart, isInCart } = useCart();
  const { user, loading: authLoading } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const autoBuyDone = useRef(false);

  const [book, setBook]           = useState(null);
  const [loading, setLoading]     = useState(true);
  const [buying, setBuying]       = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [isPurchased, setIsPurchased] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    const fetchData = async () => {
      try {
        const [bookRes, purchasedRes] = await Promise.all([
          getBook(id),
          user ? getPurchasedBooks() : Promise.resolve({ data: { data: [] } }),
        ]);
        const bookData = bookRes.data.data;
        setBook(bookData);
        const purchased = purchasedRes.data.data;
        const alreadyOwned = purchased.some(p => {
          const pId = p.book?._id || p.book;
          return pId === bookData._id || pId?.toString() === bookData._id?.toString();
        });
        setIsPurchased(alreadyOwned);
      } catch (err) {
        toast.error('Book not found');
        navigate('/');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id, navigate, user, authLoading]);

  useEffect(() => {
    if (!showSuccess) return;
    toast.success('Order Confirmed!');
    const timer = setTimeout(() => navigate('/my-books'), 2500);
    return () => clearTimeout(timer);
  }, [showSuccess, navigate]);

  const handleBuyNow = async () => {
    if (isPurchased) { navigate('/my-books'); return; }
    // Guests sign in first and come straight back here to finish the purchase
    if (!user) { navigate(loginPath(`/books/${id}?buy=1`)); return; }
    setBuying(true);
    const result = await startCheckout({ source: 'buy-now', bookId: book._id }, { user, description: book.title });
    setBuying(false);
    if (result === 'success') { setIsPurchased(true); setShowSuccess(true); }
  };

  const inCart = book ? isInCart(book._id) : false;
  const handleAddToCart = () => {
    if (inCart) { navigate('/cart'); return; }
    addToCart(book._id);
  };

  // Returning from sign-in after clicking Buy Now: continue the purchase once
  useEffect(() => {
    if (loading || !book || !user || autoBuyDone.current) return;
    if (searchParams.get('buy') !== '1') return;
    autoBuyDone.current = true;
    setSearchParams({}, { replace: true });
    if (!isPurchased) handleBuyNow();
  }, [loading, book, user, isPurchased, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <><Navbar /><Loader /></>;
  if (!book) return null;

  return (
    <>
      <Navbar />

      {/* Success Modal */}
      {showSuccess && (
        <div className="modal-overlay">
          <div className="modal-box">
            <div className="modal-box-icon" style={{ color: 'var(--success)' }}>
              <CheckIcon style={{ width: 48, height: 48 }} />
            </div>
            <h3>Order Confirmed!</h3>
            <p><strong>{book.title}</strong> has been added to your library. Redirecting to My Books...</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => navigate('/')}>Browse More</button>
              <button className="btn btn-success" onClick={() => navigate('/my-books')}>My Books</button>
            </div>
          </div>
        </div>
      )}

      <div className="page-body">
        {/* Breadcrumb */}
        <nav className="breadcrumb">
          <span className="link" onClick={() => navigate('/')}>Home</span>
          <span className="breadcrumb-sep">›</span>
          <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{book.title}</span>
        </nav>

        <div className="book-detail-grid anim-up">
          {/* Left – Cover */}
          <div>
            <div className="book-detail-cover">
              {book.thumbnail ? (
                <img src={getImageUrl(book.thumbnail, 900)} alt={book.title} />
              ) : (
                <div className="book-detail-cover-placeholder">
                  <BookPlaceholderIcon />
                  <span style={{ fontSize: '11px', marginTop: 8, letterSpacing: '0.08em' }}>No Cover</span>
                </div>
              )}
            </div>

            <div className="what-included" style={{ marginTop: 14 }}>
              <p className="wi-title">What's included</p>
              <ul>
                {(book.pdfFile || book.hasPdfFile) && <li>Full PDF — read in-app</li>}
                {(book.bookUrl || book.hasBookUrl) && <li>External link access</li>}
                <li>Read on any device, anytime</li>
                <li>Lifetime access after purchase</li>
              </ul>
            </div>
          </div>

          {/* Right – Info */}
          <div className="book-detail-info">
            {book.category && book.category !== 'General' && (
              <span className="book-detail-cat">{book.category}</span>
            )}

            <h1 className="book-detail-title">{book.title}</h1>

            {book.author && book.author !== '-' && (
              <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: 16 }}>
                by <strong style={{ color: 'var(--text-primary)' }}>{book.author}</strong>
              </p>
            )}

            <div className="book-detail-price">
              {book.price === 0
                ? <span className="free">FREE</span>
                : `₹${book.price.toFixed(2)}`}
            </div>

            <div className="book-detail-section">
              <div className="book-detail-section-title">About this book</div>
              <p className="book-detail-desc">{book.description}</p>
            </div>

            {/* Purchase state */}
            {isPurchased ? (
              <div className="purchased-state-box">
                <div className="owned-label">
                  <CheckIcon /> You own this book
                </div>
                <div className="owned-actions">
                  <button className="btn btn-success" onClick={() => navigate('/my-books')}>
                    Read Book
                  </button>
                  <button className="btn btn-secondary" onClick={() => navigate('/')}>
                    Browse More
                  </button>
                </div>
              </div>
            ) : (
              <div className="book-detail-actions">
                <button className="btn btn-secondary" onClick={handleAddToCart}>
                  {inCart ? 'Go to Cart' : 'Add to Cart'}
                </button>
                <button className="btn btn-primary" onClick={handleBuyNow} disabled={buying}>
                  {buying ? 'Processing...' : 'Buy Now'}
                </button>
              </div>
            )}

            {!isPurchased && (
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: 12 }}>
                Instant digital access. No shipping required.
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
