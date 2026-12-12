/* ==========================================================================
   流萤 · 萤火档案馆  |  chat.js
   两套引擎：
     · 台词模式 —— 关键词匹配 + 打字机，纯本地，不联网
     · AI 模式   —— 经本机 server.mjs 代理到 DeepSeek，流式输出
   登录凭据由服务端保管，前端只拿一个 HttpOnly 会话 Cookie。
   ========================================================================== */
(() => {
  "use strict";

  const log = document.getElementById("chatLog");
  const form = document.getElementById("chatForm");
  const input = document.getElementById("chatInput");
  const quick = document.getElementById("quickChips");
  if (!log || !form || !input) return;

  const AVATAR = "assets/img/icon_liuhui.png";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s) => document.querySelector(s);

  /* ================================================================ 台词库 */
  const INTENTS = [
    {
      k: ["你是谁", "介绍", "认识", "名字", "叫什么", "流萤"],
      a: [
        "你好，我叫「流萤」。……抱歉，刚才那句话是不是太正式了？我只是想好好介绍自己。",
        "「流萤」这个名字，源自一种名为「火萤」的生物。在阳光下，它们只是普通的飞虫；但到了夜晚，它们的光芒会比星星更耀眼。",
        "我是星核猎手的成员，平时……嗯，大部分时候，你见到的应该是「萨姆」。",
      ],
    },
    {
      k: ["萨姆", "机甲", "装甲", "变形", "铁骑"],
      a: [
        "「萨姆」是我生命的摇篮，也曾是我存在的意义……「兵器」。虽然现在，我更希望以「流萤」的身份认识这个世界。",
        "火萤Ⅳ型战略强袭装甲——格拉默苍穹战线的铁骑。在别人眼里它是对抗虫群的兵器，但对我来说，它并不该是我的全部。",
        "完全燃烧的时候，动力炉里能量的性质会发生变化。那是我的意志，被烧成了形态。",
      ],
    },
    {
      k: ["失熵", "病", "身体", "寿命", "老", "消失"],
      a: [
        "失熵症……物理结构会不可逆地慢慢解离。旁人几乎察觉不到，只是我总比别人慢一点点，然后越来越慢。",
        "这是格拉默留在我们基因里的「保险」。不过——我已经习惯和它一起生活了。",
        "所以我格外珍惜当下。能看见的风景、能尝到的甜味，我都想好好记住。",
      ],
    },
    {
      k: ["愿望", "心愿", "想要", "希望", "梦想"],
      a: [
        "我想去学校。那是同龄人聚集的地方，也许能结交一些志趣相投的同伴。",
        "安安心心地进入梦乡、用零花钱买很多可爱的小玩意、当个甜点品鉴师……听起来是不是有点太普通了？",
        "我相信终有一天，我一定会为自己的「剧本」添上新的注脚。",
      ],
    },
    {
      k: ["梦", "做梦", "睡着", "睡眠"],
      a: [
        "我没有做梦的机能，需要的睡眠时间也比常人更短。所以每个夜晚，我都会在屋顶静静看着星海。",
        "在匹诺康尼，梦是可以走进去的地方。为了抵达那里，我付出的代价……堪比「死亡」。",
        "「这就是…梦？」——第一次睁开眼看见匹诺康尼时，我这样问自己。",
      ],
    },
    {
      k: ["蛋糕", "吃", "甜点", "好吃", "橡木"],
      a: [
        "橡木蛋糕卷！在匹诺康尼的日子，我每天都会吃一个，从第一天到最后一天。",
        "有一次我想用「萨姆」的热能给开拓者烤个蛋糕……火力太强了，已经烧焦三个。",
        "甜点总是让人感到快乐。下次要不要一起去钟表餐厅？",
      ],
    },
    {
      k: ["同伴", "卡芙卡", "刃", "银狼", "星核猎手"],
      a: [
        "星核猎手的各位都是很有个性的人。银狼会带我体验各种新奇的事物，不过她总说我的游戏方式和她不太一样。",
        "刃不太爱说话，我们的交流大多限于「剧本」。但谈到和生命有关的话题时，他似乎比平时健谈。",
        "卡芙卡很照顾我，也时常会同我谈心。她很少提及自己的过去……我其实，对她一无所知。",
      ],
    },
    {
      k: ["末光", "终末", "格拉默女皇", "遗产"],
      a: [
        "末光吗……「破茧燃尽之处，即是黎明」。那是我接过无名域的格拉默遗产之后的样子。",
        "「久别啦。这一次，不以星核猎手或格拉默女皇的身份，我想自己书写『流萤』的故事。」",
        "飞萤易逝，宿命如影随形。但万千骑士化为双翼——我向明日支取火焰。",
      ],
    },
    {
      k: ["匹诺康尼", "钟表", "白日梦", "酒店", "黄金的时刻"],
      a: [
        "匹诺康尼愿意接纳我。那里的天空、灯火和航船，我看了很久很久。",
        "在筑梦边境的天台上，有一个属于我的秘密据点。那里离梦中的天空最近。",
        "第一次去的时候，我被猎犬家系当成了偷渡犯。要不是你替我解围……",
      ],
    },
    {
      k: ["死亡", "剧本", "艾利欧", "命运"],
      a: [
        "艾利欧的剧本里，我会有三次死亡。第一次是被「沉眠」的翼刃贯穿；第二次，是为了把情报带回现实。",
        "第三次……是一场烟花。我想，那大概是最好的结局方式了。",
        "命运只有一种，但在那之前，我想知道自己还能做什么，以及有没有这个权利。",
      ],
    },
    {
      k: ["星", "萤火", "夜晚", "看"],
      a: [
        "它们虽然是渺小的生命，但在夜晚，它们比星星更耀眼。",
        "从踏上战场那一天起，我就明白燃烧的羽翼终会有熄灭的时候。我只希望，在回到大地之前，能看一眼天空中那最为明亮的光。",
        "夜里看星海的时候，世界很安静。安静到……连自己的心跳都能听见。",
      ],
    },
    {
      k: ["喜欢", "爱好", "兴趣", "讨厌"],
      a: [
        "我喜欢去植物繁茂的郊外，用双手触碰充满生命力的世界。",
        "手账本是个好东西，能把发生过的事留下来。我很爱惜它。",
        "说不上讨厌什么……硬要说的话，是蜘蛛和蜚蠊。它们总跟着萤火虫一起来。",
      ],
    },
    {
      k: ["台词", "说一句", "语音", "唱", "念"],
      a: [
        "「尽情燃烧吧，为了格拉默的未来……为了，女皇陛下……」——这句，我大概永远忘不掉。",
        "「为战而生，为生而战！」",
        "「它们或许会扑向火烛，或许会突然老化。但在那之前的每一个夜晚，它们的光芒会比星星更耀眼。」",
      ],
    },
    {
      k: ["你好", "在吗", "嗨", "早上好", "晚上好"],
      a: [
        "你好呀。今天也来看星星吗？",
        "在的。……嗯，我一直都在。",
        "要不要一起走走？我知道一条路，尽头能看见很亮的光。",
      ],
    },
    {
      k: ["谢谢", "感谢", "辛苦了"],
      a: [
        "该说谢谢的是我。谢谢你，愿意听我说这么多。",
        "不用客气。……不过，被道谢的时候，心里会有点暖。",
      ],
    },
    {
      k: ["再见", "晚安", "下次", "拜拜"],
      a: [
        "晚安。愿你今晚，也能做一个好梦。",
        "那就下次见啦。我会在这里，等萤火亮起来的时候。",
      ],
    },
    {
      k: ["几岁", "年龄", "身高", "体重", "生日"],
      a: [
        "这个问题……有点难回答呢。作为兵器诞生的我，年龄该怎么算才好？",
        "比起这些，我更想知道——在你眼里，我是什么样的呢？",
      ],
    },
  ];

  const FALLBACK = [
    "嗯……我好像没有完全听懂。不过没关系，你可以再说得具体一点吗？",
    "这个问题有点突然呢。让我想一想……（她低头看了看手里的手账本）",
    "「你可能不知道自己有个坏习惯：每当使用疑问语气的时候，其实心里早就做好决定了。」——银狼这样说过我，你会不会也是？",
    "如果不知道怎么开口，我们可以先从很简单的事聊起。比如——今天的天空，是什么颜色的？",
  ];

  const used = new Map();
  let greeted = false;
  let busy = false;

  const pick = (arr, key) => {
    if (arr.length === 1) return arr[0];
    const prev = used.get(key) || [];
    const pool = arr.filter((x) => !prev.includes(x));
    const choice = (pool.length ? pool : arr)[Math.floor(Math.random() * (pool.length ? pool.length : arr.length))];
    used.set(key, [...prev, choice].slice(-Math.max(1, arr.length - 1)));
    return choice;
  };

  const match = (text) => {
    const t = text.toLowerCase().replace(/\s+/g, "");
    let best = null, bestScore = 0;
    for (const it of INTENTS) {
      let score = 0;
      for (const k of it.k) if (t.includes(k.toLowerCase())) score += k.length >= 3 ? 3 : 2;
      if (score > bestScore) { bestScore = score; best = it; }
    }
    return bestScore > 0 ? best : null;
  };

  /* ================================================================ 渲染 */
  const scrollLog = () => { log.scrollTop = log.scrollHeight; };

  function bubble(text, mine) {
    const wrap = document.createElement("div");
    wrap.className = "msg" + (mine ? " msg--me" : "");
    if (!mine) {
      const av = document.createElement("div");
      av.className = "msg__av";
      av.innerHTML = `<img src="${AVATAR}" alt="" />`;
      wrap.appendChild(av);
    }
    const b = document.createElement("div");
    b.className = "msg__bubble";
    b.textContent = text;
    wrap.appendChild(b);
    log.appendChild(wrap);
    scrollLog();
    return b;
  }

  function notice(text) {
    const p = document.createElement("p");
    p.className = "chat__notice";
    p.textContent = text;
    log.appendChild(p);
    scrollLog();
  }

  function typing() {
    const wrap = document.createElement("div");
    wrap.className = "msg";
    wrap.innerHTML = `<div class="msg__av"><img src="${AVATAR}" alt="" /></div>
      <div class="msg__bubble"><span class="msg__typing"><i></i><i></i><i></i></span></div>`;
    log.appendChild(wrap);
    scrollLog();
    return wrap;
  }

  function typeInto(el, text, done) {
    if (reduceMotion) { el.textContent = text; done && done(); return; }
    el.textContent = "";
    let i = 0;
    const step = () => {
      i += 1;
      el.textContent = text.slice(0, i);
      scrollLog();
      if (i < text.length) setTimeout(step, /[。！？…，、]/.test(text[i - 1]) ? 110 : 30);
      else if (done) done();
    };
    step();
  }

  /* ================================================================ 台词模式 */
  function replyLocal(text) {
    const t = text || pick(FALLBACK, "fallback");
    const think = typing();
    const delay = reduceMotion ? 120 : Math.min(1100, 320 + t.length * 14);
    setTimeout(() => {
      think.remove();
      const b = bubble("", false);
      busy = true;
      typeInto(b, t, () => { busy = false; });
    }, delay);
  }

  /* ================================================================ AI 状态 */
  /* 两种接法：
       server —— 本机 server.mjs 代理，Key 只在服务端
       byok   —— 在线版自带 Key，浏览器直连 api.deepseek.com（DeepSeek 支持跨域） */
  const API_BASE = (() => {
    try { return (localStorage.getItem("ff-api-base") || "https://api.deepseek.com").replace(/\/+$/, ""); }
    catch (_) { return "https://api.deepseek.com"; }
  })();

  const AI = {
    available: false,      // 本机服务在不在
    authed: false,         // 服务端登录态
    byok: false,           // 自带 Key 模式
    key: "",
    model: "",
    hasEnvKey: false,
    history: [],           // [{role, content}]
    streaming: false,
    abort: null,
  };

  const KEY_SESSION = "ff-key-s";
  const KEY_LOCAL = "ff-key-l";

  function readStoredKey() {
    try {
      const k = sessionStorage.getItem(KEY_SESSION) || localStorage.getItem(KEY_LOCAL) || "";
      return /^sk-[A-Za-z0-9_\-]{10,}$/.test(k) ? k : "";
    } catch (_) { return ""; }
  }
  function saveKey(key, remember) {
    try {
      sessionStorage.setItem(KEY_SESSION, key);
      if (remember) localStorage.setItem(KEY_LOCAL, key);
      else localStorage.removeItem(KEY_LOCAL);
    } catch (_) {}
  }
  function clearKey() {
    try { sessionStorage.removeItem(KEY_SESSION); localStorage.removeItem(KEY_LOCAL); } catch (_) {}
    AI.key = "";
    AI.byok = false;
  }

  const els = {
    modeBtns: Array.from(document.querySelectorAll(".mode-btn")),
    badge: $("#chatBadge"),
    login: $("#chatLogin"),
    qr: $("#qrBox"),
    hint: $("#loginHint"),
    status: $("#loginStatus"),
    refresh: $("#loginRefresh"),
    env: $("#loginEnv"),
    out: $("#loginOut"),
    note: $("#loginNote"),
    chatNote: $("#chatNote"),
    title: $("#loginTitle"),
    qrWrap: $("#loginQrWrap"),
    serverBlock: $("#loginServerBlock"),
    byokBlock: $("#loginByok"),
    keyInput: $("#byokKey"),
    keyRemember: $("#byokRemember"),
    keyConnect: $("#byokConnect"),
    keyReveal: $("#byokReveal"),
    keyErr: $("#byokError"),
  };

  let mode = "local";
  let pollTimer = null;

  // 尽早绑定模式切换，避免脚本执行前的点击落空
  els.modeBtns.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

  function setMode(next) {
    mode = next;
    els.modeBtns.forEach((b) => {
      const on = b.dataset.mode === next;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    form.classList.toggle("is-ai", next === "ai");
    updateBadge();
    if (next === "ai") {
      els.chatNote.textContent = AI.byok
        ? "AI 模式 · 自带 Key · 请求直接从你的浏览器发往 api.deepseek.com"
        : "AI 模式 · 本机 server.mjs 代理到 DeepSeek · Key 只存在服务端";
      input.placeholder = "试试问她：今天有点累，能陪我说说话吗";
      ensureLogin(true);
    } else {
      els.chatNote.textContent = "台词模式 · 完全本地 · 内容取自官方语音与人物设定";
      input.placeholder = "对她说点什么…（Enter 发送）";
      hideLogin();
    }
  }

  function updateBadge() {
    if (!els.badge) return;
    if (mode === "local") {
      els.badge.textContent = "本地台词引擎";
      els.badge.dataset.tone = "local";
    } else if (AI.byok) {
      els.badge.textContent = "DeepSeek · 自带 Key";
      els.badge.dataset.tone = "ai";
    } else if (!AI.available && !AI.byok) {
      els.badge.textContent = "待连接";
      els.badge.dataset.tone = "warn";
    } else if (!AI.available) {
      els.badge.textContent = "AI 不可用";
      els.badge.dataset.tone = "warn";
    } else if (!AI.authed) {
      els.badge.textContent = "待登录";
      els.badge.dataset.tone = "warn";
    } else if (AI.model === "mock-stream") {
      els.badge.textContent = "演示模式（非真实模型）";
      els.badge.dataset.tone = "warn";
    } else {
      els.badge.textContent = "DeepSeek · " + (AI.model || "deepseek-chat");
      els.badge.dataset.tone = "ai";
    }
  }

  async function refreshStatus() {
    const fileMode = location.protocol === "file:";
    try {
      const r = await fetch("api/status", {
        headers: { accept: "application/json" },
        cache: "no-store",
      });
      if (!r.ok) throw new Error("http " + r.status);
      const d = await r.json();
      AI.available = Boolean(d.server);
      AI.authed = Boolean(d.authed);
      AI.model = d.model || "";
      AI.hasEnvKey = Boolean(d.hasEnvKey);
    } catch (_) {
      AI.available = false;
      AI.authed = false;
    }
    AI.fileMode = fileMode;
    // 没有本机服务时，看有没有存过 BYOK Key
    if (!AI.available) {
      const stored = readStoredKey();
      AI.byok = Boolean(stored);
      AI.key = stored;
    }
    if (els.modeBtns[1]) {
      const usable = AI.available || AI.byok;
      // 不要 disabled：随时可点开，由面板说明怎么连
      els.modeBtns[1].classList.toggle("is-offline", !usable);
      els.modeBtns[1].setAttribute("aria-disabled", "false");
      els.modeBtns[1].title = AI.available
        ? "使用本机服务里的 DeepSeek 账号"
        : (AI.byok ? "已填入自带 Key，点此进入 AI 模式" : "填入你自己的 DeepSeek API Key 即可使用");
      if (!usable && mode === "ai") { /* 面板会给出引导 */ }
    }
    // 底部说明按实际接法更新
    if (mode === "ai" && els.chatNote) {
      els.chatNote.textContent = AI.byok
        ? "AI 模式 · 自带 Key · 请求直接从你的浏览器发往 api.deepseek.com"
        : (AI.available
            ? "AI 模式 · 本机 server.mjs 代理到 DeepSeek · Key 只存在服务端"
            : "AI 模式 · 在线版需要填入你自己的 DeepSeek API Key");
    }
    updateBadge();
    return AI;
  }

  /* ================================================================ 登录面板 */
  function showLogin(scrollIntoView = false) {
    if (!els.login) return;
    els.login.hidden = false;
    els.login.classList.add("is-open");
    const useServer = AI.available;
    // 两块内容互斥显示：本机服务（扫码）/ 在线（自带 Key）
    if (els.login) els.login.classList.toggle("is-byok", !useServer);
    if (els.serverBlock) els.serverBlock.hidden = !useServer;
    if (els.qrWrap) els.qrWrap.hidden = !useServer;
    if (els.byokBlock) els.byokBlock.hidden = useServer;
    els.out.hidden = !AI.authed;
    els.env.hidden = !AI.hasEnvKey || AI.authed;
    if (scrollIntoView) {
      requestAnimationFrame(() => {
        try {
          els.login.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
        } catch (_) {}
      });
    }
  }

  function hideLogin() {
    if (!els.login) return;
    els.login.hidden = true;
    els.login.classList.remove("is-open");
    stopPoll();
  }

  function stopPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  async function ensureLogin(fromClick = false) {
    const st = await refreshStatus();

    // ① 有本机服务：走原来的扫码流程
    if (st.available) {
      if (els.title) els.title.textContent = "扫码登录 DeepSeek";
      els.refresh.hidden = false;
      els.refresh.textContent = "刷新二维码";
      if (st.authed) { hideLogin(); if (!greeted) greet(); return; }
      showLogin(fromClick);
      startPairing();
      return;
    }

    // ② 没服务但有自带 Key：直接可用
    if (st.byok) {
      hideLogin();
      els.chatNote.textContent = "AI 模式 · 自带 Key · 请求直接从你的浏览器发往 api.deepseek.com";
      updateBadge();
      if (!greeted) greet();
      return;
    }

    // ③ 都没有：展示「在线模式：填自己的 Key」
    showLogin(fromClick);
    if (els.title) els.title.textContent = "在线模式 · 填入你自己的 DeepSeek API Key";
    if (els.status) {
      els.status.textContent = "";         // 具体说明放在 byok 块里，避免重复
      els.status.dataset.tone = "";
    }
    if (els.keyErr) els.keyErr.textContent = "";
    if (els.keyInput && !els.keyInput.value && st.fileMode) {
      els.keyErr.textContent = "（提示：当前是 file:// 方式打开的，在线模式建议用线上地址 https://dehkdikuhdwdehw.github.io/Firefly.github.io/chat.html）";
      els.keyErr.dataset.tone = "warn";
    }
  }

  async function startPairing() {
    stopPoll();
    if (els.qr) els.qr.innerHTML = "";
    els.hint.textContent = "用手机扫一扫";
    els.status.textContent = "正在生成二维码…";
    els.status.dataset.tone = "";
    try {
      const r = await fetch("api/pair/new", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "生成失败");
      renderQR(d.url);
      if (els.qr) els.qr.dataset.token = d.token;
      els.hint.textContent = d.lan ? "用手机扫一扫" : "本机访问：请在同一设备打开";
      els.status.textContent = d.lan
        ? "二维码 5 分钟内有效 · 手机需与电脑同一 Wi-Fi"
        : "未检测到局域网地址，只能在本机打开二维码链接";
      if (d.hasEnvKey && !AI.authed) els.env.hidden = false;
      pollPair(d.token);
    } catch (err) {
      els.status.textContent = "二维码生成失败：" + err.message;
      els.status.dataset.tone = "warn";
    }
  }

  function renderQR(text) {
    if (!els.qr) return;
    els.qr.classList.remove("is-empty");
    els.qr.innerHTML = "";
    if (typeof window.qrcode !== "function") {
      els.qr.textContent = "二维码组件未加载";
      return;
    }
    try {
      const qr = window.qrcode(0, "M");
      qr.addData(text);
      qr.make();
      els.qr.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      const svg = els.qr.querySelector("svg");
      if (svg) { svg.removeAttribute("width"); svg.removeAttribute("height"); svg.style.width = "100%"; svg.style.height = "auto"; }
    } catch (err) {
      els.qr.textContent = "二维码生成出错";
    }
  }

  function pollPair(token) {
    stopPoll();
    let tries = 0;
    pollTimer = setInterval(async () => {
      tries += 1;
      if (tries > 150) { stopPoll(); return; }
      try {
        const r = await fetch("api/pair/status?token=" + encodeURIComponent(token), { headers: { accept: "application/json" } });
        const d = await r.json();
        if (d.state === "approved") {
          stopPoll();
          AI.authed = true;
          els.status.textContent = "已登录，开始聊吧";
          els.status.dataset.tone = "ok";
          hideLogin();
          updateBadge();
          notice("已连接 DeepSeek（" + (AI.model || "deepseek-chat") + "）。Key 只保存在本机服务端。");
          if (!greeted) greet();
        } else if (d.state === "expired") {
          stopPoll();
          els.status.textContent = "二维码已过期，点「刷新二维码」再来一次";
          els.status.dataset.tone = "warn";
        }
      } catch (_) { /* 网络抖动，继续轮询 */ }
    }, 2000);
  }

  els.refresh?.addEventListener("click", () => {
    if (!AI.available) { ensureLogin(true); return; }
    startPairing();
  });

  els.env?.addEventListener("click", async () => {
    try {
      const r = await fetch("api/login/env", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "登录失败");
      AI.authed = true;
      hideLogin();
      updateBadge();
      notice("已用本机环境变量里的 Key 登录。");
      if (!greeted) greet();
    } catch (err) {
      els.status.textContent = err.message;
      els.status.dataset.tone = "warn";
    }
  });

  els.out?.addEventListener("click", async () => {
    try {
      await fetch("api/logout?forget=1", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    } catch (_) {}
    AI.authed = false;
    AI.history = [];
    clearKey();
    updateBadge();
    startPairing();
    showLogin();
  });

  /* ================================================================ AI 对话 */
  async function sendAI(text) {
    bubble(text, true);
    AI.history.push({ role: "user", content: text });
    if (AI.history.length > 16) AI.history = AI.history.slice(-16);

    const think = typing();
    const ctrl = new AbortController();
    AI.abort = ctrl;
    AI.streaming = true;
    busy = true;

    let target = null;
    let acc = "";
    let failed = null;

    try {
      // 两种传输：自带 Key 直连 DeepSeek，或经本机代理
      const res = AI.byok
        ? await fetch(API_BASE + "/chat/completions", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: "Bearer " + AI.key,
            },
            body: JSON.stringify({
              model: "deepseek-chat",
              stream: true,
              temperature: 1.0,
              max_tokens: 800,
              messages: [{ role: "system", content: window.FF_PERSONA || "" }, ...AI.history],
            }),
            signal: ctrl.signal,
          })
        : await fetch("api/chat", {
            method: "POST",
            headers: { "content-type": "application/json", accept: "text/event-stream" },
            body: JSON.stringify({ messages: AI.history }),
            signal: ctrl.signal,
          });

      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const detail = (d && d.error && (d.error.message || d.error)) || d.error || "";
        throw new Error((detail ? detail + " " : "") || "HTTP " + res.status);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          const t = line.trim();
          if (!t || t.startsWith(":") || !t.startsWith("data:")) continue;
          const payload = t.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          let j;
          try { j = JSON.parse(payload); } catch (_) { continue; }
          if (j.error) throw new Error(j.error.message || j.error);
          // 本机代理是 {t}，DeepSeek 原生是 choices[0].delta.content
          const piece = j.t ||
            (j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content) || "";
          if (piece) {
            if (!target) {
              think.remove();
              target = bubble("", false);
              target.classList.add("is-streaming");
            }
            acc += piece;
            target.textContent = acc;
            scrollLog();
          }
        }
      }
    } catch (err) {
      failed = err;
    } finally {
      AI.streaming = false;
      AI.abort = null;
      busy = false;
      think.remove();
      if (target) target.classList.remove("is-streaming");
    }

    if (failed) {
      const msg = String(failed.message || failed);
      if (/abort/i.test(msg)) {
        notice("已停止这次回复。");
      } else {
        notice("AI 模式出错：" + msg + "。已切回本地台词回答。");
        if (acc) AI.history.push({ role: "assistant", content: acc });
        const it = match(text);
        replyLocal(it ? pick(it.a, it.k[0]) : pick(FALLBACK, "fallback"));
      }
      if (/401|invalid|api key|登录/i.test(msg)) {
        if (AI.byok) {
          clearKey();
          els.keyErr.textContent = "Key 无效或已过期，请重新填写。";
          els.keyErr.dataset.tone = "warn";
          updateBadge();
          showLogin(true);
        } else {
          AI.authed = false;
          updateBadge();
          showLogin();
          startPairing();
        }
      }
      return;
    }

    if (acc) {
      AI.history.push({ role: "assistant", content: acc });
    } else {
      notice("她这次没有说出话来，再试一次？");
    }
  }

  /* ================================================================ 自带 Key（在线模式） */
  function byokError(msg, tone) {
    if (!els.keyErr) return;
    els.keyErr.textContent = msg || "";
    els.keyErr.dataset.tone = tone || "";
  }

  async function verifyKey(key) {
    try {
      const r = await fetch(API_BASE + "/models", { headers: { authorization: "Bearer " + key } });
      if (r.ok) return { ok: true };
      if (r.status === 401) return { ok: false, message: "Key 无效或已过期" };
      if (r.status === 429) return { ok: true, message: "额度紧张，但 Key 可用" };
      return { ok: false, message: "校验失败（HTTP " + r.status + "）" };
    } catch (err) {
      return { ok: false, message: "连不上 DeepSeek：" + (err.message || err) };
    }
  }

  async function connectByok() {
    const key = (els.keyInput.value || "").trim();
    if (!/^sk-[A-Za-z0-9_\-]{10,}$/.test(key)) {
      byokError("Key 格式不对，应以 sk- 开头", "warn");
      els.keyInput.focus();
      return;
    }
    byokError("");
    const label = els.keyConnect.textContent;
    els.keyConnect.disabled = true;
    els.keyConnect.textContent = "验证中…";
    const r = await verifyKey(key);
    els.keyConnect.disabled = false;
    els.keyConnect.textContent = label || "连接";
    if (!r.ok) { byokError(r.message, "warn"); return; }

    saveKey(key, Boolean(els.keyRemember && els.keyRemember.checked));
    AI.key = key;
    AI.byok = true;
    hideLogin();
    updateBadge();
    els.chatNote.textContent = "AI 模式 · 自带 Key · 请求直接从你的浏览器发往 api.deepseek.com";
    notice("已连接 DeepSeek（自带 Key，只保存在本浏览器）。");
    if (!greeted) greet();
  }

  els.keyConnect && els.keyConnect.addEventListener("click", connectByok);
  els.keyInput && els.keyInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); connectByok(); }
  });
  els.keyReveal && els.keyReveal.addEventListener("click", () => {
    const on = els.keyInput.type === "text";
    els.keyInput.type = on ? "password" : "text";
    els.keyReveal.setAttribute("aria-pressed", String(!on));
  });

  /* ================================================================ 发送 */
  function send(text) {
    const clean = String(text || "").trim();
    if (!clean || busy) return;
    if (mode === "ai") {
      if (AI.byok) { sendAI(clean); return; }
      if (!AI.authed) { ensureLogin(true); return; }
      sendAI(clean);
    } else {
      bubble(clean, true);
      const it = match(clean);
      replyLocal(it ? pick(it.a, it.k[0]) : pick(FALLBACK, "fallback"));
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (busy) return;
    const v = input.value;
    input.value = "";
    send(v);
  });

  if (quick) {
    quick.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      send(btn.textContent);
    });
  }

  /* ================================================================ 开场 */
  function greet() {
    if (greeted) return;
    greeted = true;
    const hello = "「不、不好意思！请帮帮我……」——啊，抱歉，用这句开场好像不太合适。你好，我是流萤。";
    const b = bubble("", false);
    typeInto(b, hello);
  }

  // 启动时先探测服务端：决定 AI 模式是否可点
  refreshStatus().then(() => {
    if (mode === "ai" && AI.authed) hideLogin();
  });

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((en) => {
      if (en[0].isIntersecting) { greet(); io.disconnect(); }
    }, { threshold: 0.25 });
    io.observe(log);
  } else {
    greet();
  }
})();
