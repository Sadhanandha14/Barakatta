// Barakatta server: serves index.html and relays room presence over WebSocket.
// Run:  npm install && node server.js   (then open http://localhost:3000)
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const { WebSocketServer } = require("ws");
const PORT = process.env.PORT || 3000;
const INDEX = path.join(__dirname, "index.html");
const MAX_PEERS = 24, KEYS = ["p", "g", "a", "c"];   // presence keys the game uses: profile, game state, actions, chat

const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  if (url === "/" || url === "/index.html") {
    fs.readFile(INDEX, (err, buf) => {
      if (err) { res.writeHead(500); res.end("index.html missing. Run: python3 build.py"); return; }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(buf);
    });
  } else if (url === "/healthz") { res.writeHead(200); res.end("ok"); }
  else { res.writeHead(404); res.end("Not found"); }
});

const rooms = new Map();   // room name -> Map(peerId -> { ws, pres })
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 256 * 1024 });

function broadcast(name) {
  const room = rooms.get(name); if (!room) return;
  const list = [...room.entries()];
  for (const [id, me] of list) {
    if (me.ws.readyState !== 1) continue;
    const peers = list.map(([pid, p]) => ({ peer: pid, isMe: pid === id, sameTab: pid === id, kind: "viewer", presence: p.pres }));
    me.ws.send(JSON.stringify({ t: "peers", me: id, peers }));
  }
}
function leave(ws) {
  if (!ws.room) return;
  const room = rooms.get(ws.room);
  if (room) { room.delete(ws.id); if (!room.size) rooms.delete(ws.room); else broadcast(ws.room); }
  ws.room = null;
}
function merge(pres, patch) {
  if (!patch || typeof patch !== "object") return;
  for (const k of KEYS) if (k in patch) pres[k] = patch[k];
}

wss.on("connection", ws => {
  ws.id = crypto.randomBytes(6).toString("hex"); ws.room = null; ws.alive = true;
  ws.on("pong", () => { ws.alive = true; });
  ws.on("message", data => {
    let m; try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (m.t === "join") {
      const name = String(m.room || "");
      if (!/^[a-z0-9-]{1,40}$/i.test(name)) return;
      leave(ws);
      if (!rooms.has(name)) rooms.set(name, new Map());
      const room = rooms.get(name);
      if (room.size >= MAX_PEERS) { ws.close(1013, "room full"); return; }
      const pres = {}; merge(pres, m.presence);
      room.set(ws.id, { ws, pres }); ws.room = name;
      broadcast(name);
    } else if (m.t === "pres" && ws.room) {
      const room = rooms.get(ws.room), me = room && room.get(ws.id);
      if (!me) return;
      merge(me.pres, m.patch); broadcast(ws.room);
    }
  });
  ws.on("close", () => leave(ws));
  ws.on("error", () => {});
});
// keep connections alive through tunnels and proxies, drop dead ones
setInterval(() => { wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }); }, 25000);

server.listen(PORT, () => console.log("Barakatta running on http://localhost:" + PORT));
