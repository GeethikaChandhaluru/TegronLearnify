import { useState, useEffect, useMemo } from 'react';
import Navbar    from '../../components/Navbar';
import BookCard  from '../../components/BookCard';
import FilterBar from '../../components/FilterBar';
import Loader    from '../../components/Loader';
import { getAllBooks, getPurchasedBooks } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const EmptyIcon = () => (
  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);

const PAGE_SIZE = 24;

const SORT_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'az',   label: 'A to Z' },
  { value: 'za',   label: 'Z to A' },
  { value: 'low',  label: 'Price: Low to High' },
  { value: 'high', label: 'Price: High to Low' },
];

export default function Home() {
  const { user } = useAuth();
  const [books, setBooks]           = useState([]);
  const [purchasedIds, setPurchasedIds] = useState(new Set());
  const [loading, setLoading]       = useState(true);
  const [search, setSearch]         = useState('');
  const [category, setCategory]     = useState('');
  const [sort, setSort]             = useState('');
  const [error, setError]           = useState('');
  const [visible, setVisible]       = useState(PAGE_SIZE);
  const [reloadKey, setReloadKey]   = useState(0);
  const [filterKey, setFilterKey]   = useState(0); // remounts FilterBar to clear its inputs

  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true); setError('');
      try {
        const [booksRes, purchasedRes] = await Promise.all([
          getAllBooks(),
          user ? getPurchasedBooks() : Promise.resolve({ data: { data: [] } }),
        ]);
        setBooks(booksRes.data.data);
        const ids = new Set(purchasedRes.data.data.map(p => p.book?._id || p.book));
        setPurchasedIds(ids);
      } catch (err) {
        setError(err.response?.data?.message || 'Could not load books. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    fetchAll();
  }, [user, reloadKey]);

  // Start from the first page whenever the filters change
  useEffect(() => { setVisible(PAGE_SIZE); }, [search, category, sort]);

  const categories = useMemo(() => {
    const cats = [...new Set(books.map(b => b.category).filter(Boolean))];
    return cats.sort();
  }, [books]);

  const filtered = useMemo(() => {
    let list = [...books];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(b =>
        b.title.toLowerCase().includes(q) ||
        (b.author || '').toLowerCase().includes(q) ||
        (b.category || '').toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
      );
    }
    if (category) {
      list = list.filter(b => b.category === category);
    }
    switch (sort) {
      case 'az':   list.sort((a, b) => a.title.localeCompare(b.title)); break;
      case 'za':   list.sort((a, b) => b.title.localeCompare(a.title)); break;
      case 'low':  list.sort((a, b) => a.price - b.price); break;
      case 'high': list.sort((a, b) => b.price - a.price); break;
      default: break;
    }
    return list;
  }, [books, search, category, sort]);

  return (
    <>
      <Navbar />
      <div className="page-body">
        <div className="page-header">
          <h1>Browse Books</h1>
          <p>Discover our curated collection of digital books — instantly yours.</p>
        </div>

        <FilterBar
          key={filterKey}
          onSearch={setSearch}
          onCategory={setCategory}
          categories={categories}
        />

        {/* Sort row + count */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <p className="results-count">
            Showing <strong>{filtered.length}</strong> book{filtered.length !== 1 ? 's' : ''}
          </p>
          <select
            className="filter-select"
            value={sort}
            onChange={e => setSort(e.target.value)}
            style={{ minWidth: 160 }}
          >
            {SORT_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <Loader />
        ) : error ? (
          <div className="empty-state">
            <EmptyIcon />
            <h3>Couldn't load books</h3>
            <p>{error}</p>
            <button className="btn btn-primary" onClick={() => setReloadKey(k => k + 1)}>Retry</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <EmptyIcon />
            <h3>No books found</h3>
            <p>{search ? `No results for "${search}"` : 'No books available yet. Check back soon!'}</p>
            {search && (
              <button className="btn btn-secondary" onClick={() => { setSearch(''); setCategory(''); setFilterKey(k => k + 1); }}>Clear search</button>
            )}
          </div>
        ) : (
          <>
          <div className="books-grid">
            {filtered.slice(0, visible).map((book, i) => (
              <BookCard
                key={book._id}
                book={book}
                delay={Math.min(i, 12) * 50}
                isPurchased={purchasedIds.has(book._id)}
              />
            ))}
          </div>
          {filtered.length > visible && (
            <div style={{ textAlign: 'center', marginTop: 24 }}>
              <button className="btn btn-secondary" onClick={() => setVisible(v => v + PAGE_SIZE)}>
                Show more books
              </button>
            </div>
          )}
          </>
        )}
      </div>
    </>
  );
}
