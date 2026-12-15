// Backend API tests: node --test test/   (npm test)
// Uses an in-memory MongoDB, so no real data is read or written.
// Email delivery and the Razorpay API are replaced with test doubles;
// everything else (routes, controllers, models, middleware) is the real code.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const path = require('path');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_that_is_long_enough_123456';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.RAZORPAY_KEY_ID = 'rzp_test_dummy';
process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test';

const request = require('supertest');
const mongoose = require('mongoose');
let app, mongo, User, Book, Order, PurchasedBook, Cart;

process.env.SUPABASE_URL = 'https://test-project.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-anon-key';

// ── Supabase Auth test double: access token -> Supabase user ──
const supabaseUsers = new Map();
const supabaseCalls = [];
const confirmed = new Date().toISOString();
const supabaseUser = (token, user) => { supabaseUsers.set(token, { email_confirmed_at: confirmed, user_metadata: {}, ...user }); return token; };
require('../src/services/supabaseAuth')._setFetch(async (url, opts) => {
  supabaseCalls.push({ url, apikey: opts.headers.apikey });
  const token = String(opts.headers.Authorization || '').replace(/^Bearer /, '');
  const user = supabaseUsers.get(token);
  return { ok: Boolean(user), status: user ? 200 : 401, json: async () => user || { msg: 'invalid JWT' } };
});
const exchange = (accessToken) => request(app).post('/api/auth/supabase').send({ accessToken });
const LONG = 'x'.repeat(30);

// ── Razorpay test double ──
const rzpOrders = [];
const paymentService = require('../src/services/paymentService');
paymentService._setClient({
  orders: {
    create: async ({ amount, currency, receipt }) => {
      const order = { id: `order_${crypto.randomBytes(6).toString('hex')}`, amount, currency, receipt };
      rzpOrders.push(order);
      return order;
    },
  },
});
const sign = (orderId, paymentId) =>
  crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

const tokenFor = (user) => jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

let alice, bob, admin, legacy, freeBook, paidBook, paidBook2, pdfBook;

before(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongo.getUri('tegron-test');
  await mongoose.connect(process.env.MONGO_URI);
  app = require('../src/app');
  ({ default: User } = { default: require('../src/models/User') });
  Book = require('../src/models/Book');
  Order = require('../src/models/Order');
  PurchasedBook = require('../src/models/PurchasedBook');
  Cart = require('../src/models/Cart');
  await Promise.all([User.init(), Order.init(), PurchasedBook.init(), Cart.init()]);

  alice  = await User.create({ username: 'alice', email: 'alice@test.local', password: 'alicePass1', isVerified: true });
  bob    = await User.create({ username: 'bob', email: 'bob@test.local', password: 'bobPass12', isVerified: true });
  admin  = await User.create({ username: 'admin', email: 'admin@test.local', password: 'adminPass1', role: 'admin' });
  // Account created before email verification existed: no isVerified field at all
  await User.collection.insertOne({
    username: 'legacy', email: 'legacy@test.local', role: 'user',
    password: require('bcryptjs').hashSync('old123', 10), createdAt: new Date(), updatedAt: new Date(),
  });
  legacy = await User.findOne({ email: 'legacy@test.local' });

  freeBook  = await Book.create({ title: 'Free Notes', description: 'free', price: 0, bookUrl: 'https://drive.example/free' });
  paidBook  = await Book.create({ title: 'DBMS', description: 'Database notes', price: 40, category: 'CS', bookUrl: 'https://drive.example/dbms' });
  paidBook2 = await Book.create({ title: 'UHV', description: 'Values', price: 19, category: 'General', bookUrl: 'https://drive.example/uhv' });
  pdfBook   = await Book.create({ title: 'Local PDF', description: 'pdf', price: 5, pdfFile: '/uploads/pdfs/1777252094699-NPTEL_exam.pdf' });
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe('Server and public catalogue', () => {
  test('health check reports database connection', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.database, 'connected');
  });

  test('books list is public and never exposes file locations', async () => {
    const res = await request(app).get('/api/books');
    assert.equal(res.status, 200);
    assert.equal(res.body.count, 4);
    for (const b of res.body.data) { assert.equal(b.pdfFile, undefined); assert.equal(b.bookUrl, undefined); }
  });

  test('search, category filter, sort and pagination', async () => {
    let res = await request(app).get('/api/books?search=dbms');
    assert.deepEqual(res.body.data.map((b) => b.title), ['DBMS']);
    res = await request(app).get('/api/books?category=CS');
    assert.deepEqual(res.body.data.map((b) => b.title), ['DBMS']);
    res = await request(app).get('/api/books?category=General'); // default category
    assert.deepEqual(res.body.data.map((b) => b.title).sort(), ['Free Notes', 'Local PDF', 'UHV']);
    res = await request(app).get('/api/books?page=1&limit=2&sort=high');
    assert.equal(res.body.total, 4);
    assert.equal(res.body.pages, 2);
    assert.deepEqual(res.body.data.map((b) => b.price), [40, 19]);
  });

  test('search input is treated as text, not a regular expression', async () => {
    const res = await request(app).get('/api/books?search=.*');
    assert.equal(res.status, 200);
    assert.equal(res.body.count, 0);
  });

  test('book details are public without file locations; admins see them', async () => {
    const pub = await request(app).get(`/api/books/${paidBook._id}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.data.bookUrl, undefined);
    assert.equal(pub.body.data.hasBookUrl, true);
    const adm = await request(app).get(`/api/books/${paidBook._id}`).set('Authorization', `Bearer ${tokenFor(admin)}`);
    assert.equal(adm.body.data.bookUrl, 'https://drive.example/dbms');
  });

  test('invalid book id returns 400, unknown id returns 404', async () => {
    assert.equal((await request(app).get('/api/books/not-an-id')).status, 400);
    assert.equal((await request(app).get(`/api/books/${new mongoose.Types.ObjectId()}`)).status, 404);
  });

  test('uploaded PDFs are not publicly served', async () => {
    const res = await request(app).get('/uploads/pdfs/1777252094699-NPTEL_exam.pdf');
    assert.equal(res.status, 404);
  });

  test('security headers are set', async () => {
    const res = await request(app).get('/api/books');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.ok(res.headers['strict-transport-security']);
    assert.equal(res.headers['x-powered-by'], undefined);
  });
});

describe('Supabase sign-in exchange', () => {
  test('is unavailable (503) until Supabase is configured', async () => {
    const saved = process.env.SUPABASE_URL;
    delete process.env.SUPABASE_URL;
    try {
      const res = await exchange(supabaseUser('t-unconfigured' + LONG, { id: 'sb-x', email: 'x@test.local' }));
      assert.equal(res.status, 503);
    } finally { process.env.SUPABASE_URL = saved; }
  });

  test('invalid, missing or non-string Supabase tokens are rejected', async () => {
    assert.equal((await exchange('not-a-real-supabase-token-at-all')).status, 401);
    assert.equal((await request(app).post('/api/auth/supabase').send({})).status, 401);
    assert.equal((await request(app).post('/api/auth/supabase').send({ accessToken: { $gt: '' } })).status, 401);
  });

  test('token is checked with Supabase using the public key', async () => {
    await exchange('anything-at-all-that-is-long');
    const call = supabaseCalls.at(-1);
    assert.equal(call.url, 'https://test-project.supabase.co/auth/v1/user');
    assert.equal(call.apikey, 'test-anon-key');
  });

  test('new Google user gets a verified customer account, once', async () => {
    const t = supabaseUser('t-new-google' + LONG, {
      id: 'sb-new-1', email: 'New.Person@Gmail.com',
      app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: { full_name: 'New Person' },
    });
    const res = await exchange(t);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.email, 'new.person@gmail.com');
    assert.equal(res.body.data.username, 'New Person');
    assert.equal(res.body.data.role, 'user');
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.data.token}`);
    assert.equal(me.status, 200);
    assert.equal(me.body.data.isVerified, true);
    assert.equal(me.body.data.password, undefined);

    const again = await exchange(t);
    assert.equal(String(again.body.data._id), String(res.body.data._id));
    assert.equal(await User.countDocuments({ email: 'new.person@gmail.com' }), 1);
  });

  test('existing customer is linked by email and keeps their account', async () => {
    const res = await exchange(supabaseUser('t-legacy' + LONG, {
      id: 'sb-legacy', email: 'legacy@test.local', app_metadata: { provider: 'google', providers: ['google'] },
    }));
    assert.equal(res.status, 200);
    assert.equal(String(res.body.data._id), String(legacy._id));
    const stored = await User.findById(legacy._id);
    assert.equal(stored.supabaseId, 'sb-legacy');
    assert.equal(stored.isVerified, true);
  });

  test('existing admin keeps the admin role after linking through a confirmed email sign-up', async () => {
    const res = await exchange(supabaseUser('t-admin' + LONG, {
      id: 'sb-admin', email: 'admin@test.local', confirmation_sent_at: confirmed,
      app_metadata: { provider: 'email', providers: ['email'] },
    }));
    assert.equal(res.status, 200);
    assert.equal(String(res.body.data._id), String(admin._id));
    assert.equal(res.body.data.role, 'admin');
  });

  test('an auto-confirmed email sign-up cannot take over an existing account', async () => {
    const res = await exchange(supabaseUser('t-takeover' + LONG, {
      id: 'sb-attacker', email: 'bob@test.local', app_metadata: { provider: 'email', providers: ['email'] },
    }));
    assert.equal(res.status, 409);
    assert.equal((await User.findById(bob._id)).supabaseId, undefined);
  });

  test('unconfirmed email is refused', async () => {
    const res = await exchange(supabaseUser('t-unconfirmed' + LONG, {
      id: 'sb-unconf', email: 'unconf@test.local', email_confirmed_at: null,
    }));
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'EMAIL_NOT_VERIFIED');
    assert.equal(await User.countDocuments({ email: 'unconf@test.local' }), 0);
  });

  test('an email already linked to another Supabase user is refused', async () => {
    const res = await exchange(supabaseUser('t-other' + LONG, {
      id: 'sb-someone-else', email: 'legacy@test.local', app_metadata: { provider: 'google', providers: ['google'] },
    }));
    assert.equal(res.status, 409);
  });

  test('old password, Google and reset endpoints are gone', async () => {
    for (const [m, url] of [['post', '/api/auth/login'], ['post', '/api/auth/signup'], ['post', '/api/auth/forgot-password'], ['get', '/api/auth/google']]) {
      assert.equal((await request(app)[m](url).send({ email: 'alice@test.local', password: 'alicePass1' })).status, 404, url);
    }
  });

  test('protected routes reject missing, invalid and expired JWTs', async () => {
    assert.equal((await request(app).get('/api/auth/me')).status, 401);
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', 'Bearer garbage')).status, 401);
    const forged = jwt.sign({ id: alice._id, role: 'admin' }, 'wrong-secret');
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${forged}`)).status, 401);
    const expired = jwt.sign({ id: alice._id }, process.env.JWT_SECRET, { expiresIn: -10 });
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
    assert.equal(res.status, 401);
    assert.match(res.body.message, /expired/);
  });
});

describe('Cart', () => {
  test('requires authentication on the server', async () => {
    assert.equal((await request(app).get('/api/cart')).status, 401);
  });

  test('merge guest cart: ignores duplicates, invalid ids and owned books', async () => {
    const t = tokenFor(alice);
    await request(app).post(`/api/cart/${paidBook._id}`).set('Authorization', `Bearer ${t}`);
    const res = await request(app).post('/api/cart/merge').set('Authorization', `Bearer ${t}`)
      .send({ bookIds: [String(paidBook._id), String(paidBook2._id), String(paidBook2._id), 'bad-id', { $gt: '' }] });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.items.map((i) => i.book.title).sort(), ['DBMS', 'UHV']);
  });

  test('adding the same book twice does not duplicate it', async () => {
    const t = tokenFor(alice);
    const res = await request(app).post(`/api/cart/${paidBook._id}`).set('Authorization', `Bearer ${t}`);
    assert.equal(res.body.data.items.filter((i) => String(i.book._id) === String(paidBook._id)).length, 1);
  });
});

describe('Checkout and payments', () => {
  test('payments require sign-in and a verified email', async () => {
    assert.equal((await request(app).post('/api/payments/create-order').send({ source: 'buy-now', bookId: paidBook._id })).status, 401);
    const unverified = await User.create({ username: 'eve', email: 'eve@test.local', password: 'evePass12', isVerified: false });
    const res = await request(app).post('/api/payments/create-order').set('Authorization', `Bearer ${tokenFor(unverified)}`)
      .send({ source: 'buy-now', bookId: paidBook._id });
    assert.equal(res.status, 403);
  });

  test('amount comes from the database, not the client', async () => {
    const res = await request(app).post('/api/payments/create-order').set('Authorization', `Bearer ${tokenFor(alice)}`)
      .send({ source: 'buy-now', bookId: paidBook._id, amount: 1, price: 1 });
    assert.equal(res.status, 201);
    assert.equal(res.body.order.amount, 4000);
    assert.equal(res.body.order.currency, 'INR');
    const order = await Order.findOne({ razorpayOrderId: res.body.order.id });
    assert.equal(order.status, 'pending');
    assert.equal(order.totalAmount, 40);
  });

  test('legacy buy-now endpoint cannot grant paid books without payment', async () => {
    const res = await request(app).post(`/api/orders/buy-now/${paidBook._id}`).set('Authorization', `Bearer ${tokenFor(alice)}`);
    assert.equal(res.status, 402);
    assert.equal(await PurchasedBook.countDocuments({ user: alice._id, book: paidBook._id }), 0);
  });

  test('forged signature is rejected and grants nothing', async () => {
    const created = await request(app).post('/api/payments/create-order').set('Authorization', `Bearer ${tokenFor(alice)}`)
      .send({ source: 'buy-now', bookId: paidBook._id });
    const res = await request(app).post('/api/payments/verify-payment').set('Authorization', `Bearer ${tokenFor(alice)}`)
      .send({ razorpay_order_id: created.body.order.id, razorpay_payment_id: 'pay_x', razorpay_signature: 'f'.repeat(64) });
    assert.equal(res.status, 400);
    assert.equal(await PurchasedBook.countDocuments({ user: alice._id, book: paidBook._id }), 0);
  });

  test('cart checkout: verified payment grants access once and clears the cart', async () => {
    const t = tokenFor(alice);
    const created = await request(app).post('/api/payments/create-order').set('Authorization', `Bearer ${t}`).send({ source: 'cart' });
    assert.equal(created.status, 201);
    assert.equal(created.body.order.amount, 5900); // 40 + 19
    const body = {
      razorpay_order_id: created.body.order.id,
      razorpay_payment_id: 'pay_cart_1',
      razorpay_signature: sign(created.body.order.id, 'pay_cart_1'),
    };
    const ok = await request(app).post('/api/payments/verify-payment').set('Authorization', `Bearer ${t}`).send(body);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.order.status, 'completed');

    // Duplicate verification (double click / retry) is idempotent
    const again = await request(app).post('/api/payments/verify-payment').set('Authorization', `Bearer ${t}`).send(body);
    assert.equal(again.status, 200);
    assert.equal(await PurchasedBook.countDocuments({ user: alice._id }), 2);
    assert.equal(await Order.countDocuments({ razorpayPaymentId: 'pay_cart_1' }), 1);
    assert.equal((await Cart.findOne({ user: alice._id })).items.length, 0);
  });

  test("another customer cannot verify someone else's order", async () => {
    const created = await request(app).post('/api/payments/create-order').set('Authorization', `Bearer ${tokenFor(alice)}`)
      .send({ source: 'buy-now', bookId: pdfBook._id });
    const res = await request(app).post('/api/payments/verify-payment').set('Authorization', `Bearer ${tokenFor(bob)}`)
      .send({ razorpay_order_id: created.body.order.id, razorpay_payment_id: 'pay_b', razorpay_signature: sign(created.body.order.id, 'pay_b') });
    assert.equal(res.status, 404);
    assert.equal(await PurchasedBook.countDocuments({ user: bob._id }), 0);
  });

  test('already-owned books cannot be bought again', async () => {
    const res = await request(app).post('/api/payments/create-order').set('Authorization', `Bearer ${tokenFor(alice)}`)
      .send({ source: 'buy-now', bookId: paidBook._id });
    assert.equal(res.status, 400);
  });

  test('free books complete without the payment gateway', async () => {
    const before = rzpOrders.length;
    const res = await request(app).post('/api/payments/create-order').set('Authorization', `Bearer ${tokenFor(bob)}`)
      .send({ source: 'buy-now', bookId: freeBook._id });
    assert.equal(res.status, 201);
    assert.equal(res.body.free, true);
    assert.equal(rzpOrders.length, before);
  });

  test('cancelling marks a pending order as failed', async () => {
    const created = await request(app).post('/api/payments/create-order').set('Authorization', `Bearer ${tokenFor(bob)}`)
      .send({ source: 'buy-now', bookId: paidBook2._id });
    await request(app).post('/api/payments/cancel').set('Authorization', `Bearer ${tokenFor(bob)}`)
      .send({ razorpay_order_id: created.body.order.id });
    assert.equal((await Order.findOne({ razorpayOrderId: created.body.order.id })).status, 'failed');
  });

  test('webhook fulfils a paid order; bad signatures are rejected', async () => {
    const created = await request(app).post('/api/payments/create-order').set('Authorization', `Bearer ${tokenFor(bob)}`)
      .send({ source: 'buy-now', bookId: paidBook._id });
    const payload = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_wh_1', order_id: created.body.order.id } } } });
    const bad = await request(app).post('/api/payments/webhook').set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'bad').send(payload);
    assert.equal(bad.status, 400);
    const sig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(payload).digest('hex');
    const ok = await request(app).post('/api/payments/webhook').set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sig).send(payload);
    assert.equal(ok.status, 200);
    assert.equal(await PurchasedBook.countDocuments({ user: bob._id, book: paidBook._id }), 1);
  });
});

describe('My Books access control', () => {
  test('purchased list never contains file locations', async () => {
    const res = await request(app).get('/api/orders/purchased').set('Authorization', `Bearer ${tokenFor(alice)}`);
    assert.equal(res.status, 200);
    assert.doesNotMatch(JSON.stringify(res.body), /drive\.example|uploads\/pdfs/);
    assert.ok(res.body.data.every((p) => p.book.hasBookUrl !== undefined));
  });

  test('owner gets the link; other customers are refused', async () => {
    const own = await request(app).get(`/api/orders/library/${paidBook._id}/access`).set('Authorization', `Bearer ${tokenFor(alice)}`);
    assert.equal(own.status, 200);
    assert.deepEqual(own.body.data, { type: 'link', title: 'DBMS', url: 'https://drive.example/dbms' });
    const other = await request(app).get(`/api/orders/library/${paidBook2._id}/access`).set('Authorization', `Bearer ${tokenFor(bob)}`);
    assert.equal(other.status, 403);
  });

  test('PDF streaming requires a valid read token for an owned book', async () => {
    const t = tokenFor(alice);
    // Not purchased yet
    assert.equal((await request(app).get(`/api/orders/library/${pdfBook._id}/access`).set('Authorization', `Bearer ${t}`)).status, 403);
    await PurchasedBook.create({ user: alice._id, book: pdfBook._id, pricePaid: 5 });

    const access = await request(app).get(`/api/orders/library/${pdfBook._id}/access`).set('Authorization', `Bearer ${t}`);
    assert.equal(access.body.data.type, 'pdf');
    const file = await request(app).get(`/api${access.body.data.readPath}`);
    assert.equal(file.status, 200);
    assert.equal(file.headers['content-type'], 'application/pdf');
    assert.match(file.headers['content-disposition'], /^inline/);
    const dl = await request(app).get(`/api${access.body.data.downloadPath}`);
    assert.match(dl.headers['content-disposition'], /^attachment/);

    // A read token for a book the holder does not own is refused
    const stolen = jwt.sign({ uid: String(bob._id), bid: String(pdfBook._id), p: 'read' }, process.env.JWT_SECRET);
    assert.equal((await request(app).get(`/api/orders/library/file?token=${stolen}`)).status, 403);
    // Expired and garbage tokens are refused
    const expired = jwt.sign({ uid: String(alice._id), bid: String(pdfBook._id), p: 'read' }, process.env.JWT_SECRET, { expiresIn: -1 });
    assert.equal((await request(app).get(`/api/orders/library/file?token=${expired}`)).status, 401);
    assert.equal((await request(app).get('/api/orders/library/file?token=nope')).status, 401);
    // A normal session token cannot be used as a read token
    assert.equal((await request(app).get(`/api/orders/library/file?token=${t}`)).status, 401);
  });
});

describe('Admin authorization', () => {
  test('admin endpoints refuse guests and customers', async () => {
    assert.equal((await request(app).get('/api/admin/stats')).status, 401);
    assert.equal((await request(app).get('/api/admin/users').set('Authorization', `Bearer ${tokenFor(alice)}`)).status, 403);
    // A customer forging role=admin in a token signed with the real secret still is not admin (role comes from the DB)
    const forgedRole = jwt.sign({ id: alice._id, role: 'admin' }, process.env.JWT_SECRET);
    assert.equal((await request(app).get('/api/admin/users').set('Authorization', `Bearer ${forgedRole}`)).status, 403);
  });

  test('admin can use dashboard endpoints', async () => {
    const t = tokenFor(admin);
    for (const ep of ['stats', 'users', 'orders', 'purchased', 'payments', 'revenue']) {
      const res = await request(app).get(`/api/admin/${ep}`).set('Authorization', `Bearer ${t}`);
      assert.equal(res.status, 200, `/api/admin/${ep}`);
    }
  });

  test('customers cannot create, edit or delete books', async () => {
    const t = tokenFor(alice);
    assert.equal((await request(app).post('/api/books').set('Authorization', `Bearer ${t}`).send({ title: 'x' })).status, 403);
    assert.equal((await request(app).delete(`/api/books/${paidBook._id}`).set('Authorization', `Bearer ${t}`)).status, 403);
  });
});
