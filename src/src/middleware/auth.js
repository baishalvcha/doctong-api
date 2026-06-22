/**
 * JWT 中间件
 * - 签发 + 验证 + 刷新
 * - 支持 guest 用户（不带 openid）
 */
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'doclao-default-secret';
const ACCESS_TOKEN_EXPIRY = '7d';   // 7天
const REFRESH_TOKEN_EXPIRY = '30d'; // 30天

/**
 * 签发 Access Token
 * @param {Object} payload - { id, openid?, nickname?, avatar_url?, role? }
 * @returns {string} JWT token
 */
function signToken(payload) {
  const tokenPayload = {
    sub: payload.id,
    openid: payload.openid || null,
    nickname: payload.nickname || '用户',
    avatar_url: payload.avatar_url || '',
    role: payload.role || 'user',
    type: payload.openid ? 'wechat' : 'guest',
  };
  return jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRY });
}

/**
 * 签发 Refresh Token
 */
function signRefreshToken(payload) {
  return jwt.sign({ sub: payload.id, type: 'refresh' }, JWT_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRY });
}

/**
 * 验证 JWT 中间件 (可选)
 * 如果 token 有效，req.user = decoded；否则不报错
 */
function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }
  const token = authHeader.split(' ')[1];
  try {
    req.user = jwt.verify(token, JWT_SECRET);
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
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ code: 401, message: '令牌已过期' });
    }
    return res.status(401).json({ code: 401, message: '无效的认证令牌' });
  }
}

module.exports = { signToken, signRefreshToken, optionalAuth, requireAuth, JWT_SECRET };
