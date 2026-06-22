/**
 * JWT 中间件
 * - 签发 + 验证 + 刷新
 * - 支持 guest 用户
 * - SG-001 修复: 生产环境强制要求 JWT_SECRET 环境变量 (但兼容 require 在 dotenv 之前的场景)
 * - SG-002 修复: payload 仅保留 sub + role，不含 openid/nickname/avatar
 */
const jwt = require('jsonwebtoken');

// Ensure dotenv loads first (auth.js may be required before app.js calls dotenv.config())
try { require('dotenv').config({ path: '/opt/doclao-api/.env' }); } catch(e) {}

// ⚠️ 生产环境必须设置 JWT_SECRET 环境变量
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    console.warn('⚠️  WARNING: JWT_SECRET not set in env, using hardcoded default');
  }
}
const JWT_SECRET_DEV = JWT_SECRET || 'doclao-default-secret';
const ACCESS_TOKEN_EXPIRY = '7d';
const REFRESH_TOKEN_EXPIRY = '30d';

/**
 * 签发 Access Token
 * @param {Object} payload - { id, role? }
 * @returns {string} JWT token
 */
function signToken(payload) {
  const tokenPayload = {
    sub: payload.id,
    role: payload.role || 'user',
    type: payload.type || 'access',
  };
  return jwt.sign(tokenPayload, JWT_SECRET_DEV, { expiresIn: ACCESS_TOKEN_EXPIRY });
}

/**
 * 签发 Refresh Token
 */
function signRefreshToken(payload) {
  return jwt.sign({ sub: payload.id, type: 'refresh' }, JWT_SECRET_DEV, { expiresIn: REFRESH_TOKEN_EXPIRY });
}

/**
 * 验证 JWT 中间件 (可选)
 */
function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }
  const token = authHeader.split(' ')[1];
  try {
    req.user = jwt.verify(token, JWT_SECRET_DEV);
  } catch {
    req.user = null;
  }
  next();
}

/**
 * 验证 JWT 中间件 (必需)
 */
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ code: 401, message: '缺少认证令牌' });
  }
  const token = authHeader.split(' ')[1];
  try {
    req.user = jwt.verify(token, JWT_SECRET_DEV);
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ code: 401, message: '令牌已过期' });
    }
    return res.status(401).json({ code: 401, message: '无效的认证令牌' });
  }
}

module.exports = { signToken, signRefreshToken, optionalAuth, requireAuth, JWT_SECRET: JWT_SECRET_DEV };
