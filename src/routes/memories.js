/**
 * 记忆管理路由
 * 路由前缀：/api/v1/memories
 */
const express = require('express');
const crypto = require('crypto');
const router = express.Router();

const { getDB, saveDB, generateUUID } = require('../services/database');

/**
 * 生成内容哈希 (MD5)
 */
function contentHash(content) {
  return crypto.createHash('md5').update(content.trim()).digest('hex');
}

/**
 * 校验分页参数
 */
function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const page_size = Math.min(100, Math.max(1, parseInt(query.page_size, 10) || 20));
  const offset = (page - 1) * page_size;
  return { page, page_size, offset };
}

/**
 * GET /api/v1/memories - 获取用户的所有记忆
 * Query: user_id (必填), keyword (可选), type (可选: user/agent), page, page_size
 */
router.get('/', (req, res) => {
  try {
    const { user_id, keyword, type } = req.query;
    if (!user_id) {
      return res.status(400).json({ code: 400, message: 'user_id is required' });
    }

    const { page, page_size, offset } = parsePagination(req.query);
    const DB = getDB();

    let countSql = 'SELECT COUNT(*) AS total FROM memories WHERE user_id = ?';
    let dataSql = 'SELECT * FROM memories WHERE user_id = ?';
    const params = [user_id];

    if (type && ['user', 'agent'].includes(type)) {
      countSql += ' AND type = ?';
      dataSql += ' AND type = ?';
      params.push(type);
    }

    if (keyword && keyword.trim()) {
      const like = '%' + keyword.trim() + '%';
      countSql += ' AND (title LIKE ? OR content LIKE ?)';
      dataSql += ' AND (title LIKE ? OR content LIKE ?)';
      params.push(like, like);
    }

    dataSql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';

    // 查总数
    const countStmt = DB.prepare(countSql);
    countStmt.bind(params);
    let total = 0;
    if (countStmt.step()) {
      total = countStmt.getAsObject().total;
    }
    countStmt.free();

    // 查数据
    const dataStmt = DB.prepare(dataSql);
    dataStmt.bind([...params, page_size, offset]);
    const items = [];
    while (dataStmt.step()) {
      items.push(dataStmt.getAsObject());
    }
    dataStmt.free();

    res.json({
      code: 0,
      data: {
        items,
        total,
        page,
        page_size,
        total_pages: Math.ceil(total / page_size) || 1,
      },
      message: 'ok',
    });
  } catch (err) {
    console.error('[Memories] GET / error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * POST /api/v1/memories - 新增记忆
 * Body: { user_id, title, content, type?, source_msg_id?, tags? }
 */
router.post('/', (req, res) => {
  try {
    const { user_id, title, content, type, source_msg_id, tags } = req.body;
    if (!user_id || !content) {
      return res.status(400).json({ code: 400, message: 'user_id and content are required' });
    }

    const memoType = ['user', 'agent'].includes(type) ? type : 'agent';
    const DB = getDB();
    const id = generateUUID();
    const hash = contentHash(content);
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

    DB.run(
      'INSERT INTO memories (id, user_id, title, content, content_hash, type, source_msg_id, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, user_id, title || '', content, hash, memoType, source_msg_id || '', tags || '[]', now, now]
    );
    saveDB();

    const stmt = DB.prepare('SELECT * FROM memories WHERE id = ?');
    stmt.bind([id]);
    let record = null;
    if (stmt.step()) {
      record = stmt.getAsObject();
    }
    stmt.free();

    res.status(201).json({ code: 0, data: record, message: 'Memory created' });
  } catch (err) {
    console.error('[Memories] POST / error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * GET /api/v1/memories/duplicates - 查询重复记忆
 * Query: user_id
 */
router.get('/duplicates', (req, res) => {
  try {
    const { user_id } = req.query;
    if (!user_id) {
      return res.status(400).json({ code: 400, message: 'user_id is required' });
    }

    const DB = getDB();
    const stmt = DB.prepare(`
      SELECT content_hash, COUNT(*) AS cnt, GROUP_CONCAT(id) AS ids
      FROM memories
      WHERE user_id = ?
      GROUP BY content_hash
      HAVING cnt > 1
      ORDER BY cnt DESC
    `);
    stmt.bind([user_id]);
    const duplicates = [];
    while (stmt.step()) {
      duplicates.push(stmt.getAsObject());
    }
    stmt.free();

    res.json({ code: 0, data: duplicates, message: 'ok' });
  } catch (err) {
    console.error('[Memories] GET /duplicates error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * POST /api/v1/memories/batch - 批量导入
 * Body: { user_id, items: [{ title, content }] }
 */
router.post('/batch', (req, res) => {
  try {
    const { user_id, items } = req.body;
    if (!user_id || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ code: 400, message: 'user_id and items[] are required' });
    }

    const DB = getDB();
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const insertStmt = DB.prepare(
      'INSERT INTO memories (id, user_id, title, content, content_hash, type, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    const results = [];
    for (const item of items) {
      const id = generateUUID();
      const hash = contentHash(item.content);
      insertStmt.run([id, user_id, item.title || '', item.content, hash, 'agent', '[]', now, now]);
      results.push({ id, title: item.title || '', content: item.content });
    }
    insertStmt.free();
    saveDB();

    res.status(201).json({
      code: 0,
      data: { count: results.length, items: results },
      message: `${results.length} memories imported`,
    });
  } catch (err) {
    console.error('[Memories] POST /batch error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * POST /api/v1/memories/batch-delete - 批量删除
 * Body: { ids: string[] }
 */
router.post('/batch-delete', (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ code: 400, message: 'ids[] is required' });
    }

    const DB = getDB();
    const placeholders = ids.map(() => '?').join(',');
    DB.run(`DELETE FROM memories WHERE id IN (${placeholders})`, ids);
    saveDB();

    res.json({ code: 0, data: { deleted: ids.length }, message: 'ok' });
  } catch (err) {
    console.error('[Memories] POST /batch-delete error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * GET /api/v1/memories/:id - 获取单个记忆
 */
router.get('/:id', (req, res) => {
  try {
    const DB = getDB();
    const stmt = DB.prepare('SELECT * FROM memories WHERE id = ?');
    stmt.bind([req.params.id]);
    let record = null;
    if (stmt.step()) {
      record = stmt.getAsObject();
    }
    stmt.free();

    if (!record) {
      return res.status(404).json({ code: 404, message: 'Memory not found' });
    }
    res.json({ code: 0, data: record, message: 'ok' });
  } catch (err) {
    console.error('[Memories] GET /:id error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * PUT /api/v1/memories/:id - 编辑记忆
 * Body: { title?, content?, type?, tags? }
 */
router.put('/:id', (req, res) => {
  try {
    const DB = getDB();
    const { title, content, type, tags } = req.body;

    const checkStmt = DB.prepare('SELECT id FROM memories WHERE id = ?');
    checkStmt.bind([req.params.id]);
    let exists = false;
    if (checkStmt.step()) exists = true;
    checkStmt.free();

    if (!exists) {
      return res.status(404).json({ code: 404, message: 'Memory not found' });
    }

    const updates = [];
    const params = [];

    if (title !== undefined) {
      updates.push('title = ?');
      params.push(title);
    }
    if (content !== undefined) {
      updates.push('content = ?');
      updates.push('content_hash = ?');
      params.push(content, contentHash(content));
    }
    if (type !== undefined && ['user', 'agent'].includes(type)) {
      updates.push('type = ?');
      params.push(type);
    }
    if (tags !== undefined) {
      updates.push('tags = ?');
      params.push(tags);
    }

    if (updates.length === 0) {
      return res.status(400).json({ code: 400, message: 'No fields to update' });
    }

    updates.push("updated_at = datetime('now')");
    params.push(req.params.id);

    DB.run(`UPDATE memories SET ${updates.join(', ')} WHERE id = ?`, params);
    saveDB();

    const stmt = DB.prepare('SELECT * FROM memories WHERE id = ?');
    stmt.bind([req.params.id]);
    let record = null;
    if (stmt.step()) {
      record = stmt.getAsObject();
    }
    stmt.free();

    res.json({ code: 0, data: record, message: 'Memory updated' });
  } catch (err) {
    console.error('[Memories] PUT /:id error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * DELETE /api/v1/memories/:id - 删除记忆
 */
router.delete('/:id', (req, res) => {
  try {
    const DB = getDB();
    const stmt = DB.prepare('SELECT id FROM memories WHERE id = ?');
    stmt.bind([req.params.id]);
    let exists = false;
    if (stmt.step()) exists = true;
    stmt.free();

    if (!exists) {
      return res.status(404).json({ code: 404, message: 'Memory not found' });
    }

    DB.run('DELETE FROM memories WHERE id = ?', [req.params.id]);
    saveDB();
    res.json({ code: 0, data: null, message: 'Memory deleted' });
  } catch (err) {
    console.error('[Memories] DELETE /:id error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

module.exports = router;
