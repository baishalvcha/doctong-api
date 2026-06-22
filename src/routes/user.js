/**
 * 用户路由 — 兼容旧版 v1.0.1 接口
 * - POST /api/v1/user/guest-login → 转发到 auth
 * - POST /api/v1/user/wx-login → 转发到 auth
 * - POST /api/v1/user/token-refresh → 转发到 auth
 * - GET  /api/v1/user/profile → 获取用户信息（需登录）
 */
const express = require('express');
const router = express.Router();
const axios = require('axios');

const { signToken, signRefreshToken, requireAuth, optionalAuth } = require('../middleware/auth');
const { createGuestUser, findOrCreateWechatUser, findUserById, updateUser } = require('../services/database');

/**
 * POST /api/v1/user/guest-login
 * 访客登录（v1.0.1 兼容）
 */
router.post('/guest-login', async (req, res) => {
  try {
    const user = await createGuestUser();
    const token = signToken(user);
    res.json({
      code: 0,
      data: {
        token,
        user: {
          id: user.id,
          nickname: user.nickname,
          avatar_url: user.avatar_url,
          role: user.role,
        },
      },
      message: '访客登录成功',
    });
  } catch (err) {
    console.error('[guest-login] error:', err);
    res.status(500).json({ code: 500, message: '访客登录失败' });
  }
});

/**
 * POST /api/v1/user/wx-login
 * 微信扫码登录（接收 code → 返回 JWT）
 */
router.post('/wx-login', async (req, res) => {
  const { code } = req.body;
  if (!code) {
    return res.status(400).json({ code: 400, message: '缺少 code 参数' });
  }

  const WECHAT_APP_ID = process.env.WECHAT_APP_ID || '';
  const WECHAT_APP_SECRET = process.env.WECHAT_APP_SECRET || '';

  if (!WECHAT_APP_ID || !WECHAT_APP_SECRET) {
    return res.status(503).json({ code: 503, message: '微信登录尚未配置' });
  }

  try {
    const tokenRes = await axios.get('https://api.weixin.qq.com/sns/oauth2/access_token', {
      params: {
        appid: WECHAT_APP_ID,
        secret: WECHAT_APP_SECRET,
        code,
        grant_type: 'authorization_code',
      },
      timeout: 10000,
    });

    const tokenData = tokenRes.data;
    if (tokenData.errcode) {
      console.error('[wx-login] token error:', tokenData);
      return res.status(400).json({ code: 400, message: '微信登录失败: ' + (tokenData.errmsg || '未知错误') });
    }

    const { access_token, openid } = tokenData;

    let nickname = '微信用户';
    let avatarUrl = '';
    try {
      const userInfoRes = await axios.get('https://api.weixin.qq.com/sns/userinfo', {
        params: { access_token, openid },
        timeout: 10000,
      });
      const userInfo = userInfoRes.data;
      if (!userInfo.errcode) {
        nickname = userInfo.nickname || nickname;
        avatarUrl = userInfo.headimgurl || avatarUrl;
      }
    } catch { /* ignore */ }

    const user = await findOrCreateWechatUser(openid, nickname, avatarUrl);
    const token = signToken(user);
    const refreshToken = signRefreshToken(user);

    res.json({
      code: 0,
      data: {
        token,
        refresh_token: refreshToken,
        user: {
          id: user.id,
          nickname: user.nickname,
          avatar_url: user.avatar_url,
          role: user.role,
        },
      },
      message: '微信登录成功',
    });
  } catch (err) {
    console.error('[wx-login] error:', err);
    res.status(500).json({ code: 500, message: '微信登录失败' });
  }
});

/**
 * POST /api/v1/user/token-refresh
 * JWT 刷新
 */
router.post('/token-refresh', requireAuth, (req, res) => {
  try {
    const user = findUserById(req.user.sub);
    if (!user) {
      return res.status(404).json({ code: 404, message: '用户不存在' });
    }
    const newToken = signToken(user);
    const newRefreshToken = signRefreshToken(user);
    res.json({
      code: 0,
      data: {
        token: newToken,
        refresh_token: newRefreshToken,
        user: {
          id: user.id,
          nickname: user.nickname,
          avatar_url: user.avatar_url,
          role: user.role,
        },
      },
      message: '令牌已刷新',
    });
  } catch (err) {
    console.error('[token-refresh] error:', err);
    res.status(500).json({ code: 500, message: '令牌刷新失败' });
  }
});

/**
 * GET /api/v1/user/profile
 * 获取用户信息（需登录）
 */
router.get('/profile', requireAuth, (req, res) => {
  const user = findUserById(req.user.sub);
  if (!user) {
    return res.status(404).json({ code: 404, message: '用户不存在' });
  }
  res.json({
    code: 0,
    data: {
      id: user.id,
      nickname: user.nickname,
      avatar_url: user.avatar_url,
      role: user.role,
      is_guest: user.is_guest === 1,
      created_at: user.created_at,
    },
  });
});

module.exports = router;
