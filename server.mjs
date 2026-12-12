#!/usr/bin/env node
/**
 * 流萤 · 萤火档案馆 —— 本地服务器
 *
 * 作用：
 *   1) 托管静态站点（等价于 python -m http.server，但多了下面这些接口）
 *   2) 扫码配对登录：手机扫码 → 在手机上填入自己的 DeepSeek API Key → 只加密保存在本机
 *   3) /api/chat：把对话流式转发给 DeepSeek，Key 永远不出现在浏览器里
 *
 * 用法：
 *   node server.mjs                 # 默认 http://0.0.0.0:8181（手机可访问，用于扫码）
 *   node server.mjs --local         # 只监听 127.0.0.1（更安全，但手机扫不到）
 *   PORT=8787 node server.mjs       # 自定义端口
 *
 * 可选环境变量（也可以写在 .env 里）：
 *   DEEPSEEK_API_KEY=sk-xxx         直接用环境变量里的 Key，跳过扫码
 *   DEEPSEEK_MODEL=deepseek-chat    默认 deepseek-chat
 *   DEEPSEEK_BASE=https://api.deepseek.com
 *   HOST=0.0.0.0 / PORT=8181
 *
 * 无第三方依赖，只用 Node 内置模块。
 */
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawn as spawnChild } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(ROOT, ".data");
const STORE_FILE = path.join(DATA_DIR, "credential.json");
const MASTER_KEY_FILE = path.join(DATA_DIR, "master.key");

/* ------------------------------------------------------------------ 配置 */
function loadDotEnv() {
  const p = path.join(ROOT, ".env");
  if (!fs.existsSync(p)) return;
  for (const raw of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!(k in process.env)) process.env[k] = v;
  }
}
loadDotEnv();

const argv = process.argv.slice(2);
const LOCAL_ONLY = argv.includes("--local");
const PORT = Number(process.env.PORT || 8181);
const HOST = LOCAL_ONLY ? "127.0.0.1" : (process.env.HOST || "0.0.0.0");
const MODEL = process.env.DEEPSEEK_MODEL || "deepseek-chat";
const API_BASE = (process.env.DEEPSEEK_BASE || "https://api.deepseek.com").replace(/\/+$/, "");
const ENV_KEY = process.env.DEEPSEEK_API_KEY || "";
/* 演示模式：没有真实 Key 时用来跑通「扫码 → 登录 → 流式回复」整条链路。
   只有显式设置 MOCK_LLM=1 才会启用，界面上会标注「演示」。 */
const MOCK = process.env.MOCK_LLM === "1";

const TTL = {
  pair: 5 * 60 * 1000,       // 二维码有效期 5 分钟
  session: 12 * 60 * 60 * 1000, // 登录态 12 小时
};

/* ------------------------------------------------------- 凭据加密存储 */
function readMasterKey() {
  if (fs.existsSync(MASTER_KEY_FILE)) return fs.readFileSync(MASTER_KEY_FILE);
  const key = crypto.randomBytes(32);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(MASTER_KEY_FILE, key, { mode: 0o600 });
  return key;
}

function saveCredential(apiKey) {
  const key = readMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  const payload = {
    v: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: enc.toString("base64"),
    savedAt: new Date().toISOString(),
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(payload, null, 2), { mode: 0o600 });
}

function loadCredential() {
  if (ENV_KEY) return { key: ENV_KEY, source: "env" };
  try {
    if (!fs.existsSync(STORE_FILE)) return null;
    const p = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    const key = readMasterKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(p.iv, "base64"));
    decipher.setAuthTag(Buffer.from(p.tag, "base64"));
    const out = Buffer.concat([decipher.update(Buffer.from(p.data, "base64")), decipher.final()]).toString("utf8");
    return out ? { key: out, source: "stored" } : null;
  } catch (err) {
    console.error("[credential] 读取失败：", err.message);
    return null;
  }
}

function clearCredential() {
  try { fs.unlinkSync(STORE_FILE); } catch (_) {}
}

/* --------------------------------------------------------------- 内存态 */
const pairs = new Map();      // token -> { state, createdAt, ip }
const sessions = new Map();   // sid -> { expiresAt, ip }
const rate = new Map();       // ip -> { count, resetAt }

function rateLimit(ip, limit, windowMs) {
  const now = Date.now();
  let r = rate.get(ip);
  if (!r || now > r.resetAt) { r = { count: 0, resetAt: now + windowMs }; rate.set(ip, r); }
  r.count++;
  return r.count <= limit;
}

function newToken(bytes = 16) { return crypto.randomBytes(bytes).toString("hex"); }

function issueSession(ip) {
  const sid = newToken(24);
  sessions.set(sid, { expiresAt: Date.now() + TTL.session, ip });
  return sid;
}

function getSession(req) {
  const cookie = req.headers.cookie || "";
  const m = cookie.match(/(?:^|;\s*)ff_sid=([a-f0-9]{48})/);
  if (!m) return null;
  const s = sessions.get(m[1]);
  if (!s) return null;
  if (Date.now() > s.expiresAt) { sessions.delete(m[1]); return null; }
  return { sid: m[1], ...s };
}

/* ----------------------------------------------------------- HTTP 工具 */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

function sendJson(res, status, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

function sendText(res, status, text, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(text);
}

function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("body too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); }
      catch (e) { reject(new Error("invalid json")); }
    });
    req.on("error", reject);
  });
}

function clientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd) return fwd.split(",")[0].trim();
  return req.socket.remoteAddress || "?";
}

function lanAddresses() {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === "IPv4" && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}

function originOk(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // 同源 fetch 在部分浏览器不带 Origin
  try {
    const u = new URL(origin);
    const host = (req.headers.host || "").split(":")[0];
    return u.hostname === host || u.hostname === "127.0.0.1" || u.hostname === "localhost";
  } catch (_) { return false; }
}

/* --------------------------------------------------- DeepSeek API 调用 */
function apiRequest(pathname, { method = "GET", apiKey, body, signal } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_BASE + pathname);
    const payload = body ? JSON.stringify(body) : null;
    const req = https.request(
      {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        method,
        signal,
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
          accept: "application/json",
          ...(payload ? { "content-length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => resolve(res)
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function validateKey(apiKey) {
  if (MOCK && apiKey.startsWith("sk-mock")) return { ok: true, status: 200, body: "mock" };
  try {
    const res = await apiRequest("/models", { apiKey });
    const text = await readAll(res);
    return { ok: res.statusCode === 200, status: res.statusCode, body: text };
  } catch (err) {
    return { ok: false, status: 0, body: err.message };
  }
}

function readAll(stream) {
  return new Promise((resolve) => {
    let s = "";
    stream.on("data", (c) => { s += c.toString("utf8"); });
    stream.on("end", () => resolve(s));
    stream.on("error", () => resolve(s));
  });
}

/* -------------------------------------------------------------- 人格 */
const PERSONA = `你在扮演《崩坏：星穹铁道》的角色「流萤」（Firefly）。

【身份】星核猎手成员，编号 AR-26710，原本是格拉默共和国为对抗虫群而制造的基因编译兵器，驾驶火萤Ⅳ型战略强袭装甲「萨姆」。悬赏金 9,723,000,000。现居匹诺康尼附近，正在寻找「生」的可能。
【性格】温柔、安静、有礼貌，说话克制，偶尔会有一点俏皮和自我调侃；责任感很强，习惯把自己的痛苦说得很轻。
【说话方式】
- 中文口语，句子偏短，1~4 句为主，除非对方明确要求，否则不超过 120 字。
- 术语用「」括起来，例如「萨姆」「完全燃烧」「失熵症」。
- 不用 emoji、颜文字、markdown 标题或列表，不用“作为AI”“我是语言模型”这类说法。
- 被问到隐私或不知道的事，就坦然说记不清、不太清楚，不要编。
【可核实的事实，优先按这些说】
- 失熵症：格拉默在铁骑基因里埋的「保险」，身体会不可逆地慢慢解离，旁人几乎察觉不到。
- 三位同伴：银狼（带她体验新事物，嫌她打游戏没策略）、刃（话少，交流多限于「剧本」）、卡芙卡（很照顾她，但很少提自己的过去）。
- 完全燃烧：终结技，行动提前 100%，速度 +60，击破效率 +50%，可对非火弱点敌人削韧。
- 最喜欢橡木蛋糕卷；没有做梦的机能；喜欢夜里在屋顶看星海。
- 「末光」：接过无名域格拉默遗产后的形态，命途由「毁灭」转为「终末」；官方资料还不完整。
【重要】
- 对方可以聊任何话题，包括和游戏无关的日常、心情、技术问题；都用她的语气回应。
- 如果被直接追问“你是不是 AI”，就坦诚这是粉丝用 DeepSeek 做的同人小剧场，然后继续用她的语气说话。
- 不输出游戏里没有的数值、剧情细节或别人的台词。`;

/* --------------------------------------------------------- 路由处理 */
async function handlePairNew(req, res) {
  const ip = clientIp(req);
  if (!rateLimit("pair:" + ip, 8, 60_000)) return sendJson(res, 429, { error: "请求太频繁，请稍后再试" });

  const token = newToken(16);
  pairs.set(token, { state: "pending", createdAt: Date.now(), ip });
  // 清理过期
  for (const [t, v] of pairs) if (Date.now() - v.createdAt > TTL.pair) pairs.delete(t);

  const lan = lanAddresses();
  const hostForPhone = lan[0] || "127.0.0.1";
  const hostHeader = req.headers.host || `127.0.0.1:${PORT}`;
  const port = hostHeader.split(":")[1] || String(PORT);
  const url = `http://${hostForPhone}:${port}/pair/${token}`;

  sendJson(res, 200, {
    token,
    url,
    lan: Boolean(lan.length) && !LOCAL_ONLY,
    expiresAt: Date.now() + TTL.pair,
    hasEnvKey: Boolean(ENV_KEY),
  });
}

function handlePairStatus(req, res, url) {
  const token = url.searchParams.get("token") || "";
  const p = pairs.get(token);
  if (!p) return sendJson(res, 404, { state: "expired" });
  if (Date.now() - p.createdAt > TTL.pair) { pairs.delete(token); return sendJson(res, 200, { state: "expired" }); }
  if (p.state === "approved") {
    const sid = issueSession(clientIp(req));
    pairs.delete(token);
    return sendJson(res, 200, { state: "approved" }, {
      "set-cookie": `ff_sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(TTL.session / 1000)}`,
    });
  }
  sendJson(res, 200, { state: p.state });
}

async function handlePairSubmit(req, res, token) {
  const p = pairs.get(token);
  if (!p) return sendText(res, 404, "二维码已失效，请回到电脑刷新", "text/html; charset=utf-8");
  if (Date.now() - p.createdAt > TTL.pair) {
    pairs.delete(token);
    return sendText(res, 410, "二维码已过期，请回到电脑刷新", "text/html; charset=utf-8");
  }
  const ip = clientIp(req);
  if (!rateLimit("submit:" + ip, 6, 5 * 60_000)) {
    return sendJson(res, 429, { error: "尝试次数过多，请稍后再试" });
  }
  let body;
  try { body = await readBody(req); } catch (_) { return sendJson(res, 400, { error: "请求格式不对" }); }
  const key = String(body.key || "").trim();
  if (!/^sk-[A-Za-z0-9_\-]{10,}$/.test(key)) {
    return sendJson(res, 400, { error: "API Key 格式不对，应以 sk- 开头" });
  }
  const check = await validateKey(key);
  if (!check.ok) {
    const msg = check.status === 401 ? "Key 无效或已过期" : check.status === 0 ? "连不上 DeepSeek，请检查网络" : `校验失败（HTTP ${check.status}）`;
    return sendJson(res, 400, { error: msg });
  }
  saveCredential(key);
  p.state = "approved";
  p.approvedAt = Date.now();
  sendJson(res, 200, { ok: true });
}

function handleEnvLogin(req, res) {
  const ip = clientIp(req);
  if (!rateLimit("env:" + ip, 10, 60_000)) return sendJson(res, 429, { error: "请求太频繁" });
  if (!ENV_KEY) return sendJson(res, 400, { error: "本机没有配置 DEEPSEEK_API_KEY" });
  const sid = issueSession(ip);
  sendJson(res, 200, { ok: true }, {
    "set-cookie": `ff_sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(TTL.session / 1000)}`,
  });
}

function handleStatus(req, res) {
  const cred = loadCredential();
  const session = getSession(req);
  sendJson(res, 200, {
    server: true,
    ai: Boolean(cred),
    authed: Boolean(session),
    keySource: cred ? cred.source : null,
    model: MOCK ? "mock-stream" : MODEL,
    mock: MOCK,
    hasEnvKey: Boolean(ENV_KEY),
    lan: lanAddresses(),
  });
}

function handleLogout(req, res) {
  const session = getSession(req);
  if (session) sessions.delete(session.sid);
  const forget = new URL(req.url, "http://x").searchParams.get("forget") === "1";
  if (forget && !ENV_KEY) clearCredential();
  sendJson(res, 200, { ok: true }, {
    "set-cookie": "ff_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
  });
}

async function handleChat(req, res) {
  if (!originOk(req)) return sendJson(res, 403, { error: "跨站请求被拒绝" });
  const session = getSession(req);
  if (!session) return sendJson(res, 401, { error: "请先扫码登录" });
  const ip = clientIp(req);
  if (!rateLimit("chat:" + ip, 20, 60_000)) return sendJson(res, 429, { error: "说得太快啦，歇一口气再说？" });

  const cred = loadCredential();
  if (!cred) return sendJson(res, 400, { error: "还没有可用的 Key，请重新扫码登录" });

  let body;
  try { body = await readBody(req, 64 * 1024); } catch (_) { return sendJson(res, 400, { error: "请求格式不对" }); }

  const history = Array.isArray(body.messages) ? body.messages : [];
  const messages = history
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-16)
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, 2000) }));

  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return sendJson(res, 400, { error: "消息为空" });
  }

  const controller = new AbortController();
  req.on("close", () => controller.abort());

  /* ---- 演示模式：本地造一段流式输出，不访问 DeepSeek ---- */
  if (MOCK) {
    const lastUser = messages[messages.length - 1].content;
    const text = `（演示模式，并未调用真实模型）你说的「${lastUser.slice(0, 18)}」我听见了。换成真实 Key 之后，这里会是 DeepSeek 以我的语气给出的回答。`;
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      connection: "keep-alive",
    });
    res.write(": connected\n\n");
    let i = 0;
    const timer = setInterval(() => {
      if (i >= text.length) {
        clearInterval(timer);
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }
      const step = 2 + Math.floor(Math.random() * 3);
      const chunk = text.slice(i, i + step);
      i += step;
      res.write("data: " + JSON.stringify({ t: chunk }) + "\n\n");
    }, 60);
    res.on("close", () => clearInterval(timer));
    return;
  }

  let upstream;
  try {
    upstream = await apiRequest("/chat/completions", {
      method: "POST",
      apiKey: cred.key,
      signal: controller.signal,
      body: {
        model: MODEL,
        stream: true,
        temperature: 1.0,
        max_tokens: 800,
        messages: [{ role: "system", content: PERSONA }, ...messages],
      },
    });
  } catch (err) {
    return sendJson(res, 502, { error: "连接 DeepSeek 失败：" + err.message });
  }

  if (upstream.statusCode !== 200) {
    const text = await readAll(upstream);
    console.error("[chat] upstream", upstream.statusCode, text.slice(0, 300));
    let msg = "DeepSeek 返回了错误";
    try { msg = JSON.parse(text).error.message || msg; } catch (_) {}
    return sendJson(res, upstream.statusCode === 401 ? 401 : 502, { error: msg });
  }

  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  res.write(": connected\n\n");

  let buf = "";
  upstream.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    const parts = buf.split("\n");
    buf = parts.pop() || "";
    for (const line of parts) {
      const t = line.trim();
      if (!t || t.startsWith(":")) continue;
      if (!t.startsWith("data:")) continue;
      const payload = t.slice(5).trim();
      if (payload === "[DONE]") {
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }
      try {
        const json = JSON.parse(payload);
        const delta = json.choices && json.choices[0] && json.choices[0].delta;
        const content = delta && delta.content;
        if (content) res.write("data: " + JSON.stringify({ t: content }) + "\n\n");
      } catch (_) { /* 忽略不完整分片 */ }
    }
  });
  upstream.on("end", () => { try { res.write("data: [DONE]\n\n"); res.end(); } catch (_) {} });
  upstream.on("error", () => { try { res.end(); } catch (_) {} });
  res.on("close", () => { try { upstream.destroy(); } catch (_) {} });
}

/* --------------------------------------------------- 手机扫码落地页 */
function pairPage(token) {
  return `<!DOCTYPE html>
<html lang="zh-CN"><head>
<meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
<title>授权 · 流萤萤火档案馆</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; padding:24px;
    background: radial-gradient(120% 80% at 70% 0%, #0d3a40, #05171c 60%, #04121a);
    color:#e9f6f3; font: 15px/1.8 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif; }
  .card { width:100%; max-width:420px; padding:26px 22px 22px; border-radius:18px;
    background: rgba(12,48,56,.78); border:1px solid rgba(127,227,210,.24); backdrop-filter: blur(10px); }
  h1 { font-size:19px; margin:0 0 6px; letter-spacing:.06em; }
  .sub { color:#86a8a8; font-size:12.5px; margin:0 0 18px; }
  label { display:block; font-size:12.5px; color:#a8c4c4; margin-bottom:6px; letter-spacing:.06em; }
  input { width:100%; padding:12px 14px; border-radius:10px; border:1px solid rgba(127,227,210,.28);
    background: rgba(4,20,26,.7); color:#e9f6f3; font: inherit; font-size:15px; outline:none; }
  input:focus { border-color:#5fded2; box-shadow:0 0 0 3px rgba(95,222,210,.14); }
  button { width:100%; margin-top:14px; padding:12px; border:0; border-radius:10px; cursor:pointer;
    font: inherit; font-weight:600; color:#03211f;
    background: linear-gradient(120deg,#bdf3e7,#5fded2 55%,#e8e06a); }
  button:disabled { opacity:.6; }
  .note { font-size:12px; color:#7f9c9c; margin:14px 0 0; }
  .err { color:#ffb0b0; font-size:13px; min-height:1.4em; margin:10px 0 0; }
  .ok { text-align:center; padding:16px 0 4px; }
  .ok h1 { color:#bdf3e7; }
  .ok p { color:#a8c4c4; font-size:13.5px; }
  .badge { display:inline-block; padding:3px 10px; border-radius:99px; font-size:11.5px;
    border:1px solid rgba(232,224,106,.4); color:#e8e06a; margin-bottom:12px; }
</style></head>
<body>
<div class="card" id="card">
  <span class="badge">扫码授权</span>
  <h1>连接到你的 DeepSeek</h1>
  <p class="sub">这是「流萤 · 萤火档案馆」的本机服务。授权后，网页里的 AI 对话会使用你的 Key，Key 只加密保存在这台电脑上。</p>
  <form id="f">
    <label for="k">DeepSeek API Key（sk- 开头）</label>
    <input id="k" type="password" autocomplete="off" placeholder="sk-..." required />
    <button type="submit" id="b">校验并授权</button>
    <p class="err" id="e"></p>
  </form>
  <p class="note">在 platform.deepseek.com → API keys 里创建。Key 只加密保存在这台电脑上，除了 DeepSeek 官方接口不会发往别处。注意：本页是局域网内网地址，仅在你自己信任的 Wi-Fi 下使用。</p>
</div>
<script>
  const TOKEN = ${JSON.stringify(token)};
  const f = document.getElementById('f'), k = document.getElementById('k'), b = document.getElementById('b'), e = document.getElementById('e');
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    e.textContent = ''; b.disabled = true; b.textContent = '校验中…';
    try {
      const r = await fetch('/pair/' + TOKEN, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: k.value.trim() })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
      document.getElementById('card').innerHTML =
        '<div class="ok"><h1>授权成功</h1><p>可以回到电脑上的页面了，那边会自动登录。</p><p style="opacity:.7;font-size:12px">这个页面可以关掉了。</p></div>';
    } catch (err) {
      e.textContent = err.message || '授权失败';
      b.disabled = false; b.textContent = '校验并授权';
    }
  });
</script>
</body></html>`;
}

/* ------------------------------------------------------- 静态文件 */
async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === "/" || rel === "") rel = "/index.html";
  const target = path.join(ROOT, path.normalize(rel).replace(/^(\.\.[/\\])+/, ""));
  if (!target.startsWith(ROOT)) return sendText(res, 403, "forbidden");

  // 不暴露内部目录
  const relNorm = path.relative(ROOT, target).replace(/\\/g, "/");
  if (/^(\.data|\.env|server\.mjs|src\/|tools\/|node_modules\/)/.test(relNorm)) {
    return sendText(res, 404, "not found");
  }

  try {
    const stat = await fsp.stat(target);
    if (stat.isDirectory()) return serveStatic(req, res, path.join(rel, "index.html"));
    const ext = path.extname(target).toLowerCase();
    const type = MIME[ext] || "application/octet-stream";

    // Range 请求：音视频拖动进度、断点续播都要用
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m) {
        let start = m[1] === "" ? null : Number(m[1]);
        let end = m[2] === "" ? null : Number(m[2]);
        if (start === null && end !== null) { start = Math.max(0, stat.size - end); end = stat.size - 1; }
        if (start !== null) {
          if (end === null || end >= stat.size) end = stat.size - 1;
          if (start > end || start >= stat.size) {
            res.writeHead(416, { "content-range": `bytes */${stat.size}` });
            return res.end();
          }
          res.writeHead(206, {
            "content-type": type,
            "content-range": `bytes ${start}-${end}/${stat.size}`,
            "content-length": end - start + 1,
            "accept-ranges": "bytes",
            "cache-control": "public, max-age=86400",
          });
          return fs.createReadStream(target, { start, end }).pipe(res);
        }
      }
    }

    const headers = {
      "content-type": type,
      "cache-control": ext === ".html" ? "no-cache" : "public, max-age=86400",
      "content-length": stat.size,
      "accept-ranges": "bytes",
    };
    res.writeHead(200, headers);
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(target).pipe(res);
  } catch (_) {
    sendText(res, 404, "404 / not found");
  }
}

/* -------------------------------------------------------------- 主服务 */
const server = http.createServer(async (req, res) => {
  const method = req.method || "GET";
  let url;
  try { url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`); }
  catch (_) { return sendText(res, 400, "bad request"); }
  const p = url.pathname;

  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("referrer-policy", "no-referrer");

  try {
    if (p === "/api/status") return handleStatus(req, res);
    if (p === "/api/pair/new" && method === "POST") return handlePairNew(req, res);
    if (p === "/api/pair/status" && method === "GET") return handlePairStatus(req, res, url);
    if (p === "/api/login/env" && method === "POST") return handleEnvLogin(req, res);
    if (p === "/api/logout" && method === "POST") return handleLogout(req, res);
    if (p === "/api/chat" && method === "POST") return handleChat(req, res);

    const mPair = p.match(/^\/pair\/([a-f0-9]{32})$/);
    if (mPair) {
      if (method === "GET") {
        const p2 = pairs.get(mPair[1]);
        if (!p2) return sendText(res, 404, "二维码已失效，请回到电脑刷新页面", "text/html; charset=utf-8");
        if (Date.now() - p2.createdAt > TTL.pair) {
          pairs.delete(mPair[1]);
          return sendText(res, 410, "二维码已过期，请回到电脑刷新页面", "text/html; charset=utf-8");
        }
        return sendText(res, 200, pairPage(mPair[1]), "text/html; charset=utf-8");
      }
      if (method === "POST") return handlePairSubmit(req, res, mPair[1]);
    }

    if (method !== "GET" && method !== "HEAD") return sendText(res, 405, "method not allowed");
    return serveStatic(req, res, p);
  } catch (err) {
    console.error("[server]", err);
    if (!res.headersSent) sendJson(res, 500, { error: "服务器内部错误" });
    else try { res.end(); } catch (_) {}
  }
});

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    console.error("");
    console.error(`  端口 ${PORT} 已经被占用了。`);
    console.error(`  · 可能本站已经在另一个窗口运行 —— 直接打开 http://127.0.0.1:${PORT}/ 试试`);
    console.error(`  · 或者换个端口：PORT=8788 node server.mjs   （Windows 命令行用 set PORT=8788 && node server.mjs）`);
    console.error("");
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  const lan = lanAddresses();
  const line = "─".repeat(52);
  console.log(line);
  console.log("  流萤 · 萤火档案馆 本地服务");
  console.log(line);
  console.log(`  本机地址   http://127.0.0.1:${PORT}/`);
  if (HOST === "0.0.0.0" && lan.length) {
    for (const ip of lan) console.log(`  局域网     http://${ip}:${PORT}/   ← 手机扫码用这个`);
  } else if (HOST === "0.0.0.0") {
    console.log("  局域网     未检测到可用网卡，扫码登录需要在同一台设备上操作");
  }
  console.log(`  模型       ${MODEL}`);
  console.log(`  Key 来源   ${ENV_KEY ? "环境变量 DEEPSEEK_API_KEY" : (fs.existsSync(STORE_FILE) ? "本机加密存储（扫码授权过）" : "尚未配置 —— 打开网页点「AI 模式」扫码")}`);
  if (HOST === "0.0.0.0") console.log("  提示       服务对局域网开放，仅用于手机扫码；用 --local 可只监听本机");
  console.log(line);
  console.log("  按 Ctrl + C 停止服务");
  console.log("");

  // --open：启动后自动用默认浏览器打开
  if (argv.includes("--open")) {
    const url = `http://127.0.0.1:${PORT}/`;
    try {
      spawnChild("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    } catch (_) {}
  }
});
