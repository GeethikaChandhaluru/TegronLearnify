// Copies existing Tegron Learnify customers into Supabase Auth so they can sign
// in with the password they already use, then links each Supabase user to the
// MongoDB account (User.supabaseId). Nothing else in MongoDB is changed.
//
// Passwords are copied as their existing bcrypt hashes: no plaintext password
// is ever seen, and Supabase accepts bcrypt hashes through its Admin API.

const BCRYPT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const MIGRATED_FLAG = 'tegron-mongo';

const maskEmail = (email) => {
  const [name = '', domain = ''] = String(email).split('@');
  return `${name.slice(0, 2)}***@${domain}`;
};

const displayName = (user) => {
  const name = String(user.username || '').trim();
  return name || String(user.email).split('@')[0];
};

// Decides what to do with one MongoDB user without contacting Supabase
const classify = (user) => {
  if (user.supabaseId) return 'already_linked';
  if (!user.email) return 'no_email';
  if (!user.password) return user.googleId ? 'google_only' : 'no_password';
  if (!BCRYPT.test(user.password)) return 'unsupported_hash';
  return 'migrate';
};

const createSupabaseAdmin = ({ url, serviceKey, fetchImpl = fetch }) => {
  const base = `${String(url).trim().replace(/\/+$/, '')}/auth/v1/admin`;
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
  const call = async (path, options = {}) => {
    const res = await fetchImpl(`${base}${path}`, { ...options, headers, signal: AbortSignal.timeout(15000) });
    let body = null;
    try { body = await res.json(); } catch { /* empty body */ }
    return { status: res.status, ok: res.ok, body };
  };
  return {
    createUser: (payload) => call('/users', { method: 'POST', body: JSON.stringify(payload) }),
    // Supabase users this script created earlier, by email (to finish an interrupted run)
    async migratedUsersByEmail() {
      const map = new Map();
      for (let page = 1; page < 1000; page++) {
        const { ok, status, body } = await call(`/users?page=${page}&per_page=1000`);
        if (!ok) throw new Error(`Could not list Supabase users (HTTP ${status})`);
        const users = body?.users || [];
        for (const u of users) {
          if (u.email && u.app_metadata?.migrated_from === MIGRATED_FLAG) map.set(u.email.toLowerCase(), u.id);
        }
        if (users.length < 1000) break;
      }
      return map;
    },
  };
};

const isEmailExists = ({ status, body }) =>
  status === 422 && (body?.error_code === 'email_exists' || body?.code === 'email_exists' ||
    /already (been )?registered/i.test(body?.msg || body?.message || ''));

/**
 * @param {object} o
 * @param {import('mongoose').Model} o.User
 * @param {object} [o.admin]   result of createSupabaseAdmin (required when apply is true)
 * @param {boolean} o.apply    false = preview only, nothing is written anywhere
 * @param {string} [o.email]   migrate only this account
 * @param {number} [o.limit]   migrate at most this many accounts
 * @param {(line: string) => void} [o.log]
 */
const migrateUsers = async ({ User, admin, apply = false, email, limit, log = () => {} }) => {
  const filter = email ? { email: String(email).trim().toLowerCase() } : {};
  // Read raw documents: the password hash is needed and must not be re-hashed
  const users = await User.collection
    .find(filter, { projection: { email: 1, username: 1, password: 1, googleId: 1, supabaseId: 1, isVerified: 1, role: 1 } })
    .sort({ createdAt: 1 })
    .toArray();

  const summary = { total: users.length, migrate: 0, created: 0, relinked: 0, already_linked: 0,
    google_only: 0, no_password: 0, no_email: 0, unsupported_hash: 0, exists_in_supabase: 0, failed: 0 };
  const problems = [];
  let previouslyMigrated = null;
  let done = 0;

  for (const user of users) {
    const kind = classify(user);
    if (kind !== 'migrate') {
      summary[kind] += 1;
      continue;
    }
    if (limit && done >= limit) continue;
    summary.migrate += 1;
    done += 1;
    if (!apply) continue;

    const mail = String(user.email).toLowerCase();
    let supabaseId = null;
    try {
      const res = await admin.createUser({
        email: mail,
        password_hash: user.password,
        // Unconfirmed new sign-ups (isVerified === false) still have to confirm
        email_confirm: user.isVerified !== false,
        user_metadata: { full_name: displayName(user) },
        app_metadata: { migrated_from: MIGRATED_FLAG },
      });
      if (res.ok && res.body?.id) {
        supabaseId = res.body.id;
        summary.created += 1;
      } else if (isEmailExists(res)) {
        // Created by an earlier, interrupted run of this script? Then just link it.
        if (!previouslyMigrated) previouslyMigrated = await admin.migratedUsersByEmail();
        supabaseId = previouslyMigrated.get(mail) || null;
        if (supabaseId) {
          summary.relinked += 1;
        } else {
          // Someone already signed up in Supabase themselves: their own
          // confirmed sign-in links to this account automatically.
          summary.exists_in_supabase += 1;
          problems.push(`${maskEmail(mail)}: already has a Supabase account (links automatically when they sign in)`);
          continue;
        }
      } else {
        throw new Error(`HTTP ${res.status} ${res.body?.error_code || res.body?.code || ''} ${res.body?.msg || res.body?.message || ''}`.trim());
      }

      // Link only if still unlinked; touches no other field
      await User.collection.updateOne(
        { _id: user._id, supabaseId: { $exists: false } },
        { $set: { supabaseId } }
      );
      log(`linked ${maskEmail(mail)}${user.role === 'admin' ? ' (admin)' : ''}`);
    } catch (err) {
      summary.failed += 1;
      problems.push(`${maskEmail(mail)}: ${err.message}`);
    }
  }

  return { summary, problems };
};

module.exports = { migrateUsers, createSupabaseAdmin, classify, maskEmail, MIGRATED_FLAG };
