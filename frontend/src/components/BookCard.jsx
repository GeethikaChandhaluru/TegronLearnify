import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { loginPath } from '../utils/authRedirect';
import { startCheckout } from '../utils/checkout';
import { getImageUrl, hasAuthor } from '../utils/urlHelper';

const BookPlaceholderIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);

export default function BookCard({ book, delay = 0, isPurchased = false }) {
  const navigate = useNavigate();
  const { addToCart, isInCart } = useCart();
  const { user } = useAuth();
  const [buying, setBuying] = useState(false);
  const inCart = isInCart(book._id);

  const handleBuyNow = async (e) => {
    e.stopPropagation();
    if (isPurchased) { navigate('/my-books'); return; }

    // Guests sign in first, then land on this book and the purchase continues
    if (!user) { navigate(loginPath(`/books/${book._id}?buy=1`)); return; }

    setBuying(true);
    const result = await startCheckout({ source: 'buy-now', bookId: book._id }, { user, description: book.title });
    setBuying(false);
    if (result === 'success') {
      toast.success('Order confirmed!');
      navigate('/my-books');
    }
  };

  const handleAddToCart = async (e) => {
    e.stopPropagation();
    if (isPurchased) { navigate('/my-books'); return; }
    if (inCart) { navigate('/cart'); return; }
    await addToCart(book._id);
  };

  return (
    <div
      className="book-card"
      style={{ animationDelay: `${delay}ms` }}
      onClick={() => navigate(`/books/${book._id}`)}
    >
      <div className="book-card-img-wrap">
        {book.thumbnail ? (
          <img
            src={getImageUrl(book.thumbnail, 600)}
            alt={book.title}
            className="book-card-img"
            loading="lazy"
            decoding="async"
            onError={e => { e.target.style.display = 'none'; }}
          />
        ) : (
          <div className="book-card-placeholder">
            <BookPlaceholderIcon />
            <span>No Cover</span>
          </div>
        )}
        {book.category && (
          <span className="book-card-cat-badge">{book.category}</span>
        )}
        {isPurchased && (
          <span className="book-card-purchased-badge">Owned</span>
        )}
      </div>

      <div className="book-card-body">
        <h3 className="book-card-title">{book.title}</h3>
        {hasAuthor(book.author) && <p className="book-card-author">by {book.author}</p>}
        <p className="book-card-desc">{book.description}</p>
        <div className="book-card-price">
          {book.price === 0
            ? <span className="free">FREE</span>
            : `₹${book.price.toFixed(2)}`}
        </div>

        {isPurchased ? (
          <button className="btn btn-success btn-full" onClick={handleBuyNow}>
            View Book
          </button>
        ) : (
          <div className="book-card-actions">
            <button className="btn btn-outline" onClick={handleAddToCart}>
              {inCart ? 'In Cart' : 'Add to Cart'}
            </button>
            <button className="btn btn-primary" onClick={handleBuyNow} disabled={buying}>
              {buying ? 'Processing...' : 'Buy Now'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
