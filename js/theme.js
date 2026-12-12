/* ==========================================================================
   流萤 · 萤火档案馆  |  theme.js
   深色「夜萤」/ 浅色「晨光」双主题：跟随系统 + 手动切换 + 本地记忆
   ========================================================================== */
(() => {
  "use strict";

  const KEY = "ff-theme";
  const root = document.documentElement;
  const btn = document.getElementById("themeBtn");
  const meta = document.querySelector('meta[name="theme-color"]');
  const mq = window.matchMedia("(prefers-color-scheme: light)");

  const META_COLOR = { dark: "#06171b", light: "#eef5f2" };

  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (_) {}

  function apply(theme, persist) {
    const t = theme === "light" ? "light" : "dark";
    root.dataset.theme = t;
    if (persist) {
      try { localStorage.setItem(KEY, t); } catch (_) {}
      saved = t;
    }
    if (btn) {
      btn.setAttribute("aria-pressed", String(t === "light"));
      btn.title = t === "light" ? "切换深色主题（夜萤）" : "切换浅色主题（晨光）";
      btn.setAttribute("aria-label", btn.title);
    }
    if (meta) meta.setAttribute("content", META_COLOR[t]);
    window.dispatchEvent(new CustomEvent("ff:theme", { detail: { theme: t } }));
  }

  // 首屏：<head> 里的内联脚本已经写过 data-theme，这里只补 UI 状态
  apply(root.dataset.theme === "light" ? "light" : "dark", false);

  if (btn) {
    btn.addEventListener("click", () => {
      apply(root.dataset.theme === "light" ? "dark" : "light", true);
    });
  }

  // 用户没手动选过时，跟随系统变化
  const onSystemChange = (e) => {
    if (!saved) apply(e.matches ? "light" : "dark", false);
  };
  if (mq.addEventListener) mq.addEventListener("change", onSystemChange);
  else if (mq.addListener) mq.addListener(onSystemChange);

  // 快捷键：Shift + D
  window.addEventListener("keydown", (e) => {
    if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "D" || e.key === "d")) {
      const el = document.activeElement;
      if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName)) return;
      apply(root.dataset.theme === "light" ? "dark" : "light", true);
    }
  });
})();
