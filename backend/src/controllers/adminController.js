const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Order = require('../models/Order');
const PurchasedBook = require('../models/PurchasedBook');
const Book = require('../models/Book');

// IST offset: UTC+5:30 = 330 minutes = 19800 seconds
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

// Get current time in IST
function nowIST() {
  return new Date(Date.now() + IST_OFFSET_MS);
}

// Convert UTC date string to IST midnight boundaries
function getDayBoundariesIST(dateIST) {
  // dateIST is a Date object representing now in IST
  const year = dateIST.getUTCFullYear();
  const month = dateIST.getUTCMonth();
  const day = dateIST.getUTCDate();
  // IST midnight = UTC (day-1) 18:30
  const startUTC = new Date(Date.UTC(year, month, day, 0, 0, 0) - IST_OFFSET_MS);
  const endUTC   = new Date(Date.UTC(year, month, day, 23, 59, 59, 999) - IST_OFFSET_MS);
  return { startUTC, endUTC };
}

// @desc    Get all users
// @route   GET /api/admin/users
// @access  Admin
const getAllUsers = asyncHandler(async (req, res) => {
  const users = await User.find({ role: 'user' }).select('-password').sort({ createdAt: -1 });
  res.json({ success: true, count: users.length, data: users });
});

// @desc    Get all orders
// @route   GET /api/admin/orders
// @access  Admin
const getAllOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find()
    .populate('user', 'username email')
    .populate('books.book', 'title price')
    .sort({ createdAt: -1 });

  const totalRevenue = orders.reduce((sum, o) => sum + o.totalAmount, 0);

  res.json({ success: true, count: orders.length, totalRevenue, data: orders });
});

// @desc    Get purchase history
// @route   GET /api/admin/purchased
// @access  Admin
const getPurchaseHistory = asyncHandler(async (req, res) => {
  const history = await PurchasedBook.find()
    .populate('user', 'username email')
    .populate('book', 'title price')
    .sort({ purchasedAt: -1 });

  res.json({ success: true, count: history.length, data: history });
});

// @desc    Get dashboard stats
// @route   GET /api/admin/stats
// @access  Admin
const getDashboardStats = asyncHandler(async (req, res) => {
  const istNow = nowIST();
  const { startUTC: todayStart, endUTC: todayEnd } = getDayBoundariesIST(istNow);

  // Start of this week (Mon) in IST
  const dayOfWeek = istNow.getUTCDay(); // 0=Sun
  const daysFromMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const weekStartIST = new Date(istNow);
  weekStartIST.setUTCDate(istNow.getUTCDate() - daysFromMon);
  weekStartIST.setUTCHours(0, 0, 0, 0);
  const weekStartUTC = new Date(weekStartIST.getTime() - IST_OFFSET_MS);

  // Start of this month in IST
  const monthStartIST = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), 1));
  const monthStartUTC = new Date(monthStartIST.getTime() - IST_OFFSET_MS);

  const [
    totalUsers,
    totalBooks,
    totalOrders,
    totalRevenueAgg,
    todayRevenueAgg,
    weekRevenueAgg,
    monthRevenueAgg,
    totalBooksSold,
    topBooksAgg,
  ] = await Promise.all([
    User.countDocuments({ role: 'user' }),
    Book.countDocuments(),
    Order.countDocuments({ status: 'completed' }),
    Order.aggregate([
      { $match: { status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
    Order.aggregate([
      { $match: { status: 'completed', createdAt: { $gte: todayStart, $lte: todayEnd } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
    Order.aggregate([
      { $match: { status: 'completed', createdAt: { $gte: weekStartUTC } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
    Order.aggregate([
      { $match: { status: 'completed', createdAt: { $gte: monthStartUTC } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
    PurchasedBook.countDocuments(),
    PurchasedBook.aggregate([
      { $group: { _id: '$book', unitsSold: { $sum: 1 }, revenue: { $sum: '$pricePaid' } } },
      { $lookup: { from: 'books', localField: '_id', foreignField: '_id', as: 'bookDetails' } },
      { $unwind: '$bookDetails' },
      { $project: { _id: 1, title: '$bookDetails.title', unitsSold: 1, revenue: 1 } },
      { $sort: { revenue: -1 } },
      { $limit: 6 },
    ]),
  ]);

  res.json({
    success: true,
    data: {
      totalUsers,
      totalBooks,
      totalOrders,
      totalRevenue:  totalRevenueAgg[0]?.total  || 0,
      todayRevenue:  todayRevenueAgg[0]?.total  || 0,
      weekRevenue:   weekRevenueAgg[0]?.total   || 0,
      monthRevenue:  monthRevenueAgg[0]?.total  || 0,
      totalBooksSold,
      topBooks: topBooksAgg,
    },
  });
});

// @desc    Get revenue analytics (weekly + monthly breakdowns + filters)
// @route   GET /api/admin/revenue?range=week|month|last7|last30|custom&from=YYYY-MM-DD&to=YYYY-MM-DD
// @access  Admin
const getRevenueAnalytics = asyncHandler(async (req, res) => {
  const { range = 'week', from, to } = req.query;

  const istNow = nowIST();

  let startUTC, endUTC, groupByDay = true;

  if (range === 'custom' && from && to) {
    // Parse IST dates
    const [fy, fm, fd] = from.split('-').map(Number);
    const [ty, tm, td] = to.split('-').map(Number);
    startUTC = new Date(Date.UTC(fy, fm - 1, fd, 0, 0, 0) - IST_OFFSET_MS);
    endUTC   = new Date(Date.UTC(ty, tm - 1, td, 23, 59, 59, 999) - IST_OFFSET_MS);
    const diffDays = Math.ceil((endUTC - startUTC) / (1000 * 86400));
    groupByDay = diffDays <= 60;
  } else if (range === 'last7') {
    endUTC   = new Date(istNow.getTime() - IST_OFFSET_MS);
    startUTC = new Date(endUTC - 6 * 86400000);
    startUTC.setUTCHours(0, 0, 0, 0);
  } else if (range === 'last30') {
    endUTC   = new Date(istNow.getTime() - IST_OFFSET_MS);
    startUTC = new Date(endUTC - 29 * 86400000);
    startUTC.setUTCHours(0, 0, 0, 0);
  } else if (range === 'month') {
    // Current month in IST
    const monthStartIST = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), 1));
    startUTC = new Date(monthStartIST.getTime() - IST_OFFSET_MS);
    endUTC   = new Date(istNow.getTime() - IST_OFFSET_MS);
  } else {
    // Default: current week Mon-Sun in IST
    const dayOfWeek = istNow.getUTCDay();
    const daysFromMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const weekMonIST = new Date(istNow);
    weekMonIST.setUTCDate(istNow.getUTCDate() - daysFromMon);
    weekMonIST.setUTCHours(0, 0, 0, 0);
    startUTC = new Date(weekMonIST.getTime() - IST_OFFSET_MS);

    // Week ends Sunday IST midnight
    const weekSunIST = new Date(weekMonIST);
    weekSunIST.setUTCDate(weekMonIST.getUTCDate() + 6);
    weekSunIST.setUTCHours(23, 59, 59, 999);
    endUTC = new Date(weekSunIST.getTime() - IST_OFFSET_MS);
  }

  // Aggregate daily revenue in IST
  // We shift by IST_OFFSET_MS to make UTC dates align with IST days
  const pipeline = [
    {
      $match: {
        status: 'completed',
        createdAt: { $gte: startUTC, $lte: endUTC },
      },
    },
    {
      $addFields: {
        // Shift to IST for grouping
        istDate: { $add: ['$createdAt', IST_OFFSET_MS] },
      },
    },
    {
      $group: {
        _id: {
          year:  { $year:  '$istDate' },
          month: { $month: '$istDate' },
          day:   { $dayOfMonth: '$istDate' },
        },
        revenue: { $sum: '$totalAmount' },
        orders:  { $sum: 1 },
      },
    },
    {
      $sort: {
        '_id.year': 1,
        '_id.month': 1,
        '_id.day': 1,
      },
    },
  ];

  const dailyData = await Order.aggregate(pipeline);
  const totalRevenue = dailyData.reduce((sum, d) => sum + d.revenue, 0);
  const totalOrders  = dailyData.reduce((sum, d) => sum + d.orders, 0);

  // Build labels for the full range (fill gaps with 0)
  const labels = [];
  const revenues = [];
  const orders = [];

  const dataMap = {};
  dailyData.forEach(d => {
    const key = `${d._id.year}-${String(d._id.month).padStart(2,'0')}-${String(d._id.day).padStart(2,'0')}`;
    dataMap[key] = { revenue: d.revenue, orders: d.orders };
  });

  // Walk from startUTC to endUTC filling every day
  let cursor = new Date(startUTC.getTime() + IST_OFFSET_MS);
  cursor.setUTCHours(0, 0, 0, 0);
  const endIST = new Date(endUTC.getTime() + IST_OFFSET_MS);
  endIST.setUTCHours(23, 59, 59, 999);

  while (cursor <= endIST) {
    const y = cursor.getUTCFullYear();
    const m = cursor.getUTCMonth() + 1;
    const d = cursor.getUTCDate();
    const key = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    labels.push(key);
    revenues.push(dataMap[key]?.revenue || 0);
    orders.push(dataMap[key]?.orders   || 0);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  // Also compute previous period for comparison
  const periodDuration = endUTC - startUTC;
  const prevEndUTC   = new Date(startUTC - 1);
  const prevStartUTC = new Date(prevEndUTC.getTime() - periodDuration);

  const prevAgg = await Order.aggregate([
    { $match: { status: 'completed', createdAt: { $gte: prevStartUTC, $lte: prevEndUTC } } },
    { $group: { _id: null, total: { $sum: '$totalAmount' } } },
  ]);
  const prevRevenue = prevAgg[0]?.total || 0;

  res.json({
    success: true,
    data: {
      labels,
      revenues,
      orders,
      totalRevenue,
      totalOrders,
      prevRevenue,
      range,
    },
  });
});

// @desc    Get payment analytics (units sold + revenue per book)
// @route   GET /api/admin/payments
// @access  Admin
const getPaymentAnalytics = asyncHandler(async (req, res) => {
  const analytics = await PurchasedBook.aggregate([
    {
      $group: {
        _id: '$book',
        unitsSold: { $sum: 1 },
        amountCollected: { $sum: '$pricePaid' },
      },
    },
    {
      $lookup: {
        from: 'books',
        localField: '_id',
        foreignField: '_id',
        as: 'bookDetails',
      },
    },
    { $unwind: '$bookDetails' },
    {
      $project: {
        _id: 1,
        title: '$bookDetails.title',
        price: '$bookDetails.price',
        unitsSold: 1,
        amountCollected: 1,
      },
    },
    { $sort: { amountCollected: -1 } },
  ]);

  const totalRevenue = analytics.reduce((sum, b) => sum + b.amountCollected, 0);

  res.json({ success: true, totalRevenue, data: analytics });
});

module.exports = {
  getAllUsers,
  getAllOrders,
  getPurchaseHistory,
  getDashboardStats,
  getRevenueAnalytics,
  getPaymentAnalytics,
};
