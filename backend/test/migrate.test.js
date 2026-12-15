// Tests for the one-time "copy customers into Supabase" migration.
// Uses an in-memory MongoDB and a stand-in Supabase Admin API.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
const User = require('../src/models/User');
const { migrateUsers, createSupabaseAdmin, MIGRATED_FLAG } = require('../src/migrations/supabaseUsers');

let mongo;
const raw = (doc) => User.collection.insertOne({ role: 'user', createdAt: new Date(), updatedAt: new Date(), ...doc });

// ── Stand-in Supabase Admin API ──
const supa = { users: [], calls: [], failFor: new Set() };
const fakeFetch = async (url, opts) => {
  supa.calls.push({ url, method: opts.method || 'GET', headers: opts.headers, body: opts.body && JSON.parse(opts.body) });
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
  if (opts.headers.apikey !== 'service-key') return reply(401, { msg: 'Invalid API key' });
  if ((opts.method || 'GET') === 'GET') return reply(200, { users: supa.users });
  const b = JSON.parse(opts.body);
  if (supa.failFor.has(b.email)) return reply(500, { msg: 'Database error creating new user' });
  if (supa.users.some((u) => u.email === b.email)) {
    return reply(422, { code: 422, error_code: 'email_exists', msg: 'A user with this email address has already been registered' });
  }
  const user = { id: `sb-${supa.users.length + 1}`, email: b.email, app_metadata: b.app_metadata, user_metadata: b.user_metadata };
  supa.users.push(user);
  return reply(200, user);
};
const admin = createSupabaseAdmin({ url: 'https://p.supabase.co/', serviceKey: 'service-key', fetchImpl: fakeFetch });

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('migrate-test'));
  await User.init();
  await raw({ username: 'Customer One', email: 'one@test.local', password: bcrypt.hashSync('short1', 10) });
  await raw({ username: 'Admin', email: 'admin@test.local', password: bcrypt.hashSync('adminPass1', 10), role: 'admin' });
  await raw({ username: 'New Unverified', email: 'unverified@test.local', password: bcrypt.hashSync('pass1234', 10), isVerified: false });
  await raw({ username: 'Google Person', email: 'google@test.local', googleId: 'g-1' });
  await raw({ username: 'Linked', email: 'linked@test.local', password: bcrypt.hashSync('pass1234', 10), supabaseId: 'sb-old' });
  await raw({ username: 'Self Signed', email: 'self@test.local', password: bcrypt.hashSync('pass1234', 10) });
  await raw({ username: 'Half Done', email: 'half@test.local', password: bcrypt.hashSync('pass1234', 10) });
  await raw({ username: 'Broken', email: 'broken@test.local', password: bcrypt.hashSync('pass1234', 10) });
  await raw({ username: 'Plain', email: 'plain@test.local', password: 'not-a-hash' });
  // Already in Supabase: one signed up by themselves, one created by an interrupted earlier run
  supa.users.push({ id: 'sb-self', email: 'self@test.local', app_metadata: { provider: 'email' } });
  supa.users.push({ id: 'sb-half', email: 'half@test.local', app_metadata: { migrated_from: MIGRATED_FLAG } });
  supa.failFor.add('broken@test.local');
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe('Migrating existing customers to Supabase', () => {
  test('preview changes nothing and contacts nobody', async () => {
    const { summary } = await migrateUsers({ User, apply: false });
    assert.equal(summary.total, 9);
    assert.equal(summary.migrate, 6); // one, admin, unverified, self, half, broken
    assert.equal(summary.google_only, 1);
    assert.equal(summary.already_linked, 1);
    assert.equal(summary.unsupported_hash, 1);
    assert.equal(supa.calls.length, 0);
    assert.equal(await User.countDocuments({ supabaseId: { $exists: true } }), 1);
  });

  test('--email migrates only that account', async () => {
    const { summary } = await migrateUsers({ User, admin, apply: true, email: 'ONE@test.local' });
    assert.equal(summary.created, 1);
    assert.equal(supa.calls.length, 1);
    assert.equal((await User.findOne({ email: 'one@test.local' })).supabaseId, 'sb-3');
  });

  test('apply copies the existing bcrypt hash, links accounts and changes nothing else', async () => {
    const adminBefore = await User.collection.findOne({ email: 'admin@test.local' });
    const { summary, problems } = await migrateUsers({ User, admin, apply: true });

    assert.equal(summary.created, 2);           // admin, unverified
    assert.equal(summary.relinked, 1);          // half (interrupted earlier run)
    assert.equal(summary.exists_in_supabase, 1); // self (their own sign-up)
    assert.equal(summary.failed, 1);            // broken
    assert.equal(summary.already_linked, 2);    // linked + one from the previous test
    assert.ok(problems.some((p) => p.startsWith('br***@test.local') && /HTTP 500/.test(p)));
    assert.ok(problems.every((p) => !/broken@|self@/.test(p)), 'emails are masked in output');

    const create = supa.calls.find((c) => c.body?.email === 'admin@test.local').body;
    assert.equal(create.password_hash, adminBefore.password);
    assert.equal(create.password, undefined);
    assert.equal(create.email_confirm, true);
    assert.equal(create.user_metadata.full_name, 'Admin');
    assert.equal(create.app_metadata.migrated_from, MIGRATED_FLAG);
    assert.equal(supa.calls.find((c) => c.body?.email === 'unverified@test.local').body.email_confirm, false);
    assert.ok(supa.calls.every((c) => c.headers.Authorization === 'Bearer service-key'));
    assert.ok(supa.calls[0].url.startsWith('https://p.supabase.co/auth/v1/admin/users'));

    const adminAfter = await User.collection.findOne({ email: 'admin@test.local' });
    assert.equal(adminAfter.role, 'admin');
    assert.equal(adminAfter.password, adminBefore.password);
    assert.ok(adminAfter.supabaseId);
    assert.equal((await User.findOne({ email: 'half@test.local' })).supabaseId, 'sb-half');
    assert.equal((await User.findOne({ email: 'self@test.local' })).supabaseId, undefined);
    assert.equal((await User.findOne({ email: 'broken@test.local' })).supabaseId, undefined);
    assert.equal((await User.findOne({ email: 'google@test.local' })).supabaseId, undefined);
    assert.equal(await User.countDocuments(), 9);
  });

  test('running it again only retries what is left', async () => {
    supa.failFor.clear();
    const before = supa.calls.length;
    const { summary } = await migrateUsers({ User, admin, apply: true });
    assert.equal(summary.created, 1); // broken, now succeeds
    assert.equal(summary.exists_in_supabase, 1);
    assert.equal(supa.calls.filter((c, i) => i >= before && c.method === 'POST').length, 2);
  });

  test('a wrong service key fails each account without linking anything', async () => {
    await raw({ username: 'Later', email: 'later@test.local', password: bcrypt.hashSync('pass1234', 10) });
    const bad = createSupabaseAdmin({ url: 'https://p.supabase.co', serviceKey: 'wrong', fetchImpl: fakeFetch });
    const { summary } = await migrateUsers({ User, admin: bad, apply: true, email: 'later@test.local' });
    assert.equal(summary.failed, 1);
    assert.equal((await User.findOne({ email: 'later@test.local' })).supabaseId, undefined);
  });
});
