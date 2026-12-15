import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../../components/Navbar';
import Loader from '../../components/Loader';
import { getPurchasedBooks, getBookAccess, apiUrl } from '../../services/api';
import toast from 'react-hot-toast';
import { getImageUrl, hasAuthor } from '../../utils/urlHelper';

const BookIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);

const PlayIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/>
    <polygon points="10 8 16 12 10 16 10 8" fill="currentColor" stroke="none"/>
  </svg>
);

const CloseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

const EmptyLibIcon = () => (
  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);

export default function PurchasedBooks() {
  const navigate = useNavigate();
  const [data, setData]       = useState({ books: [], count: 0, totalSpent: 0 });
  const [loading, setLoading] = useState(true);
  const [active, setActive]   = useState(null);   // { title, readUrl, downloadUrl }
  const [error, setError]     = useState('');
  const [opening, setOpening] = useState(null);

  const load = () => {
    setLoading(true); setError('');
    getPurchasedBooks()
      .then(({ data: res }) => setData({ books: res.data, count: res.count, totalSpent: res.totalSpent }))
      .catch(err => setError(err.response?.data?.message || 'Could not load your library. Please try again.'))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  // The server checks ownership and returns a short-lived read link (PDF) or the external link
  const openBook = async (pb) => {
    if (!pb.book) return;
    // Open the tab synchronously so pop-up blockers allow it; filled in once the link arrives
    const linkTab = pb.book.hasBookUrl && !pb.book.hasPdfFile ? window.open('', '_blank') : null;
    setOpening(pb.book._id);
    try {
      const { data: res } = await getBookAccess(pb.book._id);
      const access = res.data;
      if (access.type === 'pdf') {
        linkTab?.close();
        setActive({ title: access.title, readUrl: apiUrl(access.readPath), downloadUrl: apiUrl(access.downloadPath) });
      } else if (linkTab) {
        linkTab.opener = null;
        linkTab.location.href = access.url;
      } else {
        window.open(access.url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      linkTab?.close();
      toast.error(err.response?.data?.message || 'Could not open this book');
    } finally {
      setOpening(null);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  return (
    <>
      <Navbar />
      <div className="page-body">
        <div className="page-header">
          <h1>My Books</h1>
          <p>Your purchased books, ready to read anytime</p>
        </div>

        {/* Stats */}
        <div className="lib-stats-row">
          <div className="lib-stat-card">
            <div className="lib-stat-label">Books Purchased</div>
            <div className="lib-stat-value teal">{data.count}</div>
          </div>
          <div className="lib-stat-card">
            <div className="lib-stat-label">Total Spent</div>
            <div className="lib-stat-value red">{`₹${data.totalSpent.toFixed(2)}`}</div>
          </div>
        </div>

        {loading ? (
          <Loader />
        ) : error ? (
          <div className="empty-state card card-pad">
            <h3>Something went wrong</h3>
            <p>{error}</p>
            <button className="btn btn-primary" onClick={load}>Try Again</button>
          </div>
        ) : data.books.length === 0 ? (
          <div className="empty-state card card-pad">
            <EmptyLibIcon />
            <h3>No books yet</h3>
            <p>You haven't purchased any books yet. Start exploring!</p>
            <button className="btn btn-primary" onClick={() => navigate('/')}>Browse Books</button>
          </div>
        ) : (
          <>
            {/* PDF Reader */}
            {active && (
              <div className="reader-overlay">
                <div className="reader-topbar">
                  <span className="reader-title">{active.title}</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <a className="btn btn-primary btn-sm" href={active.downloadUrl}>
                      Download
                    </a>
                    <button className="btn btn-secondary btn-sm" onClick={() => setActive(null)}>
                      <CloseIcon /> Close
                    </button>
                  </div>
                </div>
                <iframe src={active.readUrl} title="PDF Reader" className="reader-frame" />
              </div>
            )}

            <div className="purchased-list">
              {data.books.map((pb, i) => (
                <div
                  key={pb._id}
                  className="purchased-item anim-up"
                  onClick={() => openBook(pb)}
                  style={{ animationDelay: `${i * 50}ms`, ...(pb.book ? {} : { cursor: 'default', opacity: 0.7 }) }}
                >
                  {pb.book?.thumbnail ? (
                    <img
                      src={getImageUrl(pb.book.thumbnail, 160)}
                      alt={pb.book.title}
                      className="purchased-item-img"
                    />
                  ) : (
                    <div className="purchased-item-img-placeholder">
                      <BookIcon />
                    </div>
                  )}
                  <div className="purchased-item-info">
                    <div className="purchased-item-title">{pb.book?.title || 'Book no longer available'}</div>
                    {pb.book && (
                      <div className="purchased-item-meta">
                        {hasAuthor(pb.book.author) ? `by ${pb.book.author}` : ''}
                        {pb.book.category && `${hasAuthor(pb.book.author) ? ' · ' : ''}${pb.book.category}`}
                      </div>
                    )}
                    <div className="purchased-item-date">
                      Purchased {formatDate(pb.purchasedAt || pb.createdAt)}
                      {pb.pricePaid != null && ` · ₹${pb.pricePaid.toFixed(2)}`}
                    </div>
                  </div>
                  {pb.book && (
                    <button
                      className="btn btn-success btn-sm"
                      onClick={e => { e.stopPropagation(); openBook(pb); }}
                      disabled={opening === pb.book._id}
                    >
                      <PlayIcon /> {opening === pb.book._id ? 'Opening...' : pb.book.hasPdfFile ? 'Read' : 'Open'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
