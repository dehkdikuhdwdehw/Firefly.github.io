/**
 * 静态页构建：src/shell.html + src/pages/*.html → 根目录 9 个 HTML
 *
 *   node tools/build.mjs
 *
 * 内容改动请改 src/pages/*.html，导航/页脚等公共部分改 src/shell.html。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const shell = fs.readFileSync(path.join(ROOT, "src/shell.html"), "utf8");
const meta = JSON.parse(fs.readFileSync(path.join(ROOT, "src/pages.json"), "utf8").replace(/^\uFEFF/, ""));

const ORDER = ["profile", "skills", "build", "story", "moguang", "gallery", "chat", "about"];
const LABEL = {
  profile: "档案", skills: "机制", build: "星魂·光锥", story: "故事",
  moguang: "末光", gallery: "图集", chat: "对话", about: "关于",
};

const PRELOAD_HOME = `<link rel="preload" as="image" href="assets/opt/liuhui.webp" />
<link rel="preload" as="image" href="assets/opt/official2.webp" />`;

const SCRIPT_MAP = {
  theme: "js/theme.js",
  main: "js/main.js",
  qrcode: "js/qrcode.js",
  persona: "js/persona.js",
  chat: "js/chat.js",
};

/* 资源版本号：改完 JS/CSS 后强制浏览器拿新的，避免缓存旧脚本 */
const VER = Date.now().toString(36);
const withVer = (url) => (url.startsWith("http") || url.startsWith("data:") ? url : `${url}?v=${VER}`);

function pageNav(page) {
  const i = ORDER.indexOf(page);
  if (i < 0) return "";
  const prev = i > 0 ? ORDER[i - 1] : null;
  const next = i < ORDER.length - 1 ? ORDER[i + 1] : null;
  const card = (key, dir) => {
    if (!key) return `<span class="page-nav__link page-nav__link--empty"></span>`;
    const cls = dir === "prev" ? "page-nav__link--prev" : "page-nav__link--next";
    const arrow = dir === "prev" ? "← 上一篇" : "下一篇 →";
    return `<a class="page-nav__link ${cls}" href="${key}.html"><span>${arrow}</span><b>${LABEL[key]}</b></a>`;
  };
  return `<nav class="page-nav" aria-label="翻页">
  <div class="wrap page-nav__inner">
    ${card(prev, "prev")}
    ${card(next, "next")}
  </div>
</nav>`;
}

let count = 0;
for (const p of meta) {
  const body = fs.readFileSync(path.join(ROOT, "src/pages", p.file), "utf8").trim();
  const content = `<main>
${body}
</main>
${pageNav(p.page)}`;

  const out = shell
    .replace(/\{\{TITLE\}\}/g, p.title)
    .replace(/\{\{DESC\}\}/g, p.desc)
    .replace(/\{\{PAGE\}\}/g, p.page)
    .replace("{{PRELOAD}}", p.preload ? PRELOAD_HOME : "")
    .replace("{{CONTENT}}", content)
    .replace("{{SCRIPTS}}", p.scripts
      .filter((s) => SCRIPT_MAP[s])
      .map((s) => `<script src="${withVer(SCRIPT_MAP[s])}" defer></script>`)
      .join("\n"))
    .replace(/(href="(?:css\/[a-z-]+\.css|assets\/fonts\/[^"]+|assets\/img\/[^"]+)")/g, (m) => m.replace(/"$/, `?v=${VER}"`));

  fs.writeFileSync(path.join(ROOT, p.file), out, "utf8");
  count++;
  console.log(`  ✓ ${p.file}  (${(Buffer.byteLength(out) / 1024).toFixed(1)} KB)`);
}
console.log(`构建完成：${count} 个页面`);
