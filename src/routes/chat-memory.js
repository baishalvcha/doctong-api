/**
 * 聊天消息记忆管理路由
 * 路由前缀：/api/v1/chat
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
 * POST /api/v1/chat/message/:id/save-memory - 保存消息为记忆
 * Body: { user_id (optional, defaults to message owner's user), title? }
 */
router.post('/message/:id/save-memory', (req, res) => {
  try {
    const DB = getDB();
    const messageId = req.params.id;

    // 查找消息
    const msgStmt = DB.prepare('SELECT * FROM messages WHERE id = ?');
    msgStmt.bind([messageId]);
    let message = null;
    if (msgStmt.step()) {
      message = msgStmt.getAsObject();
    }
    msgStmt.free();

    if (!message) {
      return res.status(404).json({ code: 404, message: 'Message not found' });
    }

    // 获取 session 以找到 user_id
    let userId = req.body.user_id;
    if (!userId) {
      const sessStmt = DB.prepare('SELECT user_id FROM sessions WHERE id = ?');
      sessStmt.bind([message.session_id]);
      if (sessStmt.step()) {
        userId = sessStmt.getAsObject().user_id;
      }
      sessStmt.free();
    }

    if (!userId) {
      return res.status(400).json({ code: 400, message: 'Unable to determine user_id' });
    }

    // 检查是否已经保存为记忆
    const hash = contentHash(message.content);
    const dupStmt = DB.prepare('SELECT id FROM memories WHERE content_hash = ? AND user_id = ?');
    dupStmt.bind([hash, userId]);
    let existingMemory = null;
    if (dupStmt.step()) {
      existingMemory = dupStmt.getAsObject();
    }
    dupStmt.free();

    if (existingMemory) {
      // 已存在，返回已有记录
      const memStmt = DB.prepare('SELECT * FROM memories WHERE id = ?');
      memStmt.bind([existingMemory.id]);
      let record = null;
      if (memStmt.step()) {
        record = memStmt.getAsObject();
      }
      memStmt.free();

      // 标记消息已保存
      DB.run("UPDATE messages SET is_saved = 1 WHERE id = ?", [messageId]);
      saveDB();

      return res.json({ code: 0, data: record, message: 'Memory already exists' });
    }

    // 创建新记忆
    const id = generateUUID();
    const memoType = message.role === 'user' ? 'user' : 'agent';
    const title = req.body.title || ('消息记忆 - ' + new Date().toISOString().slice(0, 10));
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

    DB.run(
      'INSERT INTO memories (id, user_id, title, content, content_hash, type, source_msg_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, userId, title, message.content, hash, memoType, messageId, now, now]
    );

    // 标记消息已保存
    DB.run("UPDATE messages SET is_saved = 1 WHERE id = ?", [messageId]);
    saveDB();

    const memStmt = DB.prepare('SELECT * FROM memories WHERE id = ?');
    memStmt.bind([id]);
    let record = null;
    if (memStmt.step()) {
      record = memStmt.getAsObject();
    }
    memStmt.free();

    res.status(201).json({ code: 0, data: record, message: 'Memory saved' });
  } catch (err) {
    console.error('[ChatMemory] POST save-memory error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * DELETE /api/v1/chat/message/:id/save-memory - 取消保存记忆
 */
router.delete('/message/:id/save-memory', (req, res) => {
  try {
    const DB = getDB();
    const messageId = req.params.id;

    // 查找关联的记忆
    const memStmt = DB.prepare('SELECT id FROM memories WHERE source_msg_id = ?');
    memStmt.bind([messageId]);
    const memoryIds = [];
    while (memStmt.step()) {
      memoryIds.push(memStmt.getAsObject().id);
    }
    memStmt.free();

    if (memoryIds.length > 0) {
      const placeholders = memoryIds.map(() => '?').join(',');
      DB.run(`DELETE FROM memories WHERE id IN (${placeholders})`, memoryIds);
    }

    // 取消标记消息
    DB.run("UPDATE messages SET is_saved = 0 WHERE id = ?", [messageId]);
    saveDB();

    res.json({
      code: 0,
      data: { deleted_memories: memoryIds.length },
      message: memoryIds.length > 0 ? 'Memories unsaved' : 'No memories to delete',
    });
  } catch (err) {
    console.error('[ChatMemory] DELETE save-memory error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

/**
 * GET /api/v1/chat/message/:id/save-status - 获取消息保存状态
 */
router.get('/message/:id/save-status', (req, res) => {
  try {
    const DB = getDB();
    const messageId = req.params.id;

    // 获取消息
    const msgStmt = DB.prepare('SELECT id, is_saved FROM messages WHERE id = ?');
    msgStmt.bind([messageId]);
    let message = null;
    if (msgStmt.step()) {
      message = msgStmt.getAsObject();
    }
    msgStmt.free();

    if (!message) {
      return res.status(404).json({ code: 404, message: 'Message not found' });
    }

    // 查找关联的记忆
    const memStmt = DB.prepare('SELECT id, title, content, type, created_at FROM memories WHERE source_msg_id = ?');
    memStmt.bind([messageId]);
    const memories = [];
    while (memStmt.step()) {
      memories.push(memStmt.getAsObject());
    }
    memStmt.free();

    res.json({
      code: 0,
      data: {
        message_id: messageId,
        is_saved: message.is_saved === 1,
        memories: memories,
        memory_count: memories.length,
      },
      message: 'ok',
    });
  } catch (err) {
    console.error('[ChatMemory] GET save-status error:', err.message);
    res.status(500).json({ code: 500, message: err.message || 'Internal server error' });
  }
});

module.exports = router;
