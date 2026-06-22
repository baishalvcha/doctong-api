/**
 * 微信小程序 AI 开发模式 - Skill 端点
 * 用于小程序 app.json 中 agent.skills 配置指向
 * 遵循微信 AI 开发模式的 Skill 协议
 */

const express = require('express');
const router = express.Router();

/**
 * GET /api/v1/agent/skills/manifest
 * Skill 清单（微信 AI 开发模式需要的发现端点）
 * 返回已注册 Skill 的列表和元数据
 */
/**
 * GET /api/v1/agent/skills/manifest
 * Skill清单（微信AI开发模式发现端点）
 */
router.get('/skills/manifest', (req, res) => {
  res.json({
    version: '1.0.0',
    skills: [
      {
        id: 'chat',
        name: '唠一唠',
        description: 'AI对话聊天，唠出生产力',
        version: '1.0.0',
        endpoints: { chat: '/api/v1/chat/send' }
      },
      {
        id: 'gov',
        name: '公务员/网格员',
        description: '公文写作、政策学习、面试辅导',
        version: '1.0.0',
        endpoints: { chat: '/api/v1/chat/send' }
      },
      {
        id: 'med',
        name: '医考',
        description: '医学考试、临床诊疗指南查询',
        version: '1.0.0',
        endpoints: { chat: '/api/v1/chat/send' }
      },
      {
        id: 'edu',
        name: '高报/教师',
        description: '高考志愿填报、院校分数线查询',
        version: '1.0.0',
        endpoints: { chat: '/api/v1/chat/send' }
      },
      {
        id: 'knowledge',
        name: '智库',
        description: '垂直领域知识检索、文档问答',
        version: '1.0.0',
        endpoints: { chat: '/api/v1/chat/send' }
      },
      {
        id: 'practice',
        name: '陪练',
        description: 'AI模拟练习、场景对话训练',
        version: '1.0.0',
        endpoints: { chat: '/api/v1/chat/send' }
      },
      {
        id: 'efficiency',
        name: '效率',
        description: '快捷指令、AI写作、办公辅助',
        version: '1.0.0',
        endpoints: { chat: '/api/v1/chat/send' }
      },
      {
        id: 'pipeline-query',
        name: '产线运行状态查询',
        description: '查询产线状态、Agent健康、系统资源',
        version: '1.0.0',
        endpoints: {
          status: '/api/v1/agent/skills/pipeline-query/status',
          agent: '/api/v1/agent/skills/pipeline-query/agent',
          resources: '/api/v1/agent/skills/pipeline-query/resources'
        }
      }
    ]
  });
});;

/**
 * GET /api/v1/agent/health
 * AI 开发模式连通性检查
 */
router.get('/health', (req, res) => {
  res.json({
    code: 0,
    data: {
      status: 'ok',
      mode: 'ai-development',
      skills: 2,
      timestamp: new Date().toISOString(),
    },
    message: 'AI Development Mode Ready',
  });
});

/**
 * POST /api/v1/agent/skills/pipeline-query/status
 * 查询产线状态（Skill 接口示例）
 */
router.post('/skills/pipeline-query/status', (req, res) => {
  res.json({
    code: 0,
    data: {
      pipeline: 'v5.1',
      status: 'idle',
      lastRun: null,
      agents: 7,
    },
  });
});

/**
 * POST /api/v1/agent/skills/pipeline-query/agent
 * 查询 Agent 健康状态
 */
router.post('/skills/pipeline-query/agent', (req, res) => {
  res.json({
    code: 0,
    data: {
      agents: [
        { name: 'orchestrator', status: 'online' },
        { name: 'tony', status: 'online' },
        { name: 'dingdang', status: 'online' },
        { name: 'niugong', status: 'online' },
        { name: 'Xiaopang', status: 'online' },
      ],
    },
  });
});

/**
 * POST /api/v1/agent/skills/pipeline-query/resources
 * 查询系统资源
 */
router.post('/skills/pipeline-query/resources', (req, res) => {
  res.json({
    code: 0,
    data: {
      cpu: { usage: 12.5, cores: 8 },
      memory: { total: '16GB', used: '8.2GB', usagePct: 51.3 },
      disk: { total: '256GB', used: '128GB', usagePct: 50.0 },
    },
  });
});

module.exports = router;
