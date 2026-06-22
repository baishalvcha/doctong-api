module.exports = {
  apps: [{
    name: "doclao-api-v2",
    script: "/opt/doclao-api/src/app.js",
    cwd: "/opt/doclao-api",
    env: {
      NODE_ENV: "production",
      PORT: 19003,
      JWT_SECRET: "your-jwt-secret-key-change-in-production",
      WECHAT_APPID: "wx48dd60f7a7b2ed93",
      WECHAT_SECRET: "6dcff288568d69779b58eee80b707942",
      CORS_ORIGIN: "https://mahong.tech"
    }
  }]
};
