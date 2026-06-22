/**
 * 数据库服务 — 基于 sql.js (SQLite)
 * 用户表、会话表管理
 */
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'doclao.db');

let db = null;

/**
 * 初始化数据库连接与表结构
 */
async function initDB() {
  const SQL = await initSqlJs();

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  // 启用 WAL 模式
  db.run('PRAGMA journal_mode=WAL;');

  // 用户表
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      openid TEXT UNIQUE,
      nickname TEXT NOT NULL DEFAULT '用户',
      avatar_url TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user',
      is_guest INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 用户会话记录表
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      scene TEXT NOT NULL DEFAULT 'general',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  // 数据校验记录表
  db.run(`
    CREATE TABLE IF NOT EXISTS data_validation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      item_name TEXT,
      validation_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      result TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // RAG namespace 记录表
  db.run(`
    CREATE TABLE IF NOT EXISTS rag_namespaces (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      namespace TEXT NOT NULL UNIQUE,
      scene TEXT NOT NULL,
      description TEXT,
      doc_count INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // 插入默认 namespace 记录（如果不存在）
  const defaultNamespaces = [
    ['general', 'general', '通用对话知识'],
    ['gongwu', 'gov', '公务员/网格员政策公文'],
    ['yikao', 'med', '医考考试题库与指南'],
    ['gaokao', 'edu', '高考录取数据与政策'],
    ['teacher', 'edu', '教师课件与职称'],
    ['caishui', 'efficiency', '财税法规与案例'],
    ['fawu', 'efficiency', '法律条文'],
    ['hainan', 'efficiency', '海南定制游资料'],
  ];

  const insertNamespace = db.prepare(
    'INSERT OR IGNORE INTO rag_namespaces (namespace, scene, description) VALUES (?, ?, ?)'
  );
  for (const [ns, scene, desc] of defaultNamespaces) {
    insertNamespace.run([ns, scene, desc]);
  }
  insertNamespace.free();

  saveDB();
  console.log(`📦 Database initialized at ${DB_PATH}`);
  return db;
}

/**
 * 保存数据库到磁盘
 */
function saveDB() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

/**
 * 获取数据库实例
 */
function getDB() {
  if (!db) throw new Error('Database not initialized. Call initDB() first.');
  return db;
}

/**
 * 生成 UUID
 */
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

// ── User operations ──

/**
 * 创建或查找微信用户
 */
async function findOrCreateWechatUser(openid, nickname, avatarUrl) {
  const DB = getDB();

  // 查找已有用户
  const stmt = DB.prepare('SELECT * FROM users WHERE openid = ?');
  stmt.bind([openid]);
  let user = null;
  if (stmt.step()) {
    user = stmt.getAsObject();
  }
  stmt.free();

  if (user) {
    // 更新登录时间
    DB.run('UPDATE users SET last_login_at = datetime(\'now\'), updated_at = datetime(\'now\') WHERE id = ?', [user.id]);
    saveDB();
    return user;
  }

  // 创建新用户
  const id = generateUUID();
  DB.run(
    'INSERT INTO users (id, openid, nickname, avatar_url, role, is_guest) VALUES (?, ?, ?, ?, \'user\', 0)',
    [id, openid, nickname || '微信用户', avatarUrl || '']
  );
  saveDB();
  return { id, openid, nickname: nickname || '微信用户', avatar_url: avatarUrl || '', role: 'user', is_guest: 0 };
}

/**
 * 创建访客用户
 */
async function createGuestUser() {
  const DB = getDB();
  const id = generateUUID();
  const nickname = '访客_' + id.slice(0, 8);
  DB.run(
    'INSERT INTO users (id, nickname, role, is_guest) VALUES (?, ?, \'guest\', 1)',
    [id, nickname]
  );
  saveDB();
  return { id, nickname, avatar_url: '', role: 'guest', is_guest: 1 };
}

/**
 * 根据用户ID查找用户
 */
function findUserById(id) {
  const DB = getDB();
  const stmt = DB.prepare('SELECT * FROM users WHERE id = ?');
  stmt.bind([id]);
  let user = null;
  if (stmt.step()) {
    user = stmt.getAsObject();
  }
  stmt.free();
  return user;
}

/**
 * 更新用户信息
 */
function updateUser(id, updates) {
  const DB = getDB();
  const fields = [];
  const values = [];
  for (const [key, val] of Object.entries(updates)) {
    if (['nickname', 'avatar_url', 'role'].includes(key)) {
      fields.push(`${key} = ?`);
      values.push(val);
    }
  }
  if (fields.length === 0) return null;
  values.push(id);
  DB.run(`UPDATE users SET ${fields.join(', ')}, updated_at = datetime('now') WHERE id = ?`, values);
  saveDB();
  return findUserById(id);
}

// ── Session operations ──

/**
 * 创建或更新会话
 */
function upsertSession(userId, scene) {
  const DB = getDB();
  const id = generateUUID();
  DB.run(
    'INSERT INTO sessions (id, user_id, scene) VALUES (?, ?, ?)',
    [id, userId, scene]
  );
  saveDB();
  return { id, userId, scene };
}

module.exports = { initDB, getDB, saveDB, generateUUID, findOrCreateWechatUser, createGuestUser, findUserById, updateUser, upsertSession };
