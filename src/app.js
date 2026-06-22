require("dotenv").config({ path: "/opt/doctong-api/.env" });
const fs = require("fs");
fs.writeFileSync("/tmp/dotenv_debug.txt", "JWT_SECRET in app.js: " + (process.env.JWT_SECRET || "(undefined)") + "\\nNODE_ENV: " + (process.env.NODE_ENV || "(undefined)"));
const express = require('express');
const cors = require('cors');
const path = require('path');

// ── Route modules ──
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const chatRoutes = require('./routes/chat');
const sceneRoutes = require('./routes/scenes');
const skillRoutes = require('./routes/skills');
const demoRoutes = require('./routes/demo');
const queryRoutes = require('./routes/query');
const dataPipelineRoutes = require('./routes/data-pipeline');
const agentSkillRoutes = require('./routes/agent-skill');
const templateRoutes = require('./routes/templates');
const memoryRoutes = require('./routes/memories');
const chatMemoryRoutes = require('./routes/chat-memory');
const policyRouter = require("./routes/policy");

const app = express();
const PORT = process.env.PORT || 19002;
const API_PREFIX = process.env.API_PREFIX || '/api/v1';
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'https://mahong.tech';

// ── CORS (SG-003: remove localhost, only production domains) ──
app.use(cors({
  origin: [
    CORS_ORIGIN,
    'https://dukelao.mahong.tech',
    'https://cp.mahong.tech',
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// ── Body parser (SG-010: reduce from 10mb to 1mb for chat app) ──
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ── JSON static data directory ──
global.__dataDir = path.join(__dirname, '..', 'data');

// ── Health check ──
app.get(`${API_PREFIX}/health`, (req, res) => {
  res.json({
    code: 0,
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: '1.1.0',
    },
    message: 'Service is running',
  });
});

// ── Mount routes ──
// ── Compat middleware: strip /api/duclaw/ prefix for wechat miniprogram ──
// ── Compat middleware: strip /api/duclaw/ prefix for wechat miniprogram ──
// Schedule routes go to /api/ (direct match), others go to /api/v1/
app.use((req, res, next) => {
  if (req.path.startsWith('/api/doctong/')) {
    req.url = req.url.replace('/api/doctong/', '/api/v1/');
  }
  next();
});

app.use((req, res, next) => {
  if (req.path.startsWith('/api/duclaw/')) {
    // Schedule routes (legacy): /api/duclaw/schedule/* -> /api/schedule/*
    if (req.path.startsWith('/api/duclaw/schedule') || req.path.startsWith('/api/duclaw/schedules')) {
      req.url = req.url.replace('/api/duclaw/', '/api/');
    } else {
      // New v1 routes: /api/duclaw/* -> /api/v1/*
      req.url = req.url.replace('/api/duclaw/', '/api/v1/');
    }
  }
  next();
});

app.use(`${API_PREFIX}/auth`, authRoutes);
app.use(`${API_PREFIX}/user`, userRoutes);
app.use(`${API_PREFIX}/chat`, chatRoutes);
app.use(`${API_PREFIX}/scenes`, sceneRoutes);
app.use(`${API_PREFIX}/skills`, skillRoutes);
app.use(`${API_PREFIX}/demo`, demoRoutes);
app.use(`${API_PREFIX}/query`, queryRoutes);
app.use(`${API_PREFIX}/data`, dataPipelineRoutes);
app.use(`${API_PREFIX}/agent`, agentSkillRoutes);
app.use(`${API_PREFIX}/templates`, templateRoutes);
app.use(`${API_PREFIX}/memories`, memoryRoutes);
app.use(`${API_PREFIX}/chat`, chatMemoryRoutes);
app.use(`${API_PREFIX}/policy`, policyRouter);
// ── Shop routes (Doctong) ──
const shopRouter = require("./routes/shop");
app.use(`${API_PREFIX}/shop`, shopRouter);
// ── Schedule routes (legacy compat for wechat miniprogram) ──
const scheduleRouter = require('./routes/schedule');
app.use('/api', scheduleRouter);

// ── 404 ──
app.use((req, res) => {
  res.status(404).json({ code: 404, message: `Route ${req.method} ${req.path} not found` });
});

// ── Global error handler ──
app.use((err, req, res, next) => {
  console.error(`[ERROR] ${req.method} ${req.path}:`, err.message || err);
  const status = err.status || 500;
  res.status(status).json({
    code: status,
    message: err.message || 'Internal server error',
  });
});

// ── Startup (async) ──
async function start() {
  try {
    const { initDB } = require('./services/database');
    await initDB();
    console.log('📦 Database initialized');
  } catch (err) {
    console.warn('⚠️  Database init deferred:', err.message);
    process._dbInitPending = true;
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🚀 Doclao API Server v1.1 running on http://0.0.0.0:${PORT}`);
    console.log(`📝 API Prefix: ${API_PREFIX}`);
    console.log(`🔗 CORS Origin: ${CORS_ORIGIN}`);
    console.log(`🔑 Health Check: http://0.0.0.0:${PORT}${API_PREFIX}/health`);
    console.log(`📡 Routes:`);
    console.log(`   POST ${API_PREFIX}/user/wx-login`);
    console.log(`   POST ${API_PREFIX}/user/wx-auth-url`);
    console.log(`   GET  ${API_PREFIX}/user/wx-callback`);
    console.log(`   POST ${API_PREFIX}/user/token-refresh`);
    console.log(`   POST ${API_PREFIX}/user/guest-login`);
    console.log(`   GET  ${API_PREFIX}/chat/init`);
    console.log(`   GET  ${API_PREFIX}/scenes`);
   console.log(`   GET  ${API_PREFIX}/skills`);
   console.log(`   GET  ${API_PREFIX}/skills/search`);
   console.log(`   POST ${API_PREFIX}/skills/install`);
    console.log(`   GET  ${API_PREFIX}/demo/conversation`);
    console.log(`   POST ${API_PREFIX}/query`);
    console.log(`   POST ${API_PREFIX}/data/validate`);
    console.log(`   POST ${API_PREFIX}/data/ingest`);
    console.log(`   GET  ${API_PREFIX}/data/status`);
  });
}

start();

module.exports = app;