/**
 * Demo 预设对话路由
 * - GET /api/v1/demo/conversation — 返回预设对话
 * Query: ?scene=general （可选的场景参数）
 */
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');

/**
 * 加载 Demo 对话数据
 */
function loadDemoConversations() {
  const filePath = path.join(global.__dataDir || path.join(__dirname, '..', '..', 'data'), 'demo_conversations.json');
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('[demo/conversation] load failed:', err.message);
    return null;
  }
}

/**
 * GET /api/v1/demo/conversation
 * 返回指定场景的预设对话
 * 前端快速体验 Demo 弹窗使用
 * 返回格式：{ code: 0, data: { scene, name, description, messages: [...] } }
 */
router.get('/conversation', (req, res) => {
  try {
    const scene = req.query.scene || 'general';
    const conversations = loadDemoConversations();

    if (!conversations) {
      return res.json({
        code: 0,
        data: {
          scene,
          name: '唠一唠',
          description: '通用AI对话体验',
          messages: [
            { role: 'ai', text: '你好！我是嘟可唠，今天想唠点啥？' },
            { role: 'user', text: '帮我介绍一下嘟可唠' },
            { role: 'ai', text: '嘟可唠是码泓科技推出的AI唠嗑助手，支持对话问答、知识检索、场景陪练等功能。登录后体验完整功能！' },
          ],
        },
      });
    }

    const conv = conversations[scene];
    if (!conv) {
      // fallback to general
      return res.json({
        code: 0,
        data: {
          scene,
          name: conversations.general?.name || '唠一唠',
          description: conversations.general?.description || '通用AI对话体验',
          messages: conversations.general?.messages || [],
        },
      });
    }

    res.json({
      code: 0,
      data: {
        scene,
        name: conv.name,
        description: conv.description,
        messages: conv.messages,
      },
    });
  } catch (err) {
    console.error('[demo/conversation] error:', err);
    res.status(500).json({ code: 500, message: '获取预设对话失败' });
  }
});

module.exports = router;
