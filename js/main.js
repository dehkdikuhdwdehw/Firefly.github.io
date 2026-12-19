/* ==========================================================================
   流萤 · 萤火档案馆  |  main.js
   萤火粒子 / 光标 / 导航 / 滚动动效 / 标签页 / 轮播 / 图集 / 灯箱 / 随机图 / 环境音
   ========================================================================== */
(() => {
  "use strict";

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouch = window.matchMedia("(hover: none)").matches;

  /* ----------------------------------------------------------------------
     1. 加载画面（同一次浏览里只在首次进入时播放）
  ---------------------------------------------------------------------- */
  const loader = $("#loader");
  const hideLoader = () => {
    if (!loader || loader.classList.contains("is-done")) return;
    loader.classList.add("is-done");
    document.body.classList.remove("is-locked");
    setTimeout(() => loader.remove(), 1000);
  };
  let entered = false;
  try { entered = sessionStorage.getItem("ff-seen") === "1"; } catch (_) {}
  if (loader && entered) {
    // 站内翻页：直接进入，不再放加载动画
    loader.remove();
    document.body.classList.remove("is-locked");
  } else {
    try { sessionStorage.setItem("ff-seen", "1"); } catch (_) {}
    document.body.classList.add("is-locked");
    window.addEventListener("load", () => setTimeout(hideLoader, 700));
    setTimeout(hideLoader, 3200); // 兜底
  }

  /* ----------------------------------------------------------------------
     2. 画布：星空 + 萤火 + 指针拖尾
  ---------------------------------------------------------------------- */
  const canvas = $("#fx");
  const ctx = canvas && canvas.getContext("2d", { alpha: true });
  let W = 0, H = 0, DPR = 1;
  let flies = [], stars = [], sparks = [];
  let running = true;

  /* 粒子配色随主题切换：深色是发光的青/黄，浅色要压低亮度才看得见 */
  const PALETTES = {
    dark: { teal: "95,222,210", fire: "232,224,106", star: "200,240,236", starA: 1, core: "255,255,240" },
    light: { teal: "20,132,125", fire: "168,138,20", star: "90,140,136", starA: 0.55, core: "255,255,255" },
  };
  const currentTheme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
  let P = PALETTES[currentTheme()];
  window.addEventListener("ff:theme", (e) => {
    P = PALETTES[e.detail && e.detail.theme === "light" ? "light" : "dark"];
  });

  function resize() {
    if (!canvas) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    buildParticles();
  }

  function buildParticles() {
    const area = W * H;
    const flyCount = reduceMotion ? 0 : Math.round(Math.min(64, Math.max(16, area / 26000)));
    const starCount = Math.round(Math.min(150, Math.max(50, area / 12000)));

    flies = Array.from({ length: flyCount }, () => spawnFly(true));
    stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.25 + 0.25,
      p: Math.random() * Math.PI * 2,
      s: Math.random() * 0.0016 + 0.0004,
      o: Math.random() * 0.5 + 0.2,
    }));
  }

  function spawnFly(anywhere) {
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : H + 20 + Math.random() * 60,
      r: Math.random() * 1.5 + 0.7,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.22 - 0.06,
      p: Math.random() * Math.PI * 2,
      ps: Math.random() * 0.02 + 0.008,
      warm: Math.random() > 0.45,
      alpha: Math.random() * 0.45 + 0.25,
    };
  }

  function addSpark(x, y) {
    if (reduceMotion) return;
    if (sparks.length > 120) sparks.shift();
    sparks.push({
      x, y,
      vx: (Math.random() - 0.5) * 1.1,
      vy: (Math.random() - 0.5) * 1.1 - 0.25,
      life: 1,
      r: Math.random() * 1.6 + 0.6,
      warm: Math.random() > 0.4,
    });
  }

  let t0 = performance.now();
  function frame(now) {
    if (!running) return;
    const dt = Math.min(48, now - t0);
    t0 = now;
    ctx.clearRect(0, 0, W, H);

    // 星点
    for (const s of stars) {
      s.p += s.s * dt;
      const a = s.o * (0.55 + 0.45 * Math.sin(s.p)) * P.starA;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${P.star},${a})`;
      ctx.fill();
    }

    // 萤火
    for (const f of flies) {
      f.p += f.ps * (dt / 16);
      f.x += f.vx * (dt / 16) + Math.sin(f.p) * 0.22;
      f.y += f.vy * (dt / 16) + Math.cos(f.p * 0.8) * 0.18;
      if (f.x < -30) f.x = W + 30;
      if (f.x > W + 30) f.x = -30;
      if (f.y < -40) { f.y = H + 30; f.x = Math.random() * W; }
      if (f.y > H + 40) { f.y = -30; f.x = Math.random() * W; }

      const hue = f.warm ? P.fire : P.teal;
      const pulse = 0.5 + 0.5 * Math.sin(f.p * 1.7);
      const a = f.alpha * (0.35 + 0.65 * pulse);
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 7);
      g.addColorStop(0, `rgba(${hue},${a})`);
      g.addColorStop(0.4, `rgba(${hue},${a * 0.35})`);
      g.addColorStop(1, `rgba(${hue},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 0.9, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${P.core},${Math.min(1, a + 0.25)})`;
      ctx.fill();
    }

    // 拖尾火花
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt / 900;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      s.x += s.vx * (dt / 16);
      s.y += s.vy * (dt / 16);
      s.vy += 0.004 * (dt / 16);
      const hue = s.warm ? P.fire : P.teal;
      const a = s.life * 0.85;
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 6);
      g.addColorStop(0, `rgba(${hue},${a})`);
      g.addColorStop(1, `rgba(${hue},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 6, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(frame);
  }

  if (canvas && ctx && !reduceMotion) {
    resize();
    window.addEventListener("resize", () => { clearTimeout(resize._t); resize._t = setTimeout(resize, 180); });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { running = false; }
      else { running = true; t0 = performance.now(); requestAnimationFrame(frame); }
    });
    requestAnimationFrame(frame);
  } else if (canvas) {
    canvas.style.display = "none";
  }

  /* ----------------------------------------------------------------------
     3. 光标光晕 + 萤火拖尾
  ---------------------------------------------------------------------- */
  const glow = $("#cursorGlow");
  if (!isTouch && glow) {
    document.body.classList.add("has-pointer");
    let gx = window.innerWidth / 2, gy = window.innerHeight / 2, tx = gx, ty = gy, lastSpark = 0;
    window.addEventListener("pointermove", (e) => {
      tx = e.clientX; ty = e.clientY;
      const now = performance.now();
      if (now - lastSpark > 26) { addSpark(tx, ty); lastSpark = now; }
    }, { passive: true });
    (function loopGlow() {
      gx += (tx - gx) * 0.14;
      gy += (ty - gy) * 0.14;
      glow.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
      requestAnimationFrame(loopGlow);
    })();
  }

  /* ----------------------------------------------------------------------
     4. 导航 / 抽屉 / 进度 / 返回顶部 / 滚动高亮
  ---------------------------------------------------------------------- */
  const nav = $("#nav");
  const bar = $("#progressBar");
  const toTop = $("#toTop");
  const drawer = $("#drawer");
  const burger = $("#burger");
  const currentPage = document.body.dataset.page || "";

  // 导航高亮按页面决定（多页站点，不再依赖滚动位置）
  const markActive = () => {
    $$(".nav__links a").forEach((a) => {
      const on = a.dataset.nav === currentPage;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "page");
    });
    $$("#drawer a").forEach((a) => {
      const on = a.getAttribute("href") === currentPage + ".html";
      a.classList.toggle("is-active", on);
    });
  };
  markActive();

  const onScroll = () => {
    const y = window.scrollY || document.documentElement.scrollTop;
    if (nav) nav.classList.toggle("is-stuck", y > 24);
    if (bar) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (max > 0 ? Math.min(100, (y / max) * 100) : 0) + "%";
    }
    if (toTop) toTop.classList.toggle("is-show", y > window.innerHeight * 0.9);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  if (burger && drawer) {
    const setDrawer = (open) => {
      drawer.classList.toggle("is-open", open);
      drawer.setAttribute("aria-hidden", String(!open));
      burger.setAttribute("aria-expanded", String(open));
      document.body.classList.toggle("is-locked", open && !$("#lbx")?.classList.contains("is-open"));
    };
    burger.addEventListener("click", () => setDrawer(!drawer.classList.contains("is-open")));
    drawer.addEventListener("click", (e) => {
      if (e.target === drawer || e.target.closest("a")) setDrawer(false);
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drawer.classList.contains("is-open")) {
        setDrawer(false);
        burger.focus();
      }
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 1024 && drawer.classList.contains("is-open")) setDrawer(false);
    });
  }

  if (toTop) toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }));

  /* ----------------------------------------------------------------------
     5. 滚动出现
  ---------------------------------------------------------------------- */
  const reveals = $$(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("is-visible");
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
    reveals.forEach((el, i) => {
      el.style.transitionDelay = (i % 4) * 60 + "ms";
      io.observe(el);
    });
  } else {
    reveals.forEach((el) => el.classList.add("is-visible"));
  }

  /* ----------------------------------------------------------------------
     6. 英雄区视差
  ---------------------------------------------------------------------- */
  const heroArt = $("#heroArt");
  if (heroArt && !isTouch && !reduceMotion) {
    const hero = $("#home");
    hero.addEventListener("pointermove", (e) => {
      const r = hero.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      heroArt.style.transform = `translate3d(${(-px * 22).toFixed(2)}px, ${(-py * 14).toFixed(2)}px, 0)`;
    });
    hero.addEventListener("pointerleave", () => { heroArt.style.transform = ""; });
  }

  /* ----------------------------------------------------------------------
     7. 技能标签页
  ---------------------------------------------------------------------- */
  const tabBtns = $$(".tabs__bar [role='tab']");
  tabBtns.forEach((btn, i) => {
    btn.addEventListener("click", () => activateTab(i));
    btn.addEventListener("keydown", (e) => {
      let n = null;
      if (e.key === "ArrowRight") n = (i + 1) % tabBtns.length;
      if (e.key === "ArrowLeft") n = (i - 1 + tabBtns.length) % tabBtns.length;
      if (n !== null) { e.preventDefault(); tabBtns[n].focus(); activateTab(n); }
    });
  });
  function activateTab(idx) {
    tabBtns.forEach((b, i) => {
      const on = i === idx;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
      const panel = document.getElementById(b.getAttribute("aria-controls"));
      if (panel) panel.classList.toggle("is-active", on);
    });
  }

  /* ----------------------------------------------------------------------
     8. 轮播：按钮 + 拖拽
  ---------------------------------------------------------------------- */
  $$("[data-carousel]").forEach((root) => {
    const track = $("[data-track]", root);
    if (!track) return;
    const step = () => Math.max(280, track.clientWidth * 0.72);
    $$("[data-car]", root).forEach((btn) => {
      btn.addEventListener("click", () => {
        track.scrollBy({ left: btn.dataset.car === "next" ? step() : -step(), behavior: reduceMotion ? "auto" : "smooth" });
      });
    });

    let down = false, startX = 0, startLeft = 0, moved = 0;
    track.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      down = true; moved = 0;
      startX = e.clientX; startLeft = track.scrollLeft;
      track.classList.add("is-dragging");
      track.setPointerCapture(e.pointerId);
    });
    track.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      moved = Math.max(moved, Math.abs(dx));
      track.scrollLeft = startLeft - dx;
    });
    const end = () => {
      if (!down) return;
      down = false;
      track.classList.remove("is-dragging");
    };
    track.addEventListener("pointerup", end);
    track.addEventListener("pointercancel", end);
    track.addEventListener("pointerleave", end);
    track.addEventListener("click", (e) => {
      if (moved > 8) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  });

  /* ----------------------------------------------------------------------
     9. 图集筛选
  ---------------------------------------------------------------------- */
  const galItems = $$(".gal__item");
  $$(".gal-filters .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $$(".gal-filters .chip").forEach((c) => c.classList.toggle("is-active", c === chip));
      const f = chip.dataset.filter;
      galItems.forEach((it) => {
        it.classList.toggle("is-hidden", !(f === "all" || it.dataset.cat === f));
      });
    });
  });

  /* ----------------------------------------------------------------------
     10. 灯箱
  ---------------------------------------------------------------------- */
  const lbx = $("#lbx");
  const lbxImg = $("#lbxImg");
  const lbxCap = $("#lbxCap");
  let list = [], idx = 0;

  function visibleTriggers() {
    return $$(".lb").filter((el) => {
      const item = el.closest(".gal__item");
      return !item || !item.classList.contains("is-hidden");
    });
  }

  function openLbx(el) {
    list = visibleTriggers();
    idx = Math.max(0, list.indexOf(el));
    renderLbx();
    lbx.classList.add("is-open");
    lbx.setAttribute("aria-hidden", "false");
    document.body.classList.add("is-locked");
  }
  function renderLbx() {
    const el = list[idx];
    if (!el) return;
    const src = el.dataset.lbSrc;
    lbxImg.src = src;
    lbxImg.alt = el.dataset.lbCap || "";
    lbxCap.textContent = el.dataset.lbCap || "";
    const multi = list.length > 1;
    $("#lbxPrev").style.visibility = multi ? "visible" : "hidden";
    $("#lbxNext").style.visibility = multi ? "visible" : "hidden";
  }
  function moveLbx(d) {
    if (!list.length) return;
    idx = (idx + d + list.length) % list.length;
    lbxImg.style.opacity = 0;
    const img = new Image();
    img.onload = () => { renderLbx(); lbxImg.style.opacity = 1; };
    img.onerror = () => { renderLbx(); lbxImg.style.opacity = 1; };
    img.src = list[(idx + list.length) % list.length].dataset.lbSrc;
  }
  function closeLbx() {
    lbx.classList.remove("is-open");
    lbx.setAttribute("aria-hidden", "true");
    document.body.classList.remove("is-locked");
  }

  document.addEventListener("click", (e) => {
    const trigger = e.target.closest(".lb");
    if (trigger) { e.preventDefault(); openLbx(trigger); }
  });
  if (lbx) {
    $("#lbxClose").addEventListener("click", closeLbx);
    $("#lbxPrev").addEventListener("click", () => moveLbx(-1));
    $("#lbxNext").addEventListener("click", () => moveLbx(1));
    lbx.addEventListener("click", (e) => { if (e.target === lbx) closeLbx(); });

    let sx = 0, sy = 0;
    lbx.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    lbx.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) moveLbx(dx > 0 ? -1 : 1);
      else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) closeLbx();
    }, { passive: true });

    window.addEventListener("keydown", (e) => {
      if (!lbx.classList.contains("is-open")) return;
      if (e.key === "Escape") closeLbx();
      if (e.key === "ArrowLeft") moveLbx(-1);
      if (e.key === "ArrowRight") moveLbx(1);
    });
  }

  /* ----------------------------------------------------------------------
     11. 随机流萤图（likefirefly 公开接口 + 本地回退）
  ---------------------------------------------------------------------- */
  const rImg = $("#randomImg");
  const rLoad = $("#randomLoading");
  const rBtn = $("#randomBtn");
  const rOpen = $("#randomOpen");
  const API = "https://photo.likefirefly.com/api?type=" + encodeURIComponent("流萤");
  const LOCAL = [
    "assets/opt/liuhui.webp",
    "assets/opt/bk_portrait.webp",
    "assets/opt/bk_spring.webp",
    "assets/opt/bk_sam_start.webp",
    "assets/opt/bk_sam_fire.webp",
    "assets/opt/official2.webp",
    "assets/opt/wallpaper.webp",
  ];
  let rBusy = false;

  // 预加载：返回 Promise<boolean>
  function loadImg(src, timeout = 8000) {
    return new Promise((resolve) => {
      const im = new Image();
      im.referrerPolicy = "no-referrer";
      let done = false;
      const finish = (ok) => { if (done) return; done = true; resolve(ok); };
      im.onload = () => finish(true);
      im.onerror = () => finish(false);
      setTimeout(() => finish(false), timeout);
      im.src = src;
    });
  }

  function showImg(src, note) {
    // 先把已下载成功的图片写入 <img>，避免二次请求失败
    rImg.src = src;
    rImg.classList.add("is-loaded");
    rLoad.classList.add("is-done");
    if (rOpen) rOpen.href = src;
    if (note) rLoad.querySelector("span").textContent = note;
    rBusy = false;
  }

  async function rollImage() {
    if (!rImg || rBusy) return;
    rBusy = true;
    rLoad.classList.remove("is-done");
    rLoad.querySelector("span").textContent = "点亮点亮…";
    rImg.classList.remove("is-loaded");

    let candidate = "";

    // 1) 官方 JSON 接口（含 CORS 失败时的兜底）
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(API + "&return=json&_=" + Date.now(), { signal: ctrl.signal, mode: "cors" });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (data && data.url) candidate = data.url;
      }
    } catch (_) { /* 跨域被拦截或超时 */ }

    // 2) 直接以图片形式请求接口
    if (!candidate) candidate = API + "&_=" + Date.now();
    if (await loadImg(candidate)) { showImg(candidate); return; }

    // 3) 回退到本站收录图
    const local = LOCAL[Math.floor(Math.random() * LOCAL.length)];
    if (await loadImg(local)) { showImg(local, "接口暂不可用，展示本站收录图"); return; }

    rLoad.querySelector("span").textContent = "图片加载失败，请再试一次";
    rBusy = false;
  }

  if (rBtn) {
    rBtn.addEventListener("click", rollImage);
    // 进入视口后自动拉一张
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((en) => {
        if (en[0].isIntersecting) { rollImage(); io.disconnect(); }
      }, { rootMargin: "160px" });
      io.observe(rBtn);
    } else {
      rollImage();
    }
  }

  /* ----------------------------------------------------------------------
     12. 背景音乐：使一颗心免于哀伤（伴奏）
         优先生成 <audio> 播放本地 mp3；文件不可用时回退到 WebAudio 合成环境音。
         记住开关与播放进度，翻页后接着放。
  ---------------------------------------------------------------------- */
  const audioBtn = $("#audioBtn");
  const BGM_SRC = "assets/audio/firefly-bgm.mp3";
  const BGM_VOL = 0.42;
  const PREF_KEY = "ff-bgm";
  const POS_KEY = "ff-bgm-pos";

  let bgm = null;
  let bgmReady = false;
  let bgmFailed = false;
  let bgmOn = false;
  let fadeTimer = 0;
  let pendingSeek = 0;

  function bgmEl() {
    if (bgm) return bgm;
    bgm = document.createElement("audio");
    bgm.src = BGM_SRC;
    bgm.loop = true;
    bgm.preload = "none";
    bgm.volume = 0;
    bgm.hidden = true;
    bgm.setAttribute("aria-hidden", "true");
    document.body.appendChild(bgm);
    bgm.addEventListener("loadedmetadata", () => {
      if (pendingSeek > 0.5 && isFinite(pendingSeek) && pendingSeek < bgm.duration) {
        try { bgm.currentTime = pendingSeek; } catch (_) {}
      }
      pendingSeek = 0;
      bgmReady = true;
    });
    bgm.addEventListener("canplay", () => { audioBtn && audioBtn.classList.remove("is-loading"); });
    bgm.addEventListener("error", () => {
      bgmFailed = true;
      audioBtn && audioBtn.classList.remove("is-loading");
      if (bgmOn) startSynth();
    });
    return bgm;
  }

  function fadeAudio(to, ms = 900, done) {
    const el = bgmEl();
    cancelAnimationFrame(fadeTimer);
    const from = el.volume;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      const v = from + (to - from) * k;
      try { el.volume = Math.max(0, Math.min(1, v)); } catch (_) {}
      if (k < 1) fadeTimer = requestAnimationFrame(step);
      else if (done) done();
    };
    fadeTimer = requestAnimationFrame(step);
  }

  function setAudioBtn(on) {
    if (!audioBtn) return;
    audioBtn.setAttribute("aria-pressed", String(on));
    audioBtn.title = on ? "背景音乐：使一颗心免于哀伤（点击暂停）" : "背景音乐：使一颗心免于哀伤（点击播放）";
  }

  let gestureArmed = false;
  function armGestureResume() {
    if (gestureArmed) return;
    gestureArmed = true;
    const kick = () => {
      window.removeEventListener("pointerdown", kick);
      window.removeEventListener("keydown", kick);
      gestureArmed = false;
      if (bgmOn) startBgm();
    };
    window.addEventListener("pointerdown", kick, { once: true });
    window.addEventListener("keydown", kick, { once: true });
  }

  async function startBgm() {
    if (bgmFailed) { startSynth(); return; }
    const el = bgmEl();
    if (!el.paused && el.volume > 0.01) return;
    bgmOn = true;
    setAudioBtn(true);
    if (!bgmReady) audioBtn && audioBtn.classList.add("is-loading");
    try {
      await el.play();
      audioBtn && audioBtn.classList.remove("is-loading");
      fadeAudio(BGM_VOL, 1200);
    } catch (err) {
      audioBtn && audioBtn.classList.remove("is-loading");
      if (err && err.name === "NotAllowedError") {
        // 自动播放被拦：等一次真实交互再放
        armGestureResume();
      } else {
        bgmFailed = true;
        startSynth();
      }
    }
  }

  function stopBgm() {
    bgmOn = false;
    setAudioBtn(false);
    const el = bgmEl();
    fadeAudio(0, 700, () => { if (!bgmOn) { try { el.pause(); } catch (_) {} } });
    stopSynth();
  }

  function toggleBgm() {
    if (bgmOn) { stopBgm(); try { localStorage.setItem(PREF_KEY, "0"); } catch (_) {} }
    else { startBgm(); try { localStorage.setItem(PREF_KEY, "1"); } catch (_) {} }
  }

  /* ---- 视频播放时让背景音乐暂停，结束后恢复 ---- */
  let bgmHeldByVideo = false;
  let bgmHoldTimer = 0;

  function holdBgmForVideo(seconds) {
    // 兜底计时：按分P时长 + 1.5 秒缓冲（iframe 跨域，拿不到真正的 ended 事件）
    const sec = seconds > 0 ? seconds : 600;
    clearTimeout(bgmHoldTimer);
    bgmHoldTimer = setTimeout(releaseBgmFromVideo, Math.max(8, sec) * 1000 + 1500);

    if (!bgmOn || bgmHeldByVideo) return;
    bgmHeldByVideo = true;
    if (bgm && !bgm.paused) {
      fadeAudio(0, 400, () => { if (bgmHeldByVideo && bgm) { try { bgm.pause(); } catch (_) {} } });
    }
    stopSynth();
  }

  function releaseBgmFromVideo() {
    clearTimeout(bgmHoldTimer);
    bgmHoldTimer = 0;
    if (!bgmHeldByVideo) return;
    bgmHeldByVideo = false;
    if (bgmOn) startBgm();
  }

  /* ---- WebAudio 兜底合成（原「萤火夜曲」）---- */
  let AC = null, master = null, pad = [], noiseSrc = null, chimeTimer = null, synthPlaying = false;

  function buildAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    AC = new Ctx();
    master = AC.createGain();
    master.gain.value = 0;
    master.connect(AC.destination);

    // 低频铺底
    const lp = AC.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 720;
    lp.Q.value = 0.6;
    lp.connect(master);

    [110, 164.81, 220].forEach((f, i) => {
      const o = AC.createOscillator();
      o.type = i === 2 ? "sine" : "triangle";
      o.frequency.value = f;
      const g = AC.createGain();
      g.gain.value = 0.05 / (i + 1);
      // 缓慢起伏
      const lfo = AC.createOscillator();
      lfo.frequency.value = 0.03 + i * 0.017;
      const lg = AC.createGain();
      lg.gain.value = 0.025 / (i + 1);
      lfo.connect(lg).connect(g.gain);
      lfo.start();
      o.connect(g).connect(lp);
      o.start();
      pad.push(o, lfo);
    });

    // 夜风（噪声）
    const len = AC.sampleRate * 3;
    const buf = AC.createBuffer(1, len, AC.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.2;
    }
    noiseSrc = AC.createBufferSource();
    noiseSrc.buffer = buf;
    noiseSrc.loop = true;
    const nf = AC.createBiquadFilter();
    nf.type = "bandpass";
    nf.frequency.value = 640;
    nf.Q.value = 0.7;
    const ng = AC.createGain();
    ng.gain.value = 0.16;
    noiseSrc.connect(nf).connect(ng).connect(master);
    noiseSrc.start();
    return true;
  }

  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  function chime() {
    if (!AC || !master || !synthPlaying) return;
    const f = SCALE[Math.floor(Math.random() * SCALE.length)];
    const t = AC.currentTime;
    const o = AC.createOscillator();
    const g = AC.createGain();
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 2.8);
    chimeTimer = setTimeout(chime, 1800 + Math.random() * 4200);
  }

  function startSynth() {
    try {
      if (!AC && !buildAudio()) return;
      synthPlaying = true;
      setAudioBtn(true);
      if (audioBtn) audioBtn.title = "合成环境音（音乐文件不可用）";
      try {
        const p = AC.resume();
        if (p && typeof p.then === "function") p.catch(() => {});
      } catch (_) {}
      master.gain.cancelScheduledValues(AC.currentTime);
      master.gain.setTargetAtTime(0.5, AC.currentTime, 1.2);
      clearTimeout(chimeTimer);
      chimeTimer = setTimeout(chime, 900);
    } catch (_) {}
  }

  function stopSynth() {
    if (!synthPlaying) return;
    synthPlaying = false;
    clearTimeout(chimeTimer);
    if (master && AC) {
      master.gain.setTargetAtTime(0, AC.currentTime, 0.5);
      setTimeout(() => { if (!synthPlaying && AC) AC.suspend().catch(() => {}); }, 1400);
    }
  }

  /* ---- 接线 ---- */
  if (audioBtn) {
    audioBtn.addEventListener("click", toggleBgm);

    // 记住进度：翻页后接着放（浏览器只允许在交互后播放，所以这里只清位不主动放）
    const savePos = () => {
      try {
        if (bgm && !bgm.paused) sessionStorage.setItem(POS_KEY, String(bgm.currentTime));
      } catch (_) {}
    };
    window.addEventListener("pagehide", savePos);
    window.addEventListener("beforeunload", savePos);
    document.addEventListener("visibilitychange", () => { if (document.hidden) savePos(); });

    // 上次是开启状态：先尝试续播，被拦就等第一次点击/按键
    let pref = null;
    try { pref = localStorage.getItem(PREF_KEY); } catch (_) {}
    try { pendingSeek = Number(sessionStorage.getItem(POS_KEY) || 0) || 0; } catch (_) {}
    if (pref === "1") {
      bgmOn = true;
      setAudioBtn(true);
      armGestureResume();
      startBgm(); // 有媒体播放权限时会直接续上；被拦就等上面的手势
    } else {
      setAudioBtn(false);
    }
  }

  /* ----------------------------------------------------------------------
     12.5 视频卡片：先显示封面 + 播放按钮，点击后才注入 B 站播放器（省流量、不卡首屏）
          多P 视频在卡片内切换（日/英/韩、第一日/第二日/第三日），不跳出页面。
          播放时暂停背景音乐，按分P时长计时结束后恢复。
  ---------------------------------------------------------------------- */
  function toSeconds(t) {
    const m = /^(\d+):(\d{2})$/.exec(String(t || "").trim());
    return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : 0;
  }

  $$("[data-video-card]").forEach((card) => {
    const poster = card.querySelector(".video-card__poster");
    const durEl = card.querySelector(".video-card__dur");
    const pages = $$(".video-page", card);
    if (!poster || !card.dataset.videoSrc) return;

    const withAutoplay = (s) => s + (s.includes("?") ? "&" : "?") + "autoplay=1";

    function playVideo(src) {
      // 同一时间只留一个播放器：其他卡片里的 iframe 卸掉，避免声音叠在一起
      $$("[data-video-card].is-playing").forEach((other) => {
        if (other === card) return;
        const f = other.querySelector("iframe");
        if (f) f.remove();
        other.classList.remove("is-playing");
        const p = other.querySelector(".video-card__poster");
        if (p) { p.removeAttribute("aria-hidden"); p.tabIndex = 0; }
      });

      let iframe = card.querySelector("iframe");
      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.title = card.dataset.videoTitle || "官方视频";
        iframe.setAttribute("allowfullscreen", "true");
        iframe.setAttribute("allow", "fullscreen; autoplay; encrypted-media");
        iframe.setAttribute("scrolling", "no");
        iframe.setAttribute("frameborder", "0");
        iframe.setAttribute("referrerpolicy", "origin");
        card.appendChild(iframe);
        card.classList.add("is-playing");
        poster.setAttribute("aria-hidden", "true");
        poster.tabIndex = -1;
      }
      iframe.src = withAutoplay(src);
      holdBgmForVideo(toSeconds(durEl ? durEl.textContent : ""));
    }

    poster.addEventListener("click", () => {
      if (card.classList.contains("is-playing")) return;
      playVideo(card.dataset.videoSrc);
    });

    pages.forEach((btn) => {
      btn.addEventListener("click", () => {
        pages.forEach((b) => {
          b.classList.toggle("is-active", b === btn);
          b.setAttribute("aria-selected", String(b === btn));
        });
        const src = btn.dataset.pageSrc || card.dataset.videoSrc;
        card.dataset.videoSrc = src;
        if (btn.dataset.pageDur && durEl) durEl.textContent = btn.dataset.pageDur;
        // 正在播放时换页：直接换 iframe 的地址
        if (card.classList.contains("is-playing")) playVideo(src);
      });
    });
  });

  /* ----------------------------------------------------------------------
     13. 站内锚点平滑滚动（考虑固定导航高度）
  ---------------------------------------------------------------------- */
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute("href");
    if (!id || id === "#") return;
    const target = document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    const top = target.getBoundingClientRect().top + window.scrollY - (parseInt(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 64) - 6;
    window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? "auto" : "smooth" });
    history.replaceState(null, "", id);
  });
})();
