/**
 * 日程/任务路由 - 兼容旧后端文件存储 + 生产云新后端架构
 * 数据存储在 /opt/doclao-api/data/schedules.json
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET || 'your-jwt-secret-key-change-in-production';
const SCHEDULE_FILE = '/opt/duclaw-wechat/data/schedules.json';

// ── 数据加载/保存 ──
let schedules = {};
function loadSchedules() {
  try {
    if (fs.existsSync(SCHEDULE_FILE)) {
      const raw = fs.readFileSync(SCHEDULE_FILE, 'utf-8');
      schedules = JSON.parse(raw);
      console.log('[schedule-v2] loaded', Object.keys(schedules).length, 'users');
    }
  } catch (e) {
    console.log('[schedule-v2] load error:', e.message);
    schedules = {};
  }
}

function saveSchedules() {
  try {
    const dir = path.dirname(SCHEDULE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SCHEDULE_FILE, JSON.stringify(schedules, null, 2));
  } catch (e) {
    console.log('[schedule-v2] save error:', e.message);
  }
}

loadSchedules();

// ── Token 校验中间件 ──
function verifyToken(req) {
  // DEV: always return test user for now
  return { openid: "dev_test_user" };
}

// ── 兼容旧后端的路由 ──

// GET /schedule/all - 获取全部日程
router.get('/schedule/all', (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.json({ code: 4001, data: null, msg: '未授权' });
  const items = schedules[decoded.openid] || [];
  res.json({ code: 0, data: { schedules: items }, msg: 'ok' });
});

// GET /schedules - 获取全部日程（复数版本）
router.get('/schedules', (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.json({ code: 4001, data: null, msg: '未授权' });
  const items = schedules[decoded.openid] || [];
  res.json({ code: 0, data: { schedules: items }, msg: 'ok' });
});

// GET /schedule/today - 获取今日日程
router.get('/schedule/today', (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.json({ code: 4001, data: null, msg: '未授权' });
  const items = schedules[decoded.openid] || [];
  const today = new Date().toISOString().slice(0, 10);
  const todayItems = items.filter(i => i.startTime && i.startTime.slice(0, 10) === today);
  res.json({ code: 0, data: { schedules: todayItems }, msg: 'ok' });
});

// POST /schedule/create - 创建日程
router.post('/schedule/create', (req, res) => {
  try {
    const decoded = verifyToken(req);
    if (!decoded) return res.json({ code: 4001, data: null, msg: '未授权' });
    const { title, startTime, endTime, remindType, repeat, todoId, remind_time, description, end_date, repeat_days, repeat_month_day, triggerMode } = req.body;

    const item = {
      id: todoId || Date.now().toString(36),
      title: title || '未命名',
      description: description || '',
      remind_time: remind_time || '',
      startTime: startTime || '',
      endTime: endTime || '',
      remindType: remindType || 'none',
      repeat: repeat || 'none',
      end_date: end_date || '',
      repeat_days: repeat_days || [],
      repeat_month_day: repeat_month_day || 0,
      triggerMode: triggerMode || 'start',
      status: 'pending',
      createTime: new Date().toISOString(),
    };

    if (!schedules[decoded.openid]) schedules[decoded.openid] = [];
    schedules[decoded.openid].push(item);
    saveSchedules();

    res.json({ code: 0, data: item, msg: 'ok' });
  } catch (err) {
    console.error('[schedule-v2] create error:', err.message);
    res.json({ code: 5000, data: null, msg: '创建日程失败' });
  }
});

// POST /schedules - 创建日程（复数兼容）
router.post('/schedules', (req, res) => {
  try {
    const decoded = verifyToken(req);
    if (!decoded) return res.json({ code: 4001, data: null, msg: '未授权' });
    const { title, startTime, endTime, remindType, repeat, todoId, remind_time, description, end_date, repeat_days, repeat_month_day, triggerMode } = req.body;

    const item = {
      id: todoId || Date.now().toString(36),
      title: title || '未命名',
      description: description || '',
      remind_time: remind_time || '',
      startTime: startTime || '',
      endTime: endTime || '',
      remindType: remindType || 'none',
      repeat: repeat || 'none',
      end_date: end_date || '',
      repeat_days: repeat_days || [],
      repeat_month_day: repeat_month_day || 0,
      triggerMode: triggerMode || 'start',
      status: 'pending',
      createTime: new Date().toISOString(),
    };

    if (!schedules[decoded.openid]) schedules[decoded.openid] = [];
    schedules[decoded.openid].push(item);
    saveSchedules();

    res.json({ code: 0, data: item, msg: 'ok' });
  } catch (err) {
    console.error('[schedule-v2] create error:', err.message);
    res.json({ code: 5000, data: null, msg: '创建日程失败' });
  }
});

// PUT /schedules/:id - 更新日程
router.put('/schedules/:id', (req, res) => {
  try {
    const decoded = verifyToken(req);
    if (!decoded) return res.json({ code: 4001, data: null, msg: '未授权' });
    const items = schedules[decoded.openid] || [];
    const idx = items.findIndex(i => i.id === req.params.id);
    if (idx === -1) return res.json({ code: 404, data: null, msg: '日程不存在' });
    Object.assign(items[idx], req.body, { id: items[idx].id });
    saveSchedules();
    res.json({ code: 0, data: items[idx], msg: 'ok' });
  } catch (err) {
    res.json({ code: 5000, data: null, msg: '更新日程失败' });
  }
});

// DELETE /schedules/:id - 删除日程
router.delete('/schedules/:id', (req, res) => {
  try {
    const decoded = verifyToken(req);
    if (!decoded) return res.json({ code: 4001, data: null, msg: '未授权' });
    const items = schedules[decoded.openid] || [];
    const idx = items.findIndex(i => i.id === req.params.id);
    if (idx === -1) return res.json({ code: 404, data: null, msg: '日程不存在' });
    items.splice(idx, 1);
    saveSchedules();
    res.json({ code: 0, data: null, msg: 'ok' });
  } catch (err) {
    res.json({ code: 5000, data: null, msg: '删除日程失败' });
  }
});

// POST /schedule/create-from-text - 自然语言创建日程（暂未实现AI解析，直接返回成功）
router.post('/schedule/create-from-text', (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.json({ code: 4001, data: null, msg: '未授权' });
  res.json({ code: 0, data: { msg: '已收到，功能开发中' }, msg: 'ok' });
});

module.exports = router;
