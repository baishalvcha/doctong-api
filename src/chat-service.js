/**
 * chat-service.js — LLM 服务（独立轻量版）
 */
const https = require('https');
const http = require('http');

const LLM_PROVIDERS = {
  deepseek: {
    name: 'DeepSeek',
    url: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-chat',
    headers: { Authorization: 'Bearer ' + (process.env.DEEPSEEK_API_KEY || 'sk-76ec93eb51ee4a4785df84ee6bc0b123') },
  },
  deepseek_v4: {
    name: 'DeepSeek Flash',
    url: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-v4-flash',
    headers: { Authorization: 'Bearer ' + (process.env.DEEPSEEK_API_KEY || 'sk-76ec93eb51ee4a4785df84ee6bc0b123') },
  },
  dianxin_v32: {
    name: 'DXv3.2',
    url: 'https://wishub-x6.ctyun.cn/v1/chat/completions',
    model: 'DeepSeek-V3',
    headers: { Authorization: 'Bearer e8f46ff09504456a97c640e6133444e9' },
  },
  dianxin_v4: {
    name: 'DXv4F',
    url: 'https://wishub-x6.ctyun.cn/v1/chat/completions',
    model: 'DeepSeek-V4-Flash',
    headers: { Authorization: 'Bearer e8f46ff09504456a97c640e6133444e9' },
  },
  // 腾讯云CloudBase AI（王江总 2026-06-15 接入，1亿免费Token额度）
  cloudbase: {
    name: 'CloudBase',
    url: process.env.CLOUDBASE_API_URL || 'https://duketong-prod-d1gjvv85yf574b492.api.tcloudbasegateway.com/v1/ai/cloudbase/chat/completions',
    model: 'hy3-preview',
    headers: { Authorization: 'Bearer ' + (process.env.CLOUDBASE_API_KEY || '') },
  },
};

async function callProvider(provider, messages) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({ model: provider.model, messages, max_tokens: 2048, temperature: 0.7 });
    const url = new URL(provider.url);
    const mod = url.protocol === 'https:' ? https : http;
    const opts = {
      hostname: url.hostname, port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search, method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: provider.headers.Authorization, 'Content-Length': Buffer.byteLength(data) },
      timeout: 30000,
    };
    const req = mod.request(opts, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const p = JSON.parse(body);
          if (p.choices && p.choices.length > 0) resolve(p.choices[0].message.content);
          else if (p.error) reject(new Error(p.error.message));
          else reject(new Error('Unexpected: ' + body.substring(0,200)));
        } catch(e) { reject(new Error('Parse: ' + body.substring(0,200))); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.write(data);
    req.end();
  });
}

async function callLLM(messages) {
  const providers = [LLM_PROVIDERS.dianxin_v4, LLM_PROVIDERS.dianxin_v32, LLM_PROVIDERS.deepseek, LLM_PROVIDERS.deepseek_v4, LLM_PROVIDERS.cloudbase];
  const errors = [];
  for (const p of providers) {
    try { return await callProvider(p, messages); }
    catch(err) { errors.push(p.name + ': ' + err.message); }
  }
  throw new Error('All LLM failed: ' + errors.join('; '));
}

function buildPrompt(message, history) {
  const now = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
  const sys = 'You are Dukelao, a helpful AI assistant. Help users with life, work, and study.\nCurrent time: ' + now + '\nRules: 1.Say you are unsure rather than fabricate 2.Ask clarifying questions 3.Cite sources if needed 4.No romantic chat 5.Be concise and natural';
  const msgs = [{ role: 'system', content: sys }];
  if (history && Array.isArray(history)) {
    for (const h of history.slice(-6)) {
      if (h.role && h.content) msgs.push({ role: h.role, content: String(h.content).substring(0,2000) });
    }
  }
  msgs.push({ role: 'user', content: message });
  return msgs;
}

module.exports = { callLLM, buildPrompt };
