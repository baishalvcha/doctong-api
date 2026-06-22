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

  // ── v1.1 新增表 (迁移) ──

  // 消息表（对话历史）
  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      metadata TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    )
  `);
  db.run('CREATE INDEX IF NOT EXISTS idx_messages_session_id ON messages(session_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at)');

  // -- v1.2 is_saved column for messages --
  try {
    db.run("ALTER TABLE messages ADD COLUMN is_saved INTEGER NOT NULL DEFAULT 0;");
  } catch(e) {
    // Column may already exist, ignore
  }

  // -- v1.2 prompt_templates table --
  db.run(`
    CREATE TABLE IF NOT EXISTS prompt_templates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      content_hash TEXT NOT NULL DEFAULT '',
      source_msg_id TEXT DEFAULT '',
      tags TEXT DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  db.run('CREATE INDEX IF NOT EXISTS idx_prompt_templates_user_id ON prompt_templates(user_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_prompt_templates_content_hash ON prompt_templates(content_hash)');
  db.run('CREATE INDEX IF NOT EXISTS idx_prompt_templates_created_at ON prompt_templates(created_at)');

  // -- v1.2 memories table --
  db.run(`
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      content_hash TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'agent' CHECK(type IN ('user', 'agent')),
      source_msg_id TEXT DEFAULT '',
      tags TEXT DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  db.run('CREATE INDEX IF NOT EXISTS idx_memories_user_id ON memories(user_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_memories_content_hash ON memories(content_hash)');
  db.run('CREATE INDEX IF NOT EXISTS idx_memories_created_at ON memories(created_at)');


  // RAG 文档索引表
  db.run(`
    CREATE TABLE IF NOT EXISTS rag_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      namespace TEXT NOT NULL,
      doc_id TEXT NOT NULL,
      title TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual', 'upload', 'crawl', 'feishu')),
      content_type TEXT DEFAULT 'text',
      content_hash TEXT DEFAULT '',
      chunk_count INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'indexed', 'failed')),
      error_msg TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (namespace) REFERENCES rag_namespaces(namespace) ON DELETE CASCADE
    )
  `);
  db.run('CREATE INDEX IF NOT EXISTS idx_rag_documents_namespace ON rag_documents(namespace)');
  db.run('CREATE INDEX IF NOT EXISTS idx_rag_documents_status ON rag_documents(status)');
  db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_rag_documents_ns_hash ON rag_documents(namespace, content_hash)');

  // RAG 查询日志表
  db.run(`
    CREATE TABLE IF NOT EXISTS rag_query_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      namespace TEXT NOT NULL,
      query_text TEXT NOT NULL,
      intent TEXT DEFAULT '',
      hit_count INTEGER DEFAULT 0,
      latency_ms INTEGER DEFAULT 0,
      confidence REAL DEFAULT 0.0,
      response_mode TEXT NOT NULL DEFAULT 'rag' CHECK(response_mode IN ('rag', 'llm_fallback', 'combined')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  db.run('CREATE INDEX IF NOT EXISTS idx_rag_query_logs_namespace ON rag_query_logs(namespace)');
  db.run('CREATE INDEX IF NOT EXISTS idx_rag_query_logs_created_at ON rag_query_logs(created_at)');

  // 人工兜底队列
  db.run(`
    CREATE TABLE IF NOT EXISTS data_review_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      log_id INTEGER,
      data_payload TEXT NOT NULL,
      issue_type TEXT NOT NULL CHECK(issue_type IN ('abnormal', 'conflict', 'missing', 'llm_low_score')),
      issue_detail TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'rejected', 'fixed')),
      reviewer TEXT DEFAULT '',
      review_comment TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (log_id) REFERENCES data_validation_logs(id) ON DELETE SET NULL
    )
  `);
  db.run('CREATE INDEX IF NOT EXISTS idx_data_review_status ON data_review_queue(status)');

  // 用户操作日志
  db.run(`
    CREATE TABLE IF NOT EXISTS user_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      action TEXT NOT NULL,
      detail TEXT DEFAULT '{}',
      ip_address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )
  `);
  db.run('CREATE INDEX IF NOT EXISTS idx_user_activity_user ON user_activity_logs(user_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_user_activity_created_at ON user_activity_logs(created_at)');

  // 会话表新增字段迁移（如有旧表）
  // 应用额外索引
  db.run('CREATE INDEX IF NOT EXISTS idx_users_openid ON users(openid)');
  db.run('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)');
  db.run('CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_sessions_scene ON sessions(scene)');
  db.run('CREATE INDEX IF NOT EXISTS idx_sessions_updated_at ON sessions(updated_at)');

  db.run('CREATE INDEX IF NOT EXISTS idx_sessions_user_scene ON sessions(user_id, scene)');
  db.run('CREATE INDEX IF NOT EXISTS idx_rag_namespaces_scene ON rag_namespaces(scene)');

  // -- v1.3 skills table --
  db.run(`
    CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      category TEXT NOT NULL DEFAULT 'official' CHECK(category IN ('official', 'merchant')),
      icon TEXT DEFAULT 'default',
      version TEXT DEFAULT '1.0.0',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
      permissions TEXT DEFAULT '["chat"]',
      approved_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  db.run('CREATE INDEX IF NOT EXISTS idx_skills_category ON skills(category)');
  db.run('CREATE INDEX IF NOT EXISTS idx_skills_status ON skills(status)');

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