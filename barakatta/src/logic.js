/*LOGIC_START*/
// ---------- Board geometry ----------
// 7x7 board. Home 1 = left (3,0), Home 2 = top (0,3), Home 3 = right (3,6), Home 4 = bottom (6,3). W = (3,3).
const SAFE = new Set(["0,3","1,1","1,5","2,3","3,0","3,2","3,4","3,6","4,3","5,1","5,5","6,3"]);
const LAST = 48;                    // path index of W
const HOME_ORDER = [0, 2, 1, 3];    // seat order -> home index (2 players sit opposite)
function basePath() {
  const p = [], add = (r, c) => p.push([r, c]);
  add(3,0); add(4,0); add(5,0); add(6,0);
  for (let c = 1; c <= 6; c++) add(6, c);
  for (let r = 5; r >= 0; r--) add(r, 6);
  for (let c = 5; c >= 0; c--) add(0, c);
  add(1,0); add(2,0);
  add(1,1);
  for (let c = 2; c <= 5; c++) add(1, c);
  for (let r = 2; r <= 5; r++) add(r, 5);
  for (let c = 4; c >= 1; c--) add(5, c);
  for (let r = 4; r >= 2; r--) add(r, 1);
  add(2,2); add(2,3); add(2,4); add(3,4); add(4,4); add(4,3); add(4,2); add(3,2);
  add(3,3);
  return p;
}
const rot = ([r, c]) => [c, 6 - r];
const BASE = basePath();
const PATHS = [0, 1, 2, 3].map(h => { let p = BASE; for (let i = 0; i < h; i++) p = p.map(rot); return p; });
const isSafe = ([r, c]) => SAFE.has(r + "," + c);
const cellOf = (h, pos) => PATHS[h][pos];

// ---------- Coins ----------
// Pseudo-random number generator (PRNG): sfc32, seeded once from the browser's secure random source
// (crypto.getRandomValues, with Math.random as a fallback). Every coin takes one number from it:
// below 0.5 = white, otherwise black. No weighting and no catch-up rules.
function sfc32(a, b, c, d) {
  return function () {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}
function makePRNG(seed) {                       // seed: array of 4 unsigned 32-bit integers
  const g = sfc32(seed[0], seed[1], seed[2], seed[3]);
  for (let i = 0; i < 20; i++) g();             // warm-up
  return g;
}
function randomSeed() {
  const s = new Uint32Array(4);
  try { if (typeof crypto !== "undefined" && crypto.getRandomValues) { crypto.getRandomValues(s); return Array.from(s); } } catch (e) {}
  return [0, 0, 0, 0].map(() => Math.floor(Math.random() * 4294967296));
}
let _prng = null;
function nextRandom() { if (!_prng) _prng = makePRNG(randomSeed()); return _prng(); }

function rollBits(rng = nextRandom) { const c = []; for (let i = 0; i < 7; i++) c.push(rng() < 0.5 ? 1 : 0); return c; }
function numFrom(bits) { const w = bits.reduce((a, b) => a + b, 0); return w === 0 ? 12 : w === 1 ? 11 : w; }
function chanceOfWhites(k) {                   // probability of exactly k whites (fair coins)
  let c = 1; for (let i = 1; i <= k; i++) c = c * (7 - k + i) / i;
  return c / 128;
}

// ---------- Numbers and rules ----------
const ENTRY = new Set([5, 6, 11]);          // these can bring stones out (5 = five stones, 6 = six stones, 11 = all)
const BONUS = new Set([5, 6, 7, 11, 12]);   // these give another roll
const MIN_STONES = 4, MAX_STONES = 8;
// Exact finish: a stone with r squares left to W may move n only if n == r (it wins) or r - n >= 2.
// Leaving exactly 1 is not allowed because there is no number 1 in this game (one white = 11).
const canMoveBy = (pos, n) => { const r = LAST - pos; return pos >= 0 && r > 0 && (n === r || n <= r - 2); };
const outCount = u => u.st.filter(p => p < 0).length;                 // stones waiting at home
const boardCount = u => u.st.filter(p => p >= 0 && p < LAST).length;  // stones in play
function enterCount(u, n) { const out = outCount(u); return n === 11 ? out : Math.min(n, out); }
function enterStones(u, n) { const k = enterCount(u, n); for (let i = 0; i < k; i++) u.st[u.st.indexOf(-1)] = 0; return k; }

// ---------- Game state ----------
// G.pool = numbers rolled this turn that are not used yet. G.m is a short note about the latest event.
// Phases: "roll" (the player rolls; 5, 6, 7, 11, 12 give another roll), "use" (spend the numbers in any order), "over".
function members(G, u) { return G.P.map((p, i) => (p.u === u ? i : -1)).filter(i => i >= 0); }
function curPlayer(G) { const m = members(G, G.tu); return m[G.mp[G.tu] % m.length]; }

function createGame(units, players, set) {
  const n = Math.max(MIN_STONES, Math.min(MAX_STONES, (set && set.n) | 0 || MIN_STONES));
  const G = {
    v: 1, set: { n },
    U: units.map(u => ({ h: u.h, name: u.name, tl: u.tl || "", st: Array(n).fill(-1) })),
    P: players.map(p => ({ id: p.id, name: p.name, u: p.u, ok: 0 })),
    tu: 0, mp: units.map(() => 0), cp: 0, ph: "roll", r: null, pool: [], w: -1, m: "", l: null, rn: 0,
  };
  G.cp = curPlayer(G);
  return G;
}
function endTurn(G) {
  G.mp[G.tu]++;
  G.tu = (G.tu + 1) % G.U.length;
  G.cp = curPlayer(G);
  G.ph = "roll"; G.pool = [];
}
// Which numbers can still do something? If a stone is in play, every number can move it.
// If none is in play, only an entry number (5, 6, 11) can do something (it brings stones out).
function numberUsable(G, n) {
  const u = G.U[G.tu];
  if (ENTRY.has(n) && outCount(u) > 0) return true;
  return u.st.some(p => canMoveBy(p, n));
}
function livePool(G) {
  const u = G.U[G.tu];
  // while stones wait at home, an entry number may still bring out stones that can then use the other numbers
  if (outCount(u) > 0 && G.pool.some(n => ENTRY.has(n))) return G.pool;
  return G.pool.filter(n => numberUsable(G, n));
}
function finishRolling(G, note) {
  if (!G.P[G.cp].ok) { G.pool = []; G.m = "Needs a 5, 6 or 11 first"; endTurn(G); return; }
  G.pool = livePool(G);
  if (!G.pool.length) { G.m = note ? note : "No move"; endTurn(G); return; }
  G.ph = "use"; G.m = "Choose a move";
}
// Roll the 7 coins for the current player.
function doRoll(G, rng = nextRandom) {
  if (G.ph !== "roll") return;
  const pl = G.P[G.cp], u = G.U[G.tu];
  const bits = rollBits(rng), n = numFrom(bits);
  G.rn++; G.r = { id: G.rn, c: bits, n, u: G.tu, p: G.cp }; G.m = "";
  if (ENTRY.has(n)) pl.ok = 1;
  let note = "";
  if (ENTRY.has(n) && boardCount(u) === 0 && outCount(u) > 0) {
    // no stone in play: the stones come out by themselves
    const k = enterStones(u, n);
    note = k + (k > 1 ? " stones are out!" : " stone is out!");
    G.l = { u: G.tu, a: cellOf(u.h, 0), b: cellOf(u.h, 0) };
  } else G.pool.push(n);
  G.m = note;
  if (BONUS.has(n)) { G.m = (note ? note + " " : "") + "Roll again!"; return; }
  finishRolling(G, note);
}
// Spend pool number i on a stone at path position pos
function useMove(G, i, pos) {
  if (G.ph !== "use") return false;
  const u = G.U[G.tu], n = G.pool[i];
  if (n === undefined || !(pos >= 0 && pos < LAST) || u.st.indexOf(pos) < 0 || !canMoveBy(pos, n)) return false;
  const idx = u.st.indexOf(pos), to = pos + n;
  u.st[idx] = to;
  const hit = [];
  if (to < LAST) {
    const cell = cellOf(u.h, to);
    if (!isSafe(cell)) {
      G.U.forEach((o, k) => {
        if (k === G.tu) return;
        let cnt = 0;
        o.st.forEach((p, j) => {
          if (p >= 0 && p < LAST) {
            const c = cellOf(o.h, p);
            if (c[0] === cell[0] && c[1] === cell[1]) { o.st[j] = -1; cnt++; }
          }
        });
        if (cnt) hit.push(G.U[k].name);
      });
    }
  }
  G.l = { u: G.tu, a: cellOf(u.h, pos), b: cellOf(u.h, to) };
  G.m = hit.length ? "Knocked out " + hit.join(", ") : (to === LAST ? "A stone reached W!" : "");
  G.pool.splice(i, 1);
  if (to === LAST && u.st.every(p => p === LAST)) { G.ph = "over"; G.w = G.tu; G.pool = []; G.m = u.name + " wins!"; return true; }
  G.pool = livePool(G);
  if (!G.pool.length) endTurn(G);
  return true;
}
// Spend pool number i (5, 6 or 11) on bringing stones out
function useEnter(G, i) {
  if (G.ph !== "use") return false;
  const u = G.U[G.tu], n = G.pool[i];
  if (n === undefined || !ENTRY.has(n) || outCount(u) === 0) return false;
  const k = enterStones(u, n);
  G.l = { u: G.tu, a: cellOf(u.h, 0), b: cellOf(u.h, 0) };
  G.m = k + (k > 1 ? " stones are out!" : " stone is out!");
  G.pool.splice(i, 1);
  G.pool = livePool(G);
  if (!G.pool.length) endTurn(G);
  return true;
}
// Build a game from a roster [{id,name,team}]
function teamNameOf(list, letter) {
  let best = null;
  for (const p of list) if (p.team === letter && p.tn && (!best || (p.tt || 0) >= (best.tt || 0))) best = p;
  return best ? best.tn : "Team " + letter;
}
function validateRoster(list, mode) {
  if (mode === "ind") {
    if (list.length < 2) return { ok: false, msg: "Need at least 2 players to start." };
    return { ok: true };
  }
  const L = ["A", "B", "C", "D"].filter(l => list.some(p => p.team === l));
  if (L.length < 2) return { ok: false, msg: "Need at least 2 teams to start." };
  for (const l of L) {
    const c = list.filter(p => p.team === l).length;
    if (c < 2) return { ok: false, msg: teamNameOf(list, l) + " needs at least 2 players." };
  }
  return { ok: true };
}
function buildGame(list, mode, set) {
  if (mode === "ind") {
    const ps = list.slice(0, 4);
    return createGame(ps.map((p, i) => ({ h: HOME_ORDER[i], name: p.name })), ps.map((p, i) => ({ id: p.id, name: p.name, u: i })), set);
  }
  const L = ["A", "B", "C", "D"].filter(l => list.some(p => p.team === l));
  const units = L.map((l, i) => ({ h: HOME_ORDER[i], name: teamNameOf(list, l), tl: l }));
  const players = [];
  L.forEach((l, i) => list.filter(p => p.team === l).slice(0, 3).forEach(p => players.push({ id: p.id, name: p.name, u: i })));
  return createGame(units, players, set);
}
/*LOGIC_END*/
