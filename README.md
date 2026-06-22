# Doclao Backend API

## 环境变量配置
创建 `.env` 文件：
```
PORT=19002
JWT_SECRET=your-jwt-secret-here
WECHAT_APP_ID=your-wechat-app-id
WECHAT_APP_SECRET=your-wechat-app-secret
API_PREFIX=/api/v1
CORS_ORIGIN=https://mahong.tech
```

## API 接口

### 认证
| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/v1/auth/wechat-qrcode | 获取微信登录二维码 |
| GET  | /api/v1/auth/wechat-callback | 微信扫码回调处理 |
| POST | /api/v1/auth/refresh | 刷新 Token |

### 用户
| 方法 | 路径 | 说明 |
|------|------|------|
| GET  | /api/v1/user/profile | 获取当前用户信息 |
| PUT  | /api/v1/user/profile | 更新用户信息 |

### 聊天
| 方法 | 路径 | 说明 |
|------|------|------|
| GET  | /api/v1/chat/init | 获取欢迎词 |

### 健康检查
| 方法 | 路径 | 说明 |
|------|------|------|
| GET  | /api/v1/health | 健康检查 |
