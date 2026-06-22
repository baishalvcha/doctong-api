require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

// ── Route modules ──
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const chatRoutes = require('./routes/chat');
const sceneRoutes = require('./routes/scenes');
const demoRoutes = require('./routes/demo');
const queryRoutes = require('./routes/query');
const dataPipelineRoutes = require('./routes/data-pipeline');

const app = express();
const PORT = process.env.PORT || 19002;
const API_PREFIX = process.env.API_PREFIX || '/api/v1';
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'https://mahong.tech';

// ── CORS ──
app.use(cors({
  origin: [
    CORS_ORIGIN,
    'https://dukelao.mahong.tech',
    'https://cp.mahong.tech',
    'http://localhost:19000',
    'http://localhost:19001',
    'http://localhost:3000',
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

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
app.use(`${API_PREFIX}/auth`, authRoutes);
app.use(`${API_PREFIX}/user`, userRoutes);
app.use(`${API_PREFIX}/chat`, chatRoutes);
app.use(`${API_PREFIX}/scenes`, sceneRoutes);
app.use(`${API_PREFIX}/demo`, demoRoutes);
app.use(`${API_PREFIX}/query`, queryRoutes);
app.use(`${API_PREFIX}/data`, dataPipelineRoutes);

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
    console.log(`   GET  ${API_PREFIX}/demo/conversation`);
    console.log(`   POST ${API_PREFIX}/query`);
    console.log(`   POST ${API_PREFIX}/data/validate`);
    console.log(`   POST ${API_PREFIX}/data/ingest`);
    console.log(`   GET  ${API_PREFIX}/data/status`);
  });
}

start();

module.exports = app;
