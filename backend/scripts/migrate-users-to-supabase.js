// One-time copy of existing customers (with their current passwords) into Supabase Auth.
//
//   npm run migrate:supabase                     preview only, changes nothing
//   npm run migrate:supabase -- --email you@x.com --apply   try one account first
//   npm run migrate:supabase -- --apply          migrate everyone
//
// Needs MONGO_URI, SUPABASE_URL and, for --apply, SUPABASE_SERVICE_ROLE_KEY
// (Supabase > Project Settings > API > service_role / secret key). Put that key in
// backend/.env only while you run this, then remove it. Never deploy it and never
// put it in the frontend. Safe to run again: linked accounts are skipped.
const mongoose = require('mongoose');
const { has } = require('../src/config/env');
const User = require('../src/models/User');
const { migrateUsers, createSupabaseAdmin } = require('../src/migrations/supabaseUsers');

const args = process.argv.slice(2);
const argValue = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const apply = args.includes('--apply');
const email = argValue('--email');
const limit = argValue('--limit') ? Number(argValue('--limit')) : undefined;

const fail = (msg) => { console.error(msg); process.exit(1); };

(async () => {
  if (!has('MONGO_URI')) fail('MONGO_URI is missing in backend/.env');
  if (apply && !(has('SUPABASE_URL') && has('SUPABASE_SERVICE_ROLE_KEY'))) {
    fail('--apply needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env');
  }
  if (limit !== undefined && !(limit > 0)) fail('--limit must be a positive number');

  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Database: ${mongoose.connection.name}`);
  console.log(apply ? 'Mode: APPLY (creating Supabase users and linking accounts)' : 'Mode: preview (nothing will be changed; add --apply to migrate)');
  if (email) console.log('Only account: (the --email you gave)');
  if (limit) console.log(`At most ${limit} account(s)`);

  const admin = apply
    ? createSupabaseAdmin({ url: process.env.SUPABASE_URL, serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY.trim() })
    : null;

  try {
    const { summary, problems } = await migrateUsers({ User, admin, apply, email, limit, log: (l) => console.log(`  ${l}`) });
    console.log('\nAccounts found:                  ', summary.total);
    console.log(apply ? 'Copied to Supabase and linked:   ' : 'Would be copied to Supabase:     ', apply ? summary.created + summary.relinked : summary.migrate);
    console.log('Already linked (skipped):        ', summary.already_linked);
    console.log('Google-only, no password (skip): ', summary.google_only);
    console.log('No password / no email (skip):   ', summary.no_password + summary.no_email);
    console.log('Unrecognised password format:    ', summary.unsupported_hash);
    if (apply) {
      console.log('Already in Supabase (skipped):   ', summary.exists_in_supabase);
      console.log('Failed:                          ', summary.failed);
    }
    if (problems.length) {
      console.log('\nDetails:');
      problems.forEach((p) => console.log(`  - ${p}`));
    }
    process.exitCode = summary.failed ? 1 : 0;
  } finally {
    await mongoose.disconnect();
  }
})().catch((err) => {
  console.error('Migration stopped:', err.message);
  process.exit(1);
});
