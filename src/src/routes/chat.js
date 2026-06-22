/**
 * 对话路由
 * - GET  /api/v1/chat/init — 动态欢迎词
 * - POST /api/v1/chat/send — 发送消息（预留）
 */
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');

/**
 * 时间段判定
 */
function getTimePeriod() {
  const now = new Date();
  const hour = now.getHours();
  const day = now.getDay();
  const isWeekend = day === 0 || day === 6;

  if (isWeekend) return 'weekend';
  if (hour < 6) return 'night';
  if (hour < 12) return 'morning';
  if (hour < 14) return 'afternoon';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

/**
 * 加载欢迎词 JSON
 */
function loadWelcomeMessages() {
  const filePath = path.join(global.__dataDir || path.join(__dirname, '..', '..', 'data'), 'welcome_messages.json');
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('[chat/init] load welcome messages failed:', err.message);
    return null;
  }
}

/**
 * GET /api/v1/chat/init
 * 根据场景+时间段返回动态欢迎词
 * Query: ?scene=general
 * Response: { code: 0, data: { welcome, scene, period, timestamp } }
 */
router.get('/init', (req, res) => {
  try {
    const scene = req.query.scene || 'general';
    const period = getTimePeriod();
    const messages = loadWelcomeMessages();

    let welcome = '你好！我是嘟可唠，今天想唠点啥？'; // default fallback

    if (messages) {
      // 优先：scene + period 精确匹配
      const sceneMsgs = messages[scene];
      if (sceneMsgs) {
        if (sceneMsgs[period]) {
          welcome = sceneMsgs[period];
        } else {
          welcome = sceneMsgs['default'] || welcome;
        }
      } else {
        // fallback: general + period
        const generalMsgs = messages['general'];
        if (generalMsgs) {
          if (generalMsgs[period]) {
            welcome = generalMsgs[period];
          } else {
            welcome = generalMsgs['default'] || welcome;
          }
        }
      }
    }

    res.json({
      code: 0,
      data: {
        welcome,
        scene,
        period,
        timestamp: new Date().toISOString(),
        version: '1.1.0',
      },
    });
  } catch (err) {
    console.error('[chat/init] error:', err);
    res.status(500).json({
      code: 500,
      data: {
        welcome: '你好！我是嘟可唠，今天想唠点啥？',
        scene: req.query.scene || 'general',
        period: getTimePeriod(),
      },
    });
  }
});

/**
 * POST /api/v1/chat/send
 * 发送对话消息（预留，待 v1.1+ 接入 LLM）
 */
router.post('/send', (req, res) => {
  res.json({
    code: 0,
    data: {
      reply: '对话功能开发中，敬请期待。',
      timestamp: new Date().toISOString(),
    },
  });
});

module.exports = router;
