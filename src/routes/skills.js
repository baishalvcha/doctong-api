/**
 * 技能 (Skill) 路由
 * - GET    /api/v1/skills        — 获取已安装 Skill 列表（官方预装 + 商户共建）
 * - GET    /api/v1/skills/search — 搜索 Skill 仓库
 * - POST   /api/v1/skills/install — 用户安装 Skill（预留 MVP 注册）
 *
 * 数据来源：
 *   - 官方预装 Skill: /opt/doclao-api/data/official-skills.json
 *   - 商户共建 Skill: skills 表（预留）
 */
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');

/**
 * 加载官方预装 Skill 列表
 */
function loadOfficialSkills() {
  var filePath = path.join(global.__dataDir || path.join(__dirname, '..', '..', 'data'), 'official-skills.json');
  try {
    var raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('[skills] load official failed:', err.message);
    return [];
  }
}

/**
 * 从数据库加载商户共建 Skill
 */
function loadMerchantSkills(db) {
  if (!db) return [];
  try {
    var stmt = db.prepare('SELECT id, name, description, category, icon, version, status, permissions, approved_at FROM skills WHERE category = ? AND status = ?');
    stmt.bind(['merchant', 'active']);
    var results = [];
    while (stmt.step()) {
      var row = stmt.getAsObject();
      try {
        row.permissions = JSON.parse(row.permissions || '["chat"]');
      } catch (e) {
        row.permissions = ['chat'];
      }
      results.push(row);
    }
    stmt.free();
    return results;
  } catch (err) {
    console.error('[skills] load merchant failed:', err.message);
    return [];
  }
}

/**
 * GET /api/v1/skills
 * 返回所有 Skill 列表（官方 + 商户）
 */
router.get('/', function (req, res) {
  try {
    var official = loadOfficialSkills();
    var merchant = [];

    try {
      var db = require('../services/database').getDB();
      merchant = loadMerchantSkills(db);
    } catch (e) {
      // DB not ready
    }

    var allSkills = official.concat(merchant);
    res.json({ code: 0, data: allSkills });
  } catch (err) {
    console.error('[skills] list error:', err);
    res.status(500).json({ code: 500, message: '获取技能列表失败' });
  }
});

/**
 * GET /api/v1/skills/search
 * 搜索 Skill 仓库
 * Query: keyword, page(1), page_size(20)
 */
router.get('/search', function (req, res) {
  try {
    var keyword = (req.query.keyword || '').trim().toLowerCase();
    var page = parseInt(req.query.page, 10) || 1;
    var pageSize = parseInt(req.query.page_size, 10) || 20;

    if (page < 1) page = 1;
    if (pageSize < 1) pageSize = 20;
    if (pageSize > 100) pageSize = 100;

    var official = loadOfficialSkills();
    var merchant = [];

    try {
      var db = require('../services/database').getDB();
      merchant = loadMerchantSkills(db);
    } catch (e) {
      // ignore
    }

    var allSkills = official.concat(merchant);

    // Filter
    var filtered = allSkills;
    if (keyword) {
      filtered = allSkills.filter(function (skill) {
        return (skill.name && skill.name.toLowerCase().indexOf(keyword) !== -1)
          || (skill.description && skill.description.toLowerCase().indexOf(keyword) !== -1)
          || (skill.id && skill.id.toLowerCase().indexOf(keyword) !== -1);
      });
    }

    var total = filtered.length;
    var totalPages = Math.ceil(total / pageSize);
    var start = (page - 1) * pageSize;
    var items = filtered.slice(start, start + pageSize);

    res.json({
      code: 0,
      data: {
        items: items,
        total: total,
        page: page,
        page_size: pageSize,
        total_pages: totalPages
      }
    });
  } catch (err) {
    console.error('[skills] search error:', err);
    res.status(500).json({ code: 500, message: '搜索技能失败' });
  }
});

/**
 * POST /api/v1/skills/install
 * Agent 安装 Skill（预留）
 * Body: { user_id, skill_id }
 */
router.post('/install', function (req, res) {
  try {
    var userId = req.body && req.body.user_id;
    var skillId = req.body && req.body.skill_id;

    if (!userId || !skillId) {
      return res.status(400).json({ code: 400, message: '缺少必填参数 user_id 和 skill_id' });
    }

    // Check skill exists
    var official = loadOfficialSkills();
    var skill = null;
    for (var i = 0; i < official.length; i++) {
      if (official[i].id === skillId) {
        skill = official[i];
        break;
      }
    }

    if (!skill) {
      try {
        var db = require('../services/database').getDB();
        var merchant = loadMerchantSkills(db);
        for (var j = 0; j < merchant.length; j++) {
          if (merchant[j].id === skillId) {
            skill = merchant[j];
            break;
          }
        }
      } catch (e) { /* ignore */ }
    }

    if (!skill) {
      return res.status(404).json({ code: 404, message: '技能不存在: ' + skillId });
    }

    console.log('[skills] install: user=' + userId + ' skill=' + skillId + ' name=' + skill.name);

    res.json({
      code: 0,
      data: {
        user_id: userId,
        skill_id: skillId,
        skill_name: skill.name,
        status: 'installed',
        installed_at: new Date().toISOString()
      },
      message: '技能安装成功'
    });
  } catch (err) {
    console.error('[skills] install error:', err);
    res.status(500).json({ code: 500, message: '安装技能失败' });
  }
});

module.exports = router;
