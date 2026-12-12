/**
 * 通用 QA 工具：无头 Chrome + CDP
 *
 * 用法：
 *   node tools/qa.mjs '<json spec>'
 *
 * spec = {
 *   url:      "http://127.0.0.1:8181/",
 *   width:    1440, height: 900, dpr: 1, mobile: false,
 *   theme:    "light" | "dark" | null,      // 写入 localStorage 的 ff-theme
 *   wait:     2600,                          // 首次加载后等待 ms
 *   scrollAll: true,                         // 预滚动触发懒加载
 *   actions:  [ {eval:"..."}, {click:"selector"}, {wait:500}, {scrollTo:"#id"} ],
 *   shots:    [ {name:"home", selector:"#home"} | {name:"full", fullpage:true} | {name:"vp"} ],
 *   probe:    "js expression"                // 额外返回的求值结果
 * }
 *
 * 产物：shots/<name>.png，stdout 打印 JSON 报告
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const rawSpec = process.argv[2] || "{}";
const specSrc = (rawSpec.startsWith("@") ? fs.readFileSync(rawSpec.slice(1), "utf8") : rawSpec).replace(/^\uFEFF/, "");
const spec = JSON.parse(specSrc);
const {
  url = "http://127.0.0.1:8181/",
  width = 1440, height = 900, dpr = 1, mobile = false,
  theme = null, wait = 2600, scrollAll = false,
  actions = [], shots = [], probe = null,
} = spec;

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const profile = path.join(process.env.TEMP || ".", "ff-qa-" + Date.now());
const OUT = "shots";
fs.mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars",
  "--no-first-run", "--no-default-browser-check", "--disable-extensions",
  "--autoplay-policy=no-user-gesture-required",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanup = () => { try { chrome.kill(); } catch (_) {} };
process.on("exit", cleanup);

let wsUrl = null;
for (let i = 0; i < 80; i++) {
  try {
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    const p = l.find((t) => t.type === "page");
    if (p) { wsUrl = p.webSocketDebuggerUrl; break; }
  } catch (_) {}
  await sleep(250);
}
if (!wsUrl) { console.error("chrome devtools not ready"); process.exit(1); }

const sock = new WebSocket(wsUrl);
let id = 0;
const pend = new Map();
const events = [];
sock.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const { res, rej } = pend.get(m.id); pend.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
  } else if (m.method) events.push(m);
};
await new Promise((res, rej) => { sock.onopen = res; sock.onerror = rej; });

const send = (method, params = {}) => {
  const i = ++id;
  sock.send(JSON.stringify({ id: i, method, params }));
  return new Promise((res, rej) => pend.set(i, { res, rej }));
};
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
  return r.result.value;
};

await send("Page.enable");
await send("Runtime.enable");
await send("Network.enable");
await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile });

if (spec.initScript) {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: spec.initScript });
}

if (theme) {
  // 在页面脚本运行前写入主题偏好
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `try { localStorage.setItem('ff-theme', ${JSON.stringify(theme)}); } catch (e) {}`,
  });
}

await send("Page.navigate", { url });
await sleep(wait);

// 移除加载遮罩（截图需要）
await evaluate(`(() => { const l = document.querySelector('#loader'); if (l) l.remove(); document.body.classList.remove('is-locked'); return true; })()`);
await evaluate(`document.querySelectorAll('.reveal').forEach(e => e.classList.add('is-visible')); true`);

if (scrollAll) {
  await evaluate(`(async () => {
    const step = Math.round(innerHeight * 0.8);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 35));
    }
    window.scrollTo(0, 0);
    await Promise.race([
      Promise.all([...document.images].map(i => i.decode().catch(() => {}))),
      new Promise(r => setTimeout(r, 5000)),
    ]);
    return true;
  })()`);
}

const log = [];
for (const a of actions) {
  if (a.eval) await evaluate(a.eval);
  if (a.click) await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(a.click)}); if (!el) return 'missing'; el.click(); return 'ok'; })()`);
  if (a.scrollTo) await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(a.scrollTo)}); if (el) el.scrollIntoView({block:'start'}); return true; })()`);
  if (a.wait) await sleep(a.wait);
  log.push(a);
}

const files = {};
for (const s of shots) {
  let clip;
  if (s.selector) {
    const rect = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(s.selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: 0, y: Math.max(0, r.top + scrollY), w: innerWidth, h: Math.round(r.height) };
    })()`);
    if (!rect) { files[s.name] = "missing:" + s.selector; continue; }
    clip = { x: rect.x, y: rect.y, width: rect.w, height: Math.min(rect.h, 6000), scale: 1 };
  } else if (s.fullpage) {
    const h = await evaluate(`document.documentElement.scrollHeight`);
    clip = { x: 0, y: 0, width, height: Math.min(h, 12000), scale: 1 };
  }
  const p = await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: Boolean(clip),
    ...(clip ? { clip } : {}),
  });
  const file = path.join(OUT, s.name + ".png");
  fs.writeFileSync(file, Buffer.from(p.data, "base64"));
  files[s.name] = file;
}

const errors = [];
for (const ev of events) {
  if (ev.method === "Runtime.exceptionThrown") errors.push("EXC: " + (ev.params.exceptionDetails.exception?.description || ev.params.exceptionDetails.text));
  if (ev.method === "Log.entryAdded" && ev.params.entry.level === "error") errors.push("LOG: " + ev.params.entry.text);
}
const netFail = events.filter((e) => e.method === "Network.loadingFailed").map((e) => e.params.errorText);
const httpBad = events.filter((e) => e.method === "Network.responseReceived" && e.params.response.status >= 400)
  .map((e) => e.params.response.status + " " + e.params.response.url);

const audit = await evaluate(`(() => ({
  theme: document.documentElement.dataset.theme,
  bg: getComputedStyle(document.body).backgroundColor,
  ink: getComputedStyle(document.body).color,
  docW: document.documentElement.scrollWidth,
  innerW: innerWidth,
  docH: document.documentElement.scrollHeight,
  broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')),
}))()`);

const probeResult = probe ? await evaluate(probe) : null;

console.log(JSON.stringify({ files, audit, probe: probeResult, errors: [...new Set(errors)].slice(0, 12), netFail: [...new Set(netFail)].slice(0, 8), httpBad: [...new Set(httpBad)].slice(0, 8) }, null, 2));
cleanup();
process.exit(0);
