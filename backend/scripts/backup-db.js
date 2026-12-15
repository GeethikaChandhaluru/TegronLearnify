// Read-only backup of every MongoDB collection to backend/backups/<time>/ (Extended JSON).
// Contains customer data and password hashes: keep it private (it is git-ignored).
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
require('../src/config/env');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const dir = path.join(__dirname, '..', 'backups', `${db.databaseName}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.mkdirSync(dir, { recursive: true });
  const { EJSON } = require('bson');
  for (const { name } of await db.listCollections().toArray()) {
    const docs = await db.collection(name).find({}).toArray();
    fs.writeFileSync(path.join(dir, `${name}.json`), EJSON.stringify(docs, { relaxed: false }));
    console.log(`${name}: ${docs.length}`);
  }
  console.log(`Saved to ${dir}`);
  await mongoose.disconnect();
})().catch((e) => { console.error('Backup failed:', e.message); process.exit(1); });
