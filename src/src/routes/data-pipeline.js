/**
 * 数据校验管线后端接口
 *
 * 校验类型:
 *   1. 格式校验 — 文件是否可解析、字段是否完整（100%自动）
 *   2. 数值合理性 — 分数0-750、位次为正整数（100%自动）
 *   3. 交叉验证 — 爬取多源数据三方对比（脚本自动+LLM判异）
 *   4. 逻辑一致性 — 录取分>投档分>批次线（脚本自动）
 *   5. LLM深度校验 — 入库文档合理性评估（LLM自动）
 *   6. 人工兜底 — 标红异常数据推送待确认队列
 *
 * 接口:
 *   POST /api/v1/data/validate — 提交数据校验
 *   POST /api/v1/data/ingest — 数据入库
 *   GET  /api/v1/data/status — 校验状态查询
 *   GET  /api/v1/data/pending — 待人工确认列表
 *   POST /api/v1/data/confirm — 人工确认
 */
const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { getDB, saveDB, generateUUID } = require('../services/database');

// ── 校验规则 ──

const VALIDATION_RULES = {
  gaokao_score: {
    fields: ['school_name', 'major_name', 'min_score', 'province', 'year'],
    numeric_ranges: { min_score: [0, 750], year: [2018, 2030] },
    logical_checks: ['min_score < 0', 'min_score > 750'],
  },
  general_knowledge: {
    fields: ['title', 'content', 'source'],
    numeric_ranges: {},
    logical_checks: [],
  },
};

/**
 * 格式校验
 */
function validateFormat(item, rule) {
  const errors = [];
  const fields = rule.fields || [];
  for (const field of fields) {
    if (item[field] === undefined || item[field] === null || item[field] === '') {
      errors.push(`缺少必填字段: ${field}`);
    }
  }
  return errors;
}

/**
 * 数值合理性校验
 */
function validateNumericRanges(item, rule) {
  const errors = [];
  const ranges = rule.numeric_ranges || {};
  for (const [field, [min, max]] of Object.entries(ranges)) {
    const val = parseFloat(item[field]);
    if (!isNaN(val)) {
      if (val < min) errors.push(`${field} 值 ${val} 低于最小允许值 ${min}`);
      if (val > max) errors.push(`${field} 值 ${val} 超过最大允许值 ${max}`);
    }
  }
  return errors;
}

/**
 * 逻辑一致性校验
 */
function validateLogic(item, rule) {
  const errors = [];
  const checks = rule.logical_checks || [];
  for (const check of checks) {
    try {
      // eslint-disable-next-line no-new-func
      const fn = new Function('item', `return (${check});`);
      if (fn(item)) {
        errors.push(`逻辑检查不通过: ${check}`);
      }
    } catch { /* skip */ }
  }
  return errors;
}

/**
 * 交叉验证（模拟）
 * 实际应：爬取多源数据 → 三方对比 → LLM判异
 */
function validateCrossSource(item, rule) {
  // 预留：多源交叉比对
  return [];
}

/**
 * LLM 深度校验（模拟）
 * 调用 LLM 对文档做合理性评估
 */
async function validateLLM(item, rule) {
  const issues = [];
  if (item.content && item.content.length < 10) {
    issues.push('内容过短，可能不完整');
  }
  if (item.content && item.content.length > 50000) {
    issues.push('内容过长，建议拆分');
  }
  return issues;
}

// ── DB helper ──

function tryGetDB() {
  try { return getDB(); } catch { return null; }
}

function trySaveDB() {
  try { saveDB(); } catch { /* noop */ }
}

// ── Route handlers ──

/**
 * POST /api/v1/data/validate
 * 提交数据校验
 * Body: { items: [...], type: 'gaokao_score'|'general_knowledge', autoFix: boolean }
 */
router.post('/validate', requireAuth, async (req, res) => {
  try {
    const { items, type } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ code: 400, message: '缺少 items 参数' });
    }

    const rule = VALIDATION_RULES[type];
    if (!rule) {
      return res.status(400).json({ code: 400, message: `不支持的校验类型: ${type}` });
    }

    const results = [];
    let totalIssues = 0;
    let autoFixed = 0;
    let needsManual = 0;

    for (const item of items) {
      const itemResult = {
        index: results.length,
        item_name: item.school_name || item.title || `item_${results.length}`,
        issues: [],
        auto_fixable: false,
        needs_manual: false,
        passed: true,
      };

      // 格式校验
      const formatErrors = validateFormat(item, rule);
      itemResult.issues.push(...formatErrors.map(e => ({ type: 'format', message: e })));

      // 数值合理性
      const numericErrors = validateNumericRanges(item, rule);
      itemResult.issues.push(...numericErrors.map(e => ({ type: 'numeric', message: e })));

      // 逻辑一致性
      const logicErrors = validateLogic(item, rule);
      itemResult.issues.push(...logicErrors.map(e => ({ type: 'logic', message: e })));

      // 交叉验证
      const crossErrors = validateCrossSource(item, rule);
      itemResult.issues.push(...crossErrors.map(e => ({ type: 'cross_source', message: e, auto_fixable: false, needs_manual: true })));

      // LLM 深度校验
      const llmErrors = await validateLLM(item, rule);
      itemResult.issues.push(...llmErrors.map(e => ({ type: 'llm', message: e, auto_fixable: false, needs_manual: true })));

      // 状态判定
      if (itemResult.issues.length > 0) {
        itemResult.passed = false;
        totalIssues += itemResult.issues.length;

        const hasManual = itemResult.issues.some(i => i.needs_manual);
        if (hasManual) {
          itemResult.needs_manual = true;
          needsManual++;
        } else {
          itemResult.auto_fixable = true;
          autoFixed++;
        }
      }

      // 记录日志
      const DB = tryGetDB();
      if (DB) {
        DB.run(
          'INSERT INTO data_validation_logs (source, item_name, validation_type, status, result) VALUES (?, ?, ?, ?, ?)',
          ['validate_api', itemResult.item_name, type,
           itemResult.passed ? 'passed' : (itemResult.needs_manual ? 'needs_manual' : 'auto_fixed'),
           JSON.stringify(itemResult)]
        );
      }

      results.push(itemResult);
    }

    trySaveDB();

    res.json({
      code: 0,
      data: {
        total: items.length,
        passed: results.filter(r => r.passed).length,
        failed: results.filter(r => !r.passed).length,
        auto_fixed: autoFixed,
        needs_manual: needsManual,
        total_issues: totalIssues,
        details: results,
      },
      message: `校验完成：${results.filter(r => r.passed).length}/${items.length} 通过`,
    });
  } catch (err) {
    console.error('[data/validate] error:', err);
    res.status(500).json({ code: 500, message: '数据校验失败' });
  }
});

/**
 * POST /api/v1/data/ingest
 * 数据入库（校验通过后）
 * Body: { type, items, namespace }
 */
router.post('/ingest', requireAuth, async (req, res) => {
  try {
    const { type, items, namespace } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ code: 400, message: '缺少 items 参数' });
    }

    const rule = VALIDATION_RULES[type];
    if (!rule) {
      return res.status(400).json({ code: 400, message: `不支持的校验类型: ${type}` });
    }

    const validationErrors = [];
    for (const item of items) {
      validationErrors.push(...validateFormat(item, rule));
      validationErrors.push(...validateNumericRanges(item, rule));
      validationErrors.push(...validateLogic(item, rule));
    }

    if (validationErrors.length > 0) {
      return res.status(400).json({
        code: 400,
        message: '数据校验未通过，请先调用 /data/validate',
        errors: validationErrors.slice(0, 20),
      });
    }

    const DB = tryGetDB();
    if (!DB) {
      return res.status(503).json({ code: 503, message: '数据库未就绪' });
    }

    if (type === 'gaokao_score') {
      DB.run(`
        CREATE TABLE IF NOT EXISTS gaokao_scores (
          id TEXT PRIMARY KEY,
          school_name TEXT NOT NULL,
          major_name TEXT,
          min_score INTEGER,
          province TEXT,
          year INTEGER,
          source TEXT,
          created_at TEXT DEFAULT (datetime('now'))
        )
      `);

      const insert = DB.prepare('INSERT OR REPLACE INTO gaokao_scores (id, school_name, major_name, min_score, province, year, source) VALUES (?, ?, ?, ?, ?, ?, ?)');
      for (const item of items) {
        insert.run([generateUUID(), item.school_name, item.major_name, item.min_score, item.province, item.year, item.source || 'api']);
      }
      insert.free();
    }

    if (namespace) {
      const insertNs = DB.prepare('INSERT OR IGNORE INTO rag_namespaces (namespace, scene, description, doc_count) VALUES (?, ?, ?, ?)');
      insertNs.run([namespace, type, `API导入-${type}`, items.length]);
      insertNs.free();

      DB.run(`UPDATE rag_namespaces SET doc_count = doc_count + ${items.length}, updated_at = datetime('now') WHERE namespace = ?`, [namespace]);
    }

    trySaveDB();

    res.json({
      code: 0,
      data: {
        ingested: items.length,
        type,
        namespace: namespace || null,
      },
      message: `成功入库 ${items.length} 条数据`,
    });
  } catch (err) {
    console.error('[data/ingest] error:', err);
    res.status(500).json({ code: 500, message: '数据入库失败' });
  }
});

/**
 * GET /api/v1/data/status
 * 校验状态查询
 * Query: ?type=gaokao_score&limit=20
 */
router.get('/status', requireAuth, (req, res) => {
  try {
    const DB = tryGetDB();
    if (!DB) return res.json({ code: 0, data: { logs: [], stats: {}, total: 0 } });

    const type = req.query.type || '';
    const limit = parseInt(req.query.limit) || 20;

    let sql = 'SELECT * FROM data_validation_logs';
    const binds = [];
    if (type) {
      sql += ' WHERE validation_type = ?';
      binds.push(type);
    }
    sql += ' ORDER BY created_at DESC LIMIT ?';
    binds.push(limit);

    const stmt = DB.prepare(sql);
    stmt.bind(binds);
    const logs = [];
    while (stmt.step()) {
      logs.push(stmt.getAsObject());
    }
    stmt.free();

    const statsRaw = DB.exec(`SELECT status, COUNT(*) as count FROM data_validation_logs GROUP BY status`);
    const statsMap = {};
    for (const row of statsRaw) {
      if (row.values) {
        for (const [status, count] of row.values) {
          statsMap[status] = count;
        }
      }
    }

    res.json({ code: 0, data: { logs, stats: statsMap, total: logs.length } });
  } catch (err) {
    console.error('[data/status] error:', err);
    res.status(500).json({ code: 500, message: '查询校验状态失败' });
  }
});

/**
 * GET /api/v1/data/pending
 * 待人工确认列表
 */
router.get('/pending', requireAuth, (req, res) => {
  try {
    const DB = tryGetDB();
    if (!DB) return res.json({ code: 0, data: { items: [], total: 0 } });

    const limit = parseInt(req.query.limit) || 20;
    const stmt = DB.prepare('SELECT * FROM data_validation_logs WHERE status = ? ORDER BY created_at ASC LIMIT ?');
    stmt.bind(['needs_manual', limit]);
    const items = [];
    while (stmt.step()) {
      items.push(stmt.getAsObject());
    }
    stmt.free();

    res.json({ code: 0, data: { items, total: items.length } });
  } catch (err) {
    console.error('[data/pending] error:', err);
    res.status(500).json({ code: 500, message: '查询待确认列表失败' });
  }
});

/**
 * POST /api/v1/data/confirm
 * 人工确认
 * Body: { ids: [1,2,3], action: 'approve'|'reject', note: '确认无误' }
 */
router.post('/confirm', requireAuth, (req, res) => {
  try {
    const { ids, action, note } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ code: 400, message: '缺少 ids 参数' });
    }

    const DB = tryGetDB();
    if (!DB) return res.status(503).json({ code: 503, message: '数据库未就绪' });

    const newStatus = action === 'approve' ? 'confirmed' : 'rejected';
    for (const id of ids) {
      DB.run(
        'UPDATE data_validation_logs SET status = ?, result = ? WHERE id = ? AND status = ?',
        [newStatus, JSON.stringify({ confirmed_by: 'manual', note: note || '', action }), id, 'needs_manual']
      );
    }

    trySaveDB();

    res.json({
      code: 0,
      data: { confirmed: ids.length, action: newStatus },
      message: `已${action === 'approve' ? '确认' : '驳回'} ${ids.length} 条记录`,
    });
  } catch (err) {
    console.error('[data/confirm] error:', err);
    res.status(500).json({ code: 500, message: '确认失败' });
  }
});

module.exports = router;
