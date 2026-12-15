import { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import Loader from '../../components/Loader';
import { getAdminOrders } from '../../services/api';

export default function ViewOrders() {
  const [orders, setOrders]   = useState([]);
  const [revenue, setRevenue] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAdminOrders()
      .then(({ data }) => { setOrders(data.data); setRevenue(data.totalRevenue); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <AdminLayout>
      <div className="admin-page-title">Orders</div>
      <div className="admin-page-subtitle">{orders.length} total orders</div>

      <div className="stats-row" style={{ marginBottom: 24 }}>
        <div className="stat-card">
          <div className="stat-card-label">Total Orders</div>
          <div className="stat-card-value teal">{orders.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-label">Total Revenue</div>
          <div className="stat-card-value red">{`₹${revenue.toFixed(2)}`}</div>
        </div>
      </div>

      {loading ? <Loader /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>User</th>
                <th>Books</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
                    No orders yet
                  </td>
                </tr>
              ) : orders.map(order => (
                <tr key={order._id}>
                  <td style={{ fontFamily: 'monospace', fontSize: '12px', color: 'var(--text-secondary)' }}>
                    #{order._id.slice(-8).toUpperCase()}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--navy)' }}>
                      {order.user?.username}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                      {order.user?.email}
                    </div>
                  </td>
                  <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    {order.books?.map(b => b.book?.title).filter(Boolean).join(', ').slice(0, 50)}
                    {order.books?.length > 1 && (
                      <span style={{ color: 'var(--teal)' }}> (+{order.books.length - 1})</span>
                    )}
                  </td>
                  <td style={{ fontWeight: 700, color: 'var(--price-red)' }}>
                    {`₹${order.totalAmount?.toFixed(2)}`}
                  </td>
                  <td>
                    <span className={`badge ${
                      order.status === 'completed' ? 'badge-success' :
                      order.status === 'pending'   ? 'badge-warning' : 'badge-danger'
                    }`}>
                      {order.status}
                    </span>
                  </td>
                  <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    {new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminLayout>
  );
}
