# 流萤 · 萤火档案馆

《崩坏：星穹铁道》角色「流萤 / Firefly」的非官方主题资料站。**八个板块各自独立成页**，纯静态 + 一个可选的本机 Node 服务，无第三方运行时依赖（字体、图片、二维码库全部本地化）。

## 页面

| 页面 | 文件 | 内容 |
| --- | --- | --- |
| 首页 | `index.html` | 主视觉、角色标签、卷首语、入口 |
| 档案 | `profile.html` | 编号 / 悬赏金 / CV / 白值成长、相貌衣着、失熵症、喜好与心愿、时装「春日手信」 |
| 机制 | `skills.html` | 普攻 / 战技 / 终结技 / 天赋 / 秘技、完全燃烧状态、额外能力、行迹加成 |
| 星魂·光锥 | `build.html` | E1–E6 星魂、推荐光锥与搭配思路 |
| 故事 | `story.html` | 九段时间线、角色故事、他人评价、音乐 / 奖项 / 线下、附录 |
| 末光 | `moguang.html` | 流萤·末光（资料空缺处如实标注） |
| 图集 | `gallery.html` | 16 张官方图、分类筛选、灯箱、随机流萤图 |
| 对话 | `chat.html` | 本地台词模式 + DeepSeek AI 模式 |
| 关于 | `about.html` | 来源、功能、运行方式、版权 |

顶部导航直达各页，页面底部有「上一篇 / 下一篇」。

## 两种打开方式

| 方式 | 命令 | 能做什么 |
| --- | --- | --- |
| 纯静态 | 双击任意 `.html`，或用任意静态服务器 | 全部资料、图集、双主题、本地台词对话、背景音乐、随机流萤图 |
| 带 AI 模式 | `node server.mjs` | 以上全部 + DeepSeek AI 对话（扫码登录，流式输出） |

```bash
node server.mjs                # http://0.0.0.0:8181（同时开放局域网，手机才能扫码）
node server.mjs --local        # 只监听 127.0.0.1，更安全但手机扫不到
PORT=8787 node server.mjs      # 换端口
```

用纯静态服务器打开时 `/api/status` 会 404，前端自动把「AI 模式」按钮置灰，对话退回本地台词模式——不会报错、不会白屏。

## 改内容 / 重新构建

页面正文在 `src/pages/*.html`，公共外壳（`<head>`、导航、抽屉、页脚、灯箱、脚本位）在 `src/shell.html`，页面标题与脚本配置在 `src/pages.json`。

```bash
node tools/build.mjs           # 由 src/ 生成根目录下的 9 个 HTML
```

> 直接改根目录的 `.html` 也能用，但下次构建会被覆盖。改内容请改 `src/`。

## AI 模式怎么用

AI 模式有两种接法，页面会按当前环境自动选：

### A. 在线版：自带 Key（BYOK，无需后端）

线上地址打开「对话」页 → **AI 模式** → 直接填自己的 DeepSeek API Key → 连接。

- DeepSeek 的 API 允许浏览器跨域直连（会回显 `Origin`、放行 `authorization` 头），所以静态站点也能聊天，不需要任何服务器
- Key 默认只存 `sessionStorage`（关标签页即失效），勾选「在这台设备记住」才写入 `localStorage`
- 请求由浏览器直接发往 `api.deepseek.com`，本站不中转、不记录
- 每个访客用自己的 Key、自己付费；站点所有者不承担调用成本

### B. 本地版：扫码登录（Key 不进浏览器）

1. `node server.mjs` 启动，打开 `http://127.0.0.1:8181/`
2. 进入「对话」页，点 **AI 模式**
3. 用手机扫二维码（手机需与电脑同一个 Wi-Fi）
4. 在手机页面填入你自己的 DeepSeek API Key（`sk-` 开头，在 [platform.deepseek.com](https://platform.deepseek.com) 创建）
5. 校验通过后电脑端会自动登录

**Key 的存放**：只加密保存在运行服务那台电脑的 `.data/credential.json`（AES-256-GCM，密钥 `.data/master.key`，`0600`）。浏览器只有 `HttpOnly` 会话 Cookie。点「退出登录」会同时清除会话与已存 Key。

也可以不扫码，改用环境变量（`.env` 或系统环境）：

```bash
DEEPSEEK_API_KEY=sk-xxxx node server.mjs     # 启动后点「用本机环境变量里的 Key」直接登录
DEEPSEEK_MODEL=deepseek-chat                 # 默认就是它
```

> 没有 Key 也想看效果？`MOCK_LLM=1 node server.mjs` 进入演示模式（不访问 DeepSeek，只回一段本地流式文本，界面标注「演示模式」）。仅用于开发自测。

> 人设提示词在 `js/persona.js`，本机代理与在线 BYOK 共用同一份；改人设只改这一个文件。

> 高级用法：想走自己的中转/代理，可在控制台执行 `localStorage.setItem('ff-api-base', 'https://你的域名/v1')` 后刷新，AI 模式会改打这个地址（需兼容 `/models` 与 `/chat/completions`）。

## 双主题

- 深色「夜萤」：立绘的青黑夜色 + 萤火辉光
- 浅色「晨光」：同一套青绿 / 蜜黄配色反推的浅色版，不是简单反色
- 默认跟随系统 `prefers-color-scheme`，手动切换后写入 `localStorage` 并停止跟随
- 切换入口：右上角 ☀/🌙，或 `Shift + D`
- 萤火粒子、光标光晕、灯箱、滚动条、`theme-color` 一并切换；跨页面保持

## 背景音乐

顶部导航右侧的喇叭按钮控制。曲目是《使一颗心免于哀伤》伴奏（128 kbps / 44.1 kHz / 约 3 分 22 秒 / 3.09 MB），文件在 `assets/audio/firefly-bgm.mp3`。

- `preload="none"`：不点就不下载，不会拖慢首屏
- 点击播放/暂停，带 1.2s 淡入、0.7s 淡出；默认音量 0.42
- 开关状态记在 `localStorage`，播放进度记在 `sessionStorage`，**站内翻页会接着放**
- 浏览器拦截自动播放时，会在你下一次点击/按键后自动续上
- 音频文件缺失或加载失败时，自动回退到原来 WebAudio 合成的环境音（不至于没声音）
- 换曲子：替换 `assets/audio/firefly-bgm.mp3` 即可（或改 `js/main.js` 里的 `BGM_SRC`）

> 该曲目版权归米哈游所有，本站仅作非商业的同人展示。

## 目录结构

```
index.html … about.html  9 个生成好的静态页
server.mjs               静态托管（含 Range 支持）+ 扫码配对 + /api/chat 流式代理（零依赖）
src/shell.html           公共外壳模板
src/pages/*.html         各页正文（构建源文件）
src/pages.json           页面标题 / 描述 / 脚本配置
css/main.css             基础样式与响应式（桌面/平板/手机、减弱动效、打印）
css/theme-light.css      浅色主题覆盖
js/theme.js              主题切换与记忆
js/main.js               粒子、光标、导航、标签页、轮播、图集筛选、灯箱、随机图、背景音乐
js/chat.js               对话双引擎（本地台词库 / DeepSeek 流式）
js/qrcode.js             二维码生成（qrcode-generator，MIT，本地副本）
assets/opt/*.webp        官方立绘/主视觉/时装/装甲/长图/光锥（19 张）
assets/img/icon_*.png    命途、属性、星魂、头像图标
assets/fonts/*.woff2     Cinzel / Cormorant（~29 KB）
assets/audio/*.mp3       背景音乐
tools/build.mjs          构建：src → 9 个 HTML
tools/qa.mjs             开发用：无头 Chrome 截图与 DOM 断言
.data/                   运行后生成：加密凭据与主密钥（不要外传）
```

## 服务端接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/status` | 服务是否在、是否已登录、模型名（不回传 Key） |
| POST | `/api/pair/new` | 生成配对令牌与手机端 URL（5 分钟有效，限流） |
| GET | `/api/pair/status?token=` | 桌面端轮询；批准时下发 `HttpOnly` Cookie |
| GET/POST | `/pair/<token>` | 手机端落地页：填 Key → 校验 → 批准 |
| POST | `/api/login/env` | 用环境变量里的 Key 直接登录 |
| POST | `/api/chat` | SSE 流式转发 DeepSeek（需会话，同源校验 + 限流 + 800 max_tokens） |
| POST | `/api/logout` | 退出；`?forget=1` 同时删除已存 Key |

## 内容来源

- [BWIKI · 流萤/资料](https://wiki.biligame.com/sr/%E6%B5%81%E8%90%A4/%E8%B5%84%E6%96%99)、[流萤](https://wiki.biligame.com/sr/%E6%B5%81%E8%90%A4)、[流萤•末光](https://wiki.biligame.com/sr/%E6%B5%81%E8%90%A4%E2%80%A2%E6%9C%AB%E5%85%89)
- [百度百科 · 流萤](https://baike.baidu.com/item/%E6%B5%81%E8%90%A4/63849747)
- [likefirefly.com](https://likefirefly.com/)（交互形式与随机图接口）
- [米游社 · 崩坏：星穹铁道 WIKI](https://bbs.mihoyo.com/sr/wiki/content/2674/detail)
- [米游社 · 无名太空狂想 | 流萤•末光](https://www.miyoushe.com/sr/article/80198128)

## 已知限制

- 「末光」条目在 wiki 上技能、星魂、数值仍为空缺，页面如实标注，未做推测性填充。
- 扫码页走局域网 HTTP，Key 在传输过程中未额外加密，仅建议在自己的 Wi-Fi 下使用；`--local` 模式只能在本机打开二维码链接。
- 会话保存在内存里，重启 `server.mjs` 后需重新扫码（已存的 Key 仍在）。
- 图片素材版权归米哈游所有，本项目仅作同人整理与非商业展示。
## 官方影像（B 站）

| 视频 | 位置 | 说明 |
| --- | --- | --- |
| [千星纪游PV：此刻，在同一片星空下](https://www.bilibili.com/video/BV16s421u7NP) | 故事页 | 格拉默铁骑群像，4P（中/日/英/韩） |
| [动画短片：格拉默的余烬](https://www.bilibili.com/video/BV1us421u7sp) | 故事页 | 4P |
| [流萤角色PV：壳中萤火](https://www.bilibili.com/video/BV1jE421A7qK) | 故事页 | 4P |
| [虚一直构：仲夏萤火之约](https://www.bilibili.com/video/BV1WT421a7kb) | 故事页 | 线下活动主题影像 |
| [走近星穹：流萤·海洋防火刻不容缓](https://www.bilibili.com/video/BV1u7421d7Yx) | 机制页 | 官方机制讲解 |
| [夜间车厢：跨越星海的通讯](https://www.bilibili.com/video/BV1Dz421b7ov) | 对话页 | 三日超距通讯，3P |
| [无名太空狂想：流萤•末光](https://www.bilibili.com/video/BV1DACxzEEy1) | 末光页 | 19 秒官方宣传影像 |

视频卡片默认只加载封面（本地 webp），点击播放后才注入 B 站 iframe，避免多视频页面拖慢首屏。

多P 视频在卡片内切换，不跳转到 B 站：故事页的三支 PV 可切中/日/英/韩，对话页的《夜间车厢》可在第一日/第二日/第三日之间切换（切的是 `cid` 和 `p`，时长标记同步变化）。

播放视频时会自动暂停背景音乐，按当前分P时长计时结束后再续播；同一时间只保留一个播放器，点开另一个视频会先卸掉前一个。
