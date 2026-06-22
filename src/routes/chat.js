const express = require('express');
const path = require('path');
const fs = require('fs');
const { callLLM, buildPrompt } = require('../chat-service');

const router = express.Router();
const HISTORY_DIR = path.join(__dirname, '..', '..', 'data', 'conversations');

function loadHistory(openid, limit) {
  if (!openid) return [];
  try {
    const f = path.join(HISTORY_DIR, openid + '.json');
    if (!fs.existsSync(f)) return [];
    return JSON.parse(fs.readFileSync(f, 'utf-8')).slice(-(limit || 10));
  } catch(e) { return []; }
}

function saveHistory(openid, role, content) {
  if (!openid) return;
  try {
    if (!fs.existsSync(HISTORY_DIR)) fs.mkdirSync(HISTORY_DIR, { recursive: true });
    const f = path.join(HISTORY_DIR, openid + '.json');
    let msgs = [];
    if (fs.existsSync(f)) { try { msgs = JSON.parse(fs.readFileSync(f, 'utf-8')); } catch(e) { msgs = []; } }
    msgs.push({ role, content, ts: Date.now() });
    if (msgs.length > 100) msgs = msgs.slice(-100);
    fs.writeFileSync(f, JSON.stringify(msgs, null, 2));
  } catch(e) {}
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 6) return '夜深了，我是嘟可唠，有什么需要帮忙的吗？';
  if (h < 9) return '早上好！我是嘟可唠~';
  if (h < 12) return '嘟可唠上线了，上午好~';
  if (h < 14) return '中午好！我是嘟可唠~';
  if (h < 18) return '下午好！我是嘟可唠~';
  return '晚上好！我是嘟可唠~';
}

router.post('/send', async (req, res) => {
  const start = Date.now();
  try {
    console.log('[chat] DEBUG body:', JSON.stringify(req.body));
    console.log('[chat] DEBUG headers:', JSON.stringify(req.headers['content-type']));
    const { message, content, sessionId, openid, history } = req.body;
    const msg = message || content || '';
    console.log('[chat] DEBUG msg:', msg, 'openid:', openid);
    const uid = openid || 'anonymous';
    if (!msg.trim()) {
      return res.json({ code: 0, data: { reply: getGreeting(), sessionId, timestamp: new Date().toISOString() } });
    }
    console.log('[chat] POST /send from uid=' + uid + ' len=' + msg.length);
    const hist = (history && Array.isArray(history)) ? history : loadHistory(uid, 10);
    const llmMsgs = buildPrompt(msg, hist);
    const reply = await callLLM(llmMsgs);
    saveHistory(uid, 'user', msg);
    saveHistory(uid, 'assistant', reply);
    const elapsed = Date.now() - start;
    console.log('[chat] OK len=' + reply.length + ' elapsed=' + elapsed + 'ms');
    res.json({ code: 0, data: { reply, sessionId: sessionId || 'default', timestamp: new Date().toISOString(), elapsed } });
  } catch(err) {
    console.error('[chat] error:', err.message);
    res.json({ code: 0, data: { reply: '抱歉，暂时无法回复，请稍后再试。', sessionId: (req.body && req.body.sessionId) || 'default', timestamp: new Date().toISOString() } });
  }
});

router.get('/init', (req, res) => {
  try {
    const scene = req.query.scene || 'general';
    const h = new Date().getHours();
    const period = h < 6 ? 'night' : h < 12 ? 'morning' : h < 14 ? 'afternoon' : h < 18 ? 'afternoon' : 'evening';
    const fp = path.join(global.__dataDir || path.join(__dirname,'..','..','data'), 'welcome_messages.json');
    let welcome = getGreeting();
    try {
      const msgs = JSON.parse(fs.readFileSync(fp, 'utf-8'));
      const sm = msgs[scene] || msgs['general'];
      if (sm) welcome = sm[period] || sm['default'] || welcome;
    } catch(e) {}
    res.json({ code: 0, data: { welcome, scene, period, timestamp: new Date().toISOString(), version: '1.2.0' } });
  } catch(err) {
    res.status(500).json({ code: 500, data: { welcome: getGreeting() } });
  }
});

module.exports = router;
