/**
 * policy路由 - 隐私政策、用户协议、Cookie政策
 */
const express = require("express");
const router = express.Router();

const policies = {
  privacy: {
    title: "隐私政策",
    content: "隐私政策内容正在准备中，请稍后再查看。如有任何疑问，请联系我们。"
  },
  terms: {
    title: "用户协议",
    content: "用户协议内容正在准备中，请稍后再查看。如有任何疑问，请联系我们。"
  },
  cookies: {
    title: "Cookie政策",
    content: "Cookie政策内容正在准备中，请稍后再查看。如有任何疑问，请联系我们。"
  }
};

/**
 * GET /api/v1/policy?type=privacy|terms|cookies
 */
router.get("/", (req, res) => {
  const type = req.query.type || "privacy";
  const policy = policies[type] || policies.privacy;
  res.json({ code: 0, data: policy, message: "ok" });
});

module.exports = router;
