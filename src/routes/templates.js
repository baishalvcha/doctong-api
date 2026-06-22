/**
 * 提示词模板管理路由
 * 路由前缀：/api/v1/templates
 */
const express = require('express');
const crypto = require('crypto');
const router = express.Router();

const { getDB, saveDB, generateUUID } = require('../services/database');
const { requireAuth, optionalAuth } = require('../middleware/auth');

/**
 * 生成内容哈希 (MD5)
 */
function contentHash(content) {
  return crypto.createHash('md5').update(content.trim()).digest('hex');
}

/**
 * 从请求中获取用户ID（优先JWT，其次query/body参数）
 */
function getUserId(req) {
  // 优先 query/body 参数，其次 JWT
  const directUid = req.query.user_id || req.body.user_id || null;
  if (directUid) return directUid;
  if (req.user && req.user.sub) return req.user.sub;
  return "default_user";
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
 * GET /api/v1/templates - 获取用户的所有模板
 * Query: user_id (可选, 默认从JWT获取), keyword (可选, 模糊搜索title+content), page, page_size
 */
router.get('/', optionalAuth, (req, res) => {
  try {
    const user_id = getUserId(req);
    const { keyword } = req.query;
    if (!user_id) {
      return res.status(400).json({ code: 400, message: 'user_id is required' });
    }

    const { page, page_size, offset } = parsePagination(req.query);
    const DB = getDB();

    let countSql = 'SELECT COUNT(*) AS total FROM prompt_templates WHERE user_id = ?';
    let dataSql = 'SELECT * FROM prompt_templates WHERE user_id = ?';
    const params = [user_id];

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
    console.error('[Templates] GET / error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * POST /api/v1/templates - 新增模板
 * Body: { user_id?, title, content, source_msg_id?, tags? }
 */
router.post('/', optionalAuth, (req, res) => {
  try {
    const user_id = getUserId(req);
    const { title, content, source_msg_id, tags } = req.body;
    if (!user_id || !content) {
      return res.status(400).json({ code: 400, message: 'user_id and content are required' });
    }

    const DB = getDB();
    const id = generateUUID();
    const hash = contentHash(content);
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

    DB.run(
      'INSERT INTO prompt_templates (id, user_id, title, content, content_hash, source_msg_id, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, user_id, title || '', content, hash, source_msg_id || '', tags || '[]', now, now]
    );
    saveDB();

    // 查询返回完整的记录
    const stmt = DB.prepare('SELECT * FROM prompt_templates WHERE id = ?');
    stmt.bind([id]);
    let record = null;
    if (stmt.step()) {
      record = stmt.getAsObject();
    }
    stmt.free();

    res.status(201).json({ code: 0, data: record, message: 'Template created' });
  } catch (err) {
    console.error('[Templates] POST / error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * PUT /api/v1/templates/:id - 编辑模板
 * Body: { title?, content?, tags? }
 */
router.put('/:id', optionalAuth, (req, res) => {
  try {
    const DB = getDB();
    const { title, content, tags } = req.body;

    // 检查记录是否存在
    const checkStmt = DB.prepare('SELECT id FROM prompt_templates WHERE id = ?');
    checkStmt.bind([req.params.id]);
    let exists = false;
    if (checkStmt.step()) exists = true;
    checkStmt.free();

    if (!exists) {
      return res.status(404).json({ code: 404, message: 'Template not found' });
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
    if (tags !== undefined) {
      updates.push('tags = ?');
      params.push(tags);
    }

    if (updates.length === 0) {
      return res.status(400).json({ code: 400, message: 'No fields to update' });
    }

    updates.push("updated_at = datetime('now')");
    params.push(req.params.id);

    DB.run(`UPDATE prompt_templates SET ${updates.join(', ')} WHERE id = ?`, params);
    saveDB();

    // 返回更新后的记录
    const stmt = DB.prepare('SELECT * FROM prompt_templates WHERE id = ?');
    stmt.bind([req.params.id]);
    let record = null;
    if (stmt.step()) {
      record = stmt.getAsObject();
    }
    stmt.free();

    res.json({ code: 0, data: record, message: 'Template updated' });
  } catch (err) {
    console.error('[Templates] PUT /:id error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * DELETE /api/v1/templates/:id - 删除单个模板
 */
router.delete('/:id', optionalAuth, (req, res) => {
  try {
    const DB = getDB();
    const stmt = DB.prepare('SELECT id FROM prompt_templates WHERE id = ?');
    stmt.bind([req.params.id]);
    let exists = false;
    if (stmt.step()) exists = true;
    stmt.free();

    if (!exists) {
      return res.status(404).json({ code: 404, message: 'Template not found' });
    }

    DB.run('DELETE FROM prompt_templates WHERE id = ?', [req.params.id]);
    saveDB();
    res.json({ code: 0, data: null, message: 'Template deleted' });
  } catch (err) {
    console.error('[Templates] DELETE /:id error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

module.exports = router;
