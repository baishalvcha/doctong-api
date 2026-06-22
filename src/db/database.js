const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '../../data/doclao.db');

let db = null;

async function getDb() {
  if (db) return db;

  const SQL = await initSqlJs();
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  initSchema(db);
  return db;
}

function initSchema(db) {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      openid TEXT UNIQUE NOT NULL,
      nickname TEXT DEFAULT '',
      avatar TEXT DEFAULT '',
      role TEXT DEFAULT 'user' CHECK(role IN ('user', 'admin', 'guest')),
      created_at TEXT DEFAULT (datetime('now', '+8 hours')),
      updated_at TEXT DEFAULT (datetime('now', '+8 hours')),
      last_login_at TEXT DEFAULT (datetime('now', '+8 hours'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS wechat_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket TEXT UNIQUE NOT NULL,
      scene_str TEXT UNIQUE NOT NULL,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'scanned', 'confirmed', 'expired')),
      openid TEXT DEFAULT NULL,
      created_at TEXT DEFAULT (datetime('now', '+8 hours')),
      expires_at TEXT DEFAULT (datetime('now', '+8 hours', '+5 minutes'))
    )
  `);

  db.run(`
    CREATE INDEX IF NOT EXISTS idx_users_openid ON users(openid)
  `);
  db.run(`
    CREATE INDEX IF NOT EXISTS idx_wechat_tickets_ticket ON wechat_tickets(ticket)
  `);

  saveDb(db);
}

function saveDb(db) {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

module.exports = { getDb, saveDb };
