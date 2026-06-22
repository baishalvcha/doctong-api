/**
 * RAG 三层两层架构 — 统一查询路由
 *
 * 架构:
 *   触 发 层         用户对话
 *   场 景 路 由 层    intent_classifier 前置 (LLM分类 + 关键词兜底)
 *   结 构 化 层       PostgreSQL (精确数据：分数/位次/院校代码)
 *   非 结 构 化 层    LightRAG (namespace 分场景隔离)
 *
 * 接口:
 *   POST /api/v1/query — 统一查询入口
 *   GET  /api/v1/query/namespaces — 列出所有 namespace
 *   GET  /api/v1/query/scene/:scene — 按场景查询
 */
const express = require('express');
const router = express.Router();
const { optionalAuth } = require('../middleware/auth');
const { getDB } = require('../services/database');

// ── 场景 → namespace 映射 ──
const SCENE_NAMESPACE_MAP = {
  general: 'general',
  chat: 'general',
  gov: 'gongwu',
  gongwu: 'gongwu',
  med: 'yikao',
  yikao: 'yikao',
  edu: 'gaokao',
  gaokao: 'gaokao',
  teacher: 'teacher',
  caishui: 'caishui',
  fawu: 'fawu',
  hainan: 'hainan',
};

const SUPPORTED_DOMAINS = ['gaokao', 'gongwu', 'yikao', 'general', 'teacher', 'caishui', 'fawu', 'hainan'];

// ── Structured query handlers ──

/**
 * 高报结构化查询（PostgreSQL / SQLite 模拟）
 */
function queryGaokaoStructured(params) {
  const { keyword, score, province, year } = params;
  let DB;
  try { DB = getDB(); } catch { return { found: false, source: '结构化(PostgreSQL)', data: null, message: '数据库未就绪' }; }

  // 检查是否有 gaokao 数据表
  const tables = DB.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='gaokao_scores'");
  if (tables.length === 0 || !tables[0].values || tables[0].values.length === 0) {
    return { found: false, source: '结构化(PostgreSQL)', data: null, message: '高报数据尚未导入' };
  }

  let sql = 'SELECT * FROM gaokao_scores WHERE 1=1';
  const binds = [];

  if (keyword) { sql += ' AND (school_name LIKE ? OR major_name LIKE ?)'; binds.push(`%${keyword}%`, `%${keyword}%`); }
  if (score) { sql += ' AND min_score <= ?'; binds.push(score); }
  if (province) { sql += ' AND province = ?'; binds.push(province); }
  if (year) { sql += ' AND year = ?'; binds.push(year); }
  sql += ' LIMIT 20';

  const stmt = DB.prepare(sql);
  stmt.bind(binds);
  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();

  return { found: results.length > 0, source: '结构化数据(gaokao)', data: results, count: results.length };
}

// ── Intent classifier ──

/**
 * 查询意图分类器
 * 当前实现：关键词兜底 + 场景映射
 * 后续可升级为 LLM 分类
 */
function classifyIntent(query, scene) {
  if (!query || typeof query !== 'string') {
    return { domain: scene || 'general', structured: false };
  }

  const q = query.toLowerCase();

  // 高报领域关键词
  const gaokaoKeywords = ['分数', '录取', '位次', '院校', '大学', '专业', '高考', '志愿', '投档', '批次', '代码', '分数线'];
  if (gaokaoKeywords.some(k => q.includes(k))) {
    return { domain: 'gaokao', structured: true };
  }

  // 公务员/网格员
  const gongwuKeywords = ['公文', '政策', '申论', '行测', '面试', '公务员', '网格员', '行政'];
  if (gongwuKeywords.some(k => q.includes(k))) {
    return { domain: 'gongwu', structured: false };
  }

  // 医考
  const yikaoKeywords = ['医学', '医考', '临床', '诊断', '疾病', '手术', '药物', '考试', '执业医师', '护士'];
  if (yikaoKeywords.some(k => q.includes(k))) {
    return { domain: 'yikao', structured: false };
  }

  // 财税
  const caishuiKeywords = ['财税', '税务', '发票', '报税', '会计', '审计', '税法'];
  if (caishuiKeywords.some(k => q.includes(k))) {
    return { domain: 'caishui', structured: false };
  }

  // 法务
  const fawuKeywords = ['法律', '法规', '合同', '诉讼', '律师', '法务', '条文'];
  if (fawuKeywords.some(k => q.includes(k))) {
    return { domain: 'fawu', structured: false };
  }

  // 如果场景有明确映射，优先使用
  const mapped = scene ? SCENE_NAMESPACE_MAP[scene] || 'general' : 'general';
  return { domain: mapped, structured: false };
}

// ── Route handlers ──

/**
 * POST /api/v1/query
 * 统一查询入口
 * Body: { query, scene, structuredOnly, unstructuredOnly }
 */
router.post('/', optionalAuth, async (req, res) => {
  try {
    const { query, scene } = req.body;

    if (!query || typeof query !== 'string') {
      return res.status(400).json({ code: 400, message: '缺少查询参数 query' });
    }

    // Step 1: Intent classification
    const intent = classifyIntent(query, scene);

    // Step 2: Route to structured query
    let structuredResult = null;
    if (intent.structured && intent.domain === 'gaokao') {
      structuredResult = queryGaokaoStructured({
        keyword: query,
        score: parseInt(req.body.score) || null,
        province: req.body.province || null,
        year: req.body.year || null,
      });
    }

    // Step 3: Route to unstructured (LightRAG)
    // 实际调用 LightRAG API，这里预留接口
    const namespace = SCENE_NAMESPACE_MAP[intent.domain] || 'general';

    // LightRAG 查询（模拟/预留）
    let ragResult = null;
    if (req.body.structuredOnly !== true) {
      try {
        const LIGHTRAG_URL = process.env.LIGHTRAG_URL;
        if (LIGHTRAG_URL) {
          const axios = require('axios');
          const ragRes = await axios.post(`${LIGHTRAG_URL}/query`, {
            query,
            mode: 'hybrid',
            namespace,
            top_k: 5,
          }, { timeout: 15000 });
          ragResult = { found: true, source: 'LightRAG(non-structured)', data: ragRes.data, namespace };
        } else {
          // LightRAG not configured: return fallback
          ragResult = { found: false, source: 'LightRAG(non-structured)', data: null, message: 'LightRAG 服务尚未接入', namespace };
        }
      } catch (ragErr) {
        console.warn('[query] LightRAG error:', ragErr.message);
        ragResult = { found: false, source: 'LightRAG(non-structured)', data: null, message: '向量检索服务暂不可用', namespace };
      }
    }

    // Step 4: RAG 未命中自动记录 + LLM 回补机制（预留）
    const bothEmpty = (!structuredResult || !structuredResult.found) && (!ragResult || !ragResult.found);
    if (bothEmpty) {
      // 记录未命中日志
      const DB = getDB();
      DB.run(
        'INSERT INTO data_validation_logs (source, item_name, validation_type, status, result) VALUES (?, ?, ?, ?, ?)',
        ['query_routing', query.substring(0, 200), 'rag_miss', 'pending', JSON.stringify({ intent, domain: intent.domain, scene })]
      );
      if (typeof DB.saveDB === 'function') {
        // 检查是否有 saveDB 方法
      }
    }

    // Step 5: 组装响应
    res.json({
      code: 0,
      data: {
        query,
        intent: {
          domain: intent.domain,
          structured: intent.structured,
          namespace,
        },
        results: {
          structured: structuredResult,
          unstructured: ragResult,
        },
        fallback: bothEmpty
          ? `抱歉，关于"${query.substring(0, 50)}"的查询暂未找到结果。已记录此查询，后续将完善相关知识。`
          : null,
      },
    });
  } catch (err) {
    console.error('[query] error:', err);
    res.status(500).json({ code: 500, message: '查询失败' });
  }
});

/**
 * GET /api/v1/query/namespaces
 * 列出所有 RAG namespaces
 */
router.get('/namespaces', (req, res) => {
  try {
    const DB = getDB();
    const stmt = DB.prepare('SELECT * FROM rag_namespaces ORDER BY scene, namespace');
    const results = [];
    while (stmt.step()) {
      results.push(stmt.getAsObject());
    }
    stmt.free();

    res.json({ code: 0, data: { namespaces: results } });
  } catch (err) {
    console.error('[query/namespaces] error:', err);
    res.status(500).json({ code: 500, message: '获取 namespace 列表失败' });
  }
});

/**
 * GET /api/v1/query/scene/:scene
 * 按场景查询
 */
router.get('/scene/:scene', (req, res) => {
  const scene = req.params.scene;
  const namespace = SCENE_NAMESPACE_MAP[scene] || null;

  res.json({
    code: 0,
    data: {
      scene,
      namespace,
      available: !!namespace,
      supportedDomains: SUPPORTED_DOMAINS,
    },
  });
});

module.exports = router;
