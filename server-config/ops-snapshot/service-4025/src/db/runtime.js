'use strict';
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DBP = process.env.DATABASE_PATH || path.join(__dirname, '..', '..', 'data', 'research-experts.db');

if (!fs.existsSync(DBP)) {
  throw new Error(`Research Experts database is not initialized: ${DBP}. Run npm run db:init explicitly.`);
}

const db = new Database(DBP, { fileMustExist: true });
db.pragma('foreign_keys = ON');

module.exports = { db, DBP };
