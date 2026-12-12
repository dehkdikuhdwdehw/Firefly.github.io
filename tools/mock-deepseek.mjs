/**
 * 测试用的假 DeepSeek 接口：只模拟形状，不调用真实模型。
 *   GET  /models            → 200 {data:[...]}
 *   POST /chat/completions  → SSE，格式与 DeepSeek 原生一致
 * 带 CORS 头，允许任意 Origin（浏览器直连场景）
 */
import http from "node:http";

const PORT = Number(process.env.MOCK_PORT || 8790);
const GOOD_KEY = "sk-testkey1234567890"; // 只有这个 Key 算有效

const isAuthed = (req) => (req.headers.authorization || "") === "Bearer " + GOOD_KEY;

const cors = (req, res) => {
  const origin = req.headers.origin || "*";
  res.setHeader("access-control-allow-origin", origin);
  res.setHeader("access-control-allow-headers", "authorization,content-type");
  res.setHeader("access-control-allow-methods", "POST,GET,OPTIONS");
  res.setHeader("access-control-allow-credentials", "true");
};

const server = http.createServer((req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(200); return res.end(); }

  if (req.url.startsWith("/models")) {
    if (!isAuthed(req)) { res.writeHead(401, { "content-type": "application/json" }); return res.end('{"error":{"message":"Authentication Fails"}}'); }
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ object: "list", data: [{ id: "deepseek-chat", object: "model" }] }));
  }

  if (req.url.startsWith("/chat/completions") && req.method === "POST") {
    if (!isAuthed(req)) {
      res.writeHead(401, { "content-type": "application/json" });
      return res.end(JSON.stringify({ error: { message: "Authentication Fails (invalid key)" } }));
    }
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      let msgs = [];
      try { msgs = JSON.parse(body).messages || []; } catch (_) {}
      const hasSystem = msgs[0] && msgs[0].role === "system";
      const lastUser = (msgs.filter((m) => m.role === "user").pop() || {}).content || "";
      const text = `（测试假接口）收到「${String(lastUser).slice(0, 12)}」；system 提示词${hasSystem ? "已带上" : "缺失"}。`;

      res.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store",
        connection: "keep-alive",
      });
      let i = 0;
      const timer = setInterval(() => {
        if (i >= text.length) {
          clearInterval(timer);
          res.write("data: [DONE]\n\n");
          res.end();
          return;
        }
        const step = 2 + Math.floor(Math.random() * 3);
        const piece = text.slice(i, i + step);
        i += step;
        // DeepSeek 原生形状
        res.write("data: " + JSON.stringify({ choices: [{ index: 0, delta: { content: piece } }] }) + "\n\n");
      }, 40);
      res.on("close", () => clearInterval(timer));
    });
    return;
  }

  res.writeHead(404); res.end("mock: not found");
});

server.listen(PORT, "127.0.0.1", () => console.log(`mock deepseek on http://127.0.0.1:${PORT}`));
