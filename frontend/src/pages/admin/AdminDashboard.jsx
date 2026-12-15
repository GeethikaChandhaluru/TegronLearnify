import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminLayout from './AdminLayout';
import Loader from '../../components/Loader';
import { getAdminStats, getAdminRevenue, getAdminOrders } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

// ── Inline SVG Bar Chart ───────────────────────────────────
function BarChart({ labels, revenues, height = 180 }) {
  if (!labels || labels.length === 0) {
    return <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No data for this period</div>;
  }

  const max = Math.max(...revenues, 1);
  const svgW = 520;
  const totalBars = labels.length;
  const barW = Math.max(14, Math.min(44, Math.floor((svgW - 40) / totalBars) - 6));
  const gap  = Math.floor((svgW - 40 - totalBars * barW) / (totalBars + 1));

  const fmtLabel = (dateStr) => {
    try {
      const parts = dateStr.split('-');
      const d = parts[2]; const m = parts[1];
      return d === '01' ? `${d}/${m}` : d;
    } catch { return dateStr; }
  };
  const fmtRupees = (n) => n >= 1000 ? `₹${(n / 1000).toFixed(1)}k` : `₹${n}`;

  return (
    <div style={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${svgW} ${height + 44}`} xmlns="http://www.w3.org/2000/svg"
        style={{ width: '100%', minWidth: Math.max(300, totalBars * (barW + 6) + 40), fontFamily: 'Inter,sans-serif' }}>
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map(frac => {
          const y = height - frac * height + 10;
          return (
            <g key={frac}>
              <line x1="30" y1={y} x2={svgW - 10} y2={y} stroke="#E2E8F0" strokeWidth="1" strokeDasharray={frac === 0 ? '' : '3 3'} />
              <text x="26" y={y + 4} textAnchor="end" fontSize="8" fill="#94A3B8">{fmtRupees(Math.round(max * frac))}</text>
            </g>
          );
        })}
        {/* Bars */}
        {revenues.map((val, i) => {
          const barH = Math.max((val / max) * height, val > 0 ? 3 : 0);
          const x = 34 + gap + i * (barW + gap);
          const y = height + 10 - barH;
          return (
            <g key={i}>
              <rect x={x} y={y} width={barW} height={barH} rx="4" ry="4"
                fill={val > 0 ? '#1BBDD4' : '#E8EDF3'} opacity={val > 0 ? 1 : 0.5} />
              {val > 0 && (
                <text x={x + barW / 2} y={y - 4} textAnchor="middle" fontSize="7" fill="#0D2A44" fontWeight="600">
                  {fmtRupees(val)}
                </text>
              )}
              <text x={x + barW / 2} y={height + 24} textAnchor="middle" fontSize="8" fill="#64748B">
                {fmtLabel(labels[i])}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ── Inline SVG Line Chart ──────────────────────────────────
function LineChart({ labels, revenues, height = 180 }) {
  if (!labels || labels.length === 0) {
    return <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No data for this period</div>;
  }

  const max = Math.max(...revenues, 1);
  const svgW = 520;
  const padL = 36; const padR = 10; const padT = 16; const padB = 28;
  const chartW = svgW - padL - padR;
  const chartH = height;
  const fmtRupees = (n) => n >= 1000 ? `₹${(n / 1000).toFixed(1)}k` : `₹${n}`;

  const pts = revenues.map((val, i) => {
    const x = padL + (i / Math.max(labels.length - 1, 1)) * chartW;
    const y = padT + chartH - (val / max) * chartH;
    return [x, y];
  });

  const pathD = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaD = pts.length > 0
    ? `${pathD} L${pts[pts.length - 1][0].toFixed(1)},${padT + chartH} L${pts[0][0].toFixed(1)},${padT + chartH} Z`
    : '';

  return (
    <div style={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${svgW} ${height + padT + padB}`} xmlns="http://www.w3.org/2000/svg"
        style={{ width: '100%', minWidth: 300, fontFamily: 'Inter,sans-serif' }}>
        <defs>
          <linearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1BBDD4" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#1BBDD4" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map(frac => {
          const y = padT + chartH - frac * chartH;
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={svgW - padR} y2={y} stroke="#E2E8F0" strokeWidth="1" strokeDasharray={frac === 0 ? '' : '3 3'} />
              <text x={padL - 4} y={y + 4} textAnchor="end" fontSize="8" fill="#94A3B8">{fmtRupees(Math.round(max * frac))}</text>
            </g>
          );
        })}
        {areaD && <path d={areaD} fill="url(#lineGrad)" />}
        {pathD && <path d={pathD} fill="none" stroke="#1BBDD4" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
        {pts.map(([x, y], i) => (
          revenues[i] > 0 ? <circle key={i} cx={x} cy={y} r="3" fill="#1BBDD4" /> : null
        ))}
        {/* X labels — show every nth */}
        {labels.map((lbl, i) => {
          const step = Math.ceil(labels.length / 10);
          if (i % step !== 0 && i !== labels.length - 1) return null;
          const x = padL + (i / Math.max(labels.length - 1, 1)) * chartW;
          return (
            <text key={i} x={x} y={padT + chartH + 16} textAnchor="middle" fontSize="8" fill="#64748B">
              {lbl.split('-')[2]}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

// ── Main Dashboard ──────────────────────────────────────────
export default function AdminDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [stats,          setStats]         = useState(null);
  const [recentOrders,   setRecentOrders]  = useState([]);
  const [weekRevenue,    setWeekRevenue]   = useState(null);
  const [monthRevenue,   setMonthRevenue]  = useState(null);
  const [statsLoading,   setStatsLoading]  = useState(true);
  const [chartsLoading,  setChartsLoading] = useState(true);
  const [ordersLoading,  setOrdersLoading] = useState(true);

  useEffect(() => {
    getAdminStats()
      .then(({ data }) => setStats(data.data))
      .catch(console.error)
      .finally(() => setStatsLoading(false));

    // Weekly chart (Mon-Sun)
    getAdminRevenue({ range: 'week' })
      .then(({ data }) => setWeekRevenue(data.data))
      .catch(console.error);

    // Monthly chart (last 30 days)
    getAdminRevenue({ range: 'last30' })
      .then(({ data }) => setMonthRevenue(data.data))
      .catch(console.error)
      .finally(() => setChartsLoading(false));

    // Recent orders
    getAdminOrders()
      .then(({ data }) => setRecentOrders((data.data || []).slice(0, 6)))
      .catch(console.error)
      .finally(() => setOrdersLoading(false));
  }, []);

  const fmt = (n) => `₹${(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const statTiles = [
    { label: 'Total Revenue',    value: fmt(stats?.totalRevenue),   cls: 'red' },
    { label: "Today's Revenue",  value: fmt(stats?.todayRevenue),   cls: 'green' },
    { label: 'This Week',        value: fmt(stats?.weekRevenue),    cls: 'teal' },
    { label: 'This Month',       value: fmt(stats?.monthRevenue),   cls: 'teal' },
    { label: 'Total Orders',     value: stats?.totalOrders ?? 0,    cls: '' },
    { label: 'Books Sold',       value: stats?.totalBooksSold ?? 0, cls: '' },
  ];

  return (
    <AdminLayout>
      <div className="admin-page-title">Dashboard</div>
      <div className="admin-page-subtitle">Overview of your store's performance</div>

      {/* Stat tiles */}
      {statsLoading ? <Loader /> : (
        <div className="stats-row">
          {statTiles.map((s, i) => (
            <div key={s.label} className="stat-card anim-up" style={{ animationDelay: `${i * 50}ms` }}>
              <div className="stat-card-label">{s.label}</div>
              <div className={`stat-card-value ${s.cls}`}>{s.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Charts row */}
      <div className="charts-row">
        {/* Weekly bar chart */}
        <div className="chart-card">
          <div className="chart-card-header">
            <div>
              <div className="chart-card-title">Weekly Revenue</div>
              <div className="chart-card-sub">This week (Mon - Sun)</div>
            </div>
            {weekRevenue && (
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--navy)' }}>{fmt(weekRevenue.totalRevenue)}</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{weekRevenue.totalOrders || 0} orders</div>
              </div>
            )}
          </div>
          <div className="chart-body">
            {chartsLoading
              ? <div className="loader-wrap"><div className="spinner" /></div>
              : <BarChart labels={weekRevenue?.labels || []} revenues={weekRevenue?.revenues || []} />
            }
          </div>
        </div>

        {/* Monthly line chart */}
        <div className="chart-card">
          <div className="chart-card-header">
            <div>
              <div className="chart-card-title">Monthly Revenue</div>
              <div className="chart-card-sub">Last 30 days</div>
            </div>
            {monthRevenue && (
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--navy)' }}>{fmt(monthRevenue.totalRevenue)}</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{monthRevenue.totalOrders || 0} orders</div>
              </div>
            )}
          </div>
          <div className="chart-body">
            {chartsLoading
              ? <div className="loader-wrap"><div className="spinner" /></div>
              : <LineChart labels={monthRevenue?.labels || []} revenues={monthRevenue?.revenues || []} />
            }
          </div>
        </div>
      </div>

      {/* Lower tables */}
      <div className="dashboard-lower">
        {/* Recent Orders */}
        <div className="admin-table-card">
          <div className="admin-table-card-header">
            <h3>Recent Orders</h3>
            <span onClick={() => navigate('/admin/orders')} style={{ cursor: 'pointer', color: 'var(--teal)', fontSize: '12px', fontWeight: 600 }}>View all</span>
          </div>
          {ordersLoading ? (
            <div style={{ padding: '24px', display: 'flex', justifyContent: 'center' }}><div className="spinner" /></div>
          ) : (
            <table className="data-table">
              <thead>
                <tr><th>Order ID</th><th>Amount</th><th>Status</th><th>Date</th></tr>
              </thead>
              <tbody>
                {recentOrders.length === 0 ? (
                  <tr><td colSpan="4" style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>No orders yet</td></tr>
                ) : recentOrders.map(order => (
                  <tr key={order._id}>
                    <td style={{ fontFamily: 'monospace', fontSize: '11px', color: 'var(--text-secondary)' }}>
                      #{order._id.slice(-6).toUpperCase()}
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--price-red)', fontSize: '12px' }}>
                      {`₹${order.totalAmount?.toFixed(2)}`}
                    </td>
                    <td>
                      <span className={`badge ${order.status === 'completed' ? 'badge-success' : order.status === 'pending' ? 'badge-warning' : 'badge-danger'}`}>
                        {order.status}
                      </span>
                    </td>
                    <td style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Top Books */}
        <div className="admin-table-card">
          <div className="admin-table-card-header">
            <h3>Top Selling Books</h3>
            <span onClick={() => navigate('/admin/payments')} style={{ cursor: 'pointer', color: 'var(--teal)', fontSize: '12px', fontWeight: 600 }}>View all</span>
          </div>
          {statsLoading ? (
            <div style={{ padding: '24px', display: 'flex', justifyContent: 'center' }}><div className="spinner" /></div>
          ) : (
            <table className="data-table">
              <thead>
                <tr><th>#</th><th>Book</th><th>Sold</th><th>Revenue</th></tr>
              </thead>
              <tbody>
                {(!stats?.topBooks || stats.topBooks.length === 0) ? (
                  <tr><td colSpan="4" style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>No sales yet</td></tr>
                ) : stats.topBooks.slice(0, 6).map((book, i) => (
                  <tr key={book._id || i}>
                    <td style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{i + 1}</td>
                    <td style={{ fontWeight: 600, fontSize: '12px' }}>{book.title}</td>
                    <td><span className="badge badge-teal">{book.unitsSold || 0}</span></td>
                    <td style={{ fontWeight: 700, color: 'var(--price-red)', fontSize: '12px' }}>
                      {`₹${(book.revenue || 0).toFixed(2)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
