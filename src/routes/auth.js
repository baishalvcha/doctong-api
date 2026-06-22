/**
 * 认证路由 — guest-login, wx-auth-url, wx-callback, wx-login
 */
const express = require('express');
const router = express.Router();
const axios = require('axios');

const { signToken, signRefreshToken, requireAuth } = require('../middleware/auth');
const { createGuestUser, findOrCreateWechatUser, findUserById } = require('../services/database');

const WECHAT_APP_ID = process.env.WECHAT_APP_ID || '';
const WECHAT_APP_SECRET = process.env.WECHAT_APP_SECRET || '';
const WECHAT_REDIRECT_URI = process.env.WECHAT_REDIRECT_URI || 'https://mahong.tech/api/v1/user/wx-callback';

/**
 * POST /api/v1/auth/guest-login
 * 兼容旧接口，创建访客用户并签发 JWT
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
 * GET /api/v1/auth/wx-auth-url
 * 获取微信扫码登录 URL（前端跳转用）
 */
router.get('/wx-auth-url', (req, res) => {
  if (!WECHAT_APP_ID) {
    return res.json({
      code: 0,
      data: {
        url: null,
        available: false,
        message: '微信登录暂未开放',
      },
    });
  }

  const state = Math.random().toString(36).slice(2, 10);
  const url = `https://open.weixin.qq.com/connect/qrconnect?appid=${WECHAT_APP_ID}&redirect_uri=${encodeURIComponent(WECHAT_REDIRECT_URI)}&response_type=code&scope=snsapi_login&state=${state}#wechat_redirect`;

  res.json({
    code: 0,
    data: {
      url,
      available: true,
      state,
    },
  });
});

/**
 * GET /api/v1/auth/wx-callback
 * 微信 OAuth 回调端点
 * 收到 code → 换取 access_token + openid → 自动注册/登录 → 返回 JWT
 */
router.get('/wx-callback', async (req, res) => {
  const { code, state } = req.query;

  if (!code) {
    return res.status(400).json({ code: 400, message: '缺少 code 参数' });
  }

  if (!WECHAT_APP_ID || !WECHAT_APP_SECRET) {
    return res.status(503).json({ code: 503, message: '微信登录尚未配置' });
  }

  try {
    // 1. 用 code 换取 access_token + openid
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
      console.error('[wx-callback] token error:', tokenData);
      return res.status(400).json({ code: 400, message: '微信登录失败: ' + (tokenData.errmsg || '未知错误') });
    }

    const { access_token, openid, unionid } = tokenData;

    // 2. 获取用户信息（昵称+头像）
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
    } catch (infoErr) {
      console.warn('[wx-callback] userinfo fetch failed:', infoErr.message);
      // 不阻塞流程
    }

    // 3. 查找或创建用户
    const user = await findOrCreateWechatUser(openid, nickname, avatarUrl);

    // 4. 签发 JWT
    const token = signToken(user);
    const refreshToken = signRefreshToken(user);

    // 5. 返回 JWT（支持 302 跳转或 JSON）
    const accept = req.headers.accept || '';
    if (accept.includes('text/html') || accept.includes('application/xhtml')) {
      // 浏览器回调 → 302 到前端，URL 带上 token
      const frontendUrl = process.env.FRONTEND_URL || 'https://dukelao.mahong.tech';
      res.redirect(`${frontendUrl}?token=${token}&refresh_token=${refreshToken}`);
    } else {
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
    }
  } catch (err) {
    console.error('[wx-callback] error:', err);
    res.status(500).json({ code: 500, message: '微信登录失败' });
  }
});

/**
 * POST /api/v1/auth/wx-login
 * 前端直接调用：接收 code，返回 token
 * 兼容模式（前端 SDK 需要时）
 */
router.post('/wx-login', async (req, res) => {
  const { code } = req.body;
  if (!code) {
    return res.status(400).json({ code: 400, message: '缺少 code 参数' });
  }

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
 * POST /api/v1/auth/token-refresh
 * JWT 自动刷新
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

module.exports = router;
