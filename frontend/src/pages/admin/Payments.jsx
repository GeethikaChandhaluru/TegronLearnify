import { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import Loader from '../../components/Loader';
import { getAdminPayments } from '../../services/api';

const SearchIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
  </svg>
);

export default function Payments() {
  const [data, setData]           = useState([]);
  const [totalRevenue, setTotal]  = useState(0);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');

  useEffect(() => {
    getAdminPayments()
      .then(({ data: res }) => { setData(res.data); setTotal(res.totalRevenue); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const filtered = data.filter(b => b.title.toLowerCase().includes(search.toLowerCase()));

  return (
    <AdminLayout>
      <div className="admin-page-title">Payment Analytics</div>
      <div className="admin-page-subtitle">Revenue breakdown per book</div>

      {/* Stats */}
      <div className="stats-row" style={{ marginBottom: 24 }}>
        <div className="stat-card">
          <div className="stat-card-label">Total Revenue</div>
          <div className="stat-card-value red">{`₹${totalRevenue.toFixed(2)}`}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-label">Books Selling</div>
          <div className="stat-card-value teal">{data.length}</div>
        </div>
      </div>

      {/* Search */}
      <div className="search-wrap" style={{ maxWidth: 360, marginBottom: 20 }}>
        <span className="s-icon"><SearchIcon /></span>
        <input placeholder="Search book title..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {loading ? <Loader /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Book Title</th>
                <th>Price / Unit</th>
                <th>Units Sold</th>
                <th>Amount Collected</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '56px', color: 'var(--text-secondary)' }}>
                    {data.length === 0 ? 'No purchases yet' : 'No books match your search'}
                  </td>
                </tr>
              ) : filtered.map((book, i) => (
                <tr key={book._id}>
                  <td style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{i + 1}</td>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{book.title}</td>
                  <td style={{ color: 'var(--text-secondary)' }}>{`₹${book.price?.toFixed(2) ?? '—'}`}</td>
                  <td>
                    <span className="badge badge-teal">{book.unitsSold}</span>
                  </td>
                  <td style={{ fontWeight: 800, color: 'var(--price-red)' }}>
                    {`₹${book.amountCollected.toFixed(2)}`}
                  </td>
                </tr>
              ))}
            </tbody>
            {filtered.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan="3" style={{ padding: '12px 14px' }} />
                  <td style={{ padding: '12px 14px', fontWeight: 700, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)', borderTop: '2px solid var(--border)' }}>Total</td>
                  <td style={{ padding: '12px 14px', fontWeight: 800, fontSize: '15px', color: 'var(--navy)', borderTop: '2px solid var(--border)' }}>
                    {`₹${filtered.reduce((s, b) => s + b.amountCollected, 0).toFixed(2)}`}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </AdminLayout>
  );
}
