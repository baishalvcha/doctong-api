/**
 * 场景列表路由
 * - GET /api/v1/scenes — 返回所有场景
 * - GET /api/v1/scenes/:id — 返回单个场景详情
 */
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');

/**
 * 加载场景数据
 */
function loadScenes() {
  const filePath = path.join(global.__dataDir || path.join(__dirname, '..', '..', 'data'), 'scenes.json');
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('[scenes] load failed:', err.message);
    return null;
  }
}

/**
 * GET /api/v1/scenes
 * 返回所有场景列表
 * 前端期望格式: Array<{id, title, name, description, icon}>
 * 兼容 { scenes: [...] } 包裹格式
 */
router.get('/', (req, res) => {
  try {
    const scenes = loadScenes();
    if (!scenes) {
      return res.status(500).json({ code: 500, message: '场景数据加载失败' });
    }

    // 前端 mahong.tech/main.js 期望 formats: array | { scenes: [] } | { data: [] }
    const format = req.query.format || 'array';
    if (format === 'wrapped') {
      return res.json({ code: 0, data: { scenes } });
    }

    res.json({ code: 0, data: scenes });
  } catch (err) {
    console.error('[scenes] error:', err);
    res.status(500).json({ code: 500, message: '获取场景列表失败' });
  }
});

/**
 * GET /api/v1/scenes/:id
 * 返回单个场景详情
 */
router.get('/:id', (req, res) => {
  try {
    const scenes = loadScenes();
    if (!scenes) {
      return res.status(500).json({ code: 500, message: '场景数据加载失败' });
    }
    const scene = scenes.find(s => s.id === req.params.id);
    if (!scene) {
      return res.status(404).json({ code: 404, message: '场景不存在' });
    }
    res.json({ code: 0, data: scene });
  } catch (err) {
    console.error('[scenes/:id] error:', err);
    res.status(500).json({ code: 500, message: '获取场景详情失败' });
  }
});

module.exports = router;
