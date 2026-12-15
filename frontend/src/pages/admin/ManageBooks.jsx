import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminLayout from './AdminLayout';
import Loader from '../../components/Loader';
import ConfirmModal from '../../components/ConfirmModal';
import { getAllBooks, deleteBook } from '../../services/api';
import toast from 'react-hot-toast';
import { getFileUrl } from '../../utils/urlHelper';

const EditIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
  </svg>
);
const TrashIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/>
    <path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
  </svg>
);
const BookIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);
const PlusIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
  </svg>
);
const SearchIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
  </svg>
);

export default function ManageBooks() {
  const navigate = useNavigate();
  const [books, setBooks]       = useState([]);
  const [loading, setLoading]   = useState(true);
  const [deleting, setDel]      = useState(null);
  const [search, setSearch]     = useState('');
  const [toDelete, setToDelete] = useState(null);

  const load = () => {
    setLoading(true);
    getAllBooks()
      .then(({ data }) => setBooks(data.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleDelete = async () => {
    if (!toDelete) return;
    setDel(toDelete.id); setToDelete(null);
    try {
      await deleteBook(toDelete.id);
      toast.success('Book deleted');
      setBooks(prev => prev.filter(b => b._id !== toDelete.id));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete failed');
    } finally { setDel(null); }
  };

  const filtered = books.filter(b => b.title.toLowerCase().includes(search.toLowerCase()));

  return (
    <AdminLayout>
      <div className="admin-page-title">Manage Books</div>
      <div className="admin-page-subtitle">{books.length} books in the store</div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="search-wrap" style={{ flex: 1, minWidth: 200 }}>
          <span className="s-icon"><SearchIcon /></span>
          <input
            placeholder="Search books by title..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <button className="btn btn-primary" onClick={() => navigate('/admin/add-book')}>
          <PlusIcon /> Add New Book
        </button>
      </div>

      {loading ? <Loader /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Cover</th>
                <th>Title</th>
                <th>Author</th>
                <th>Price</th>
                <th>Content</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '48px', color: 'var(--text-secondary)' }}>
                    No books found
                  </td>
                </tr>
              ) : filtered.map(book => (
                <tr key={book._id}>
                  <td>
                    {book.thumbnail ? (
                      <img src={getFileUrl(book.thumbnail)} alt={book.title}
                        style={{ width: 40, height: 52, objectFit: 'cover', borderRadius: 4 }} />
                    ) : (
                      <div style={{
                        width: 40, height: 52, background: 'var(--navy)', borderRadius: 4,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <BookIcon style={{ color: 'rgba(255,255,255,0.3)' }} />
                      </div>
                    )}
                  </td>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{book.title}</td>
                  <td style={{ color: 'var(--text-secondary)' }}>{book.author}</td>
                  <td style={{ fontWeight: 700, color: 'var(--price-red)' }}>
                    {book.price === 0 ? 'FREE' : `₹${book.price.toFixed(2)}`}
                  </td>
                  <td>
                    {book.pdfFile
                      ? <span className="badge badge-success">PDF</span>
                      : book.bookUrl
                        ? <span className="badge badge-teal">URL</span>
                        : <span className="badge badge-gray">None</span>}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-secondary btn-sm"
                        onClick={() => navigate(`/admin/edit-book/${book._id}`)}>
                        <EditIcon /> Edit
                      </button>
                      <button className="btn btn-danger btn-sm"
                        onClick={() => setToDelete({ id: book._id, title: book.title })}
                        disabled={deleting === book._id}>
                        {deleting === book._id ? '...' : <TrashIcon />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {toDelete && (
        <ConfirmModal
          title="Delete Book?"
          message={`Delete "${toDelete.title}"? This cannot be undone.`}
          confirmText="Delete"
          cancelText="Cancel"
          variant="danger"
          onConfirm={handleDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </AdminLayout>
  );
}
