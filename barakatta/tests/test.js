const fs = require("fs");
const src = fs.readFileSync(__dirname + "/../src/logic.js", "utf8");
const m = new Function(src + "; return {PATHS,isSafe,cellOf,numFrom,rollBits,sfc32,makePRNG,randomSeed,nextRandom,chanceOfWhites,doRoll,useMove,useEnter,livePool,canMoveBy,numberUsable,buildGame,validateRoster,createGame,ENTRY,BONUS};")();
const assert = require("assert");

// board path
for (let h = 0; h < 4; h++) { assert.equal(new Set(m.PATHS[h].map(c => c.join(","))).size, 49); assert.deepEqual(m.PATHS[h][48], [3, 3]); }
// number mapping (unchanged)
assert.equal(m.numFrom([0,0,0,0,0,0,0]), 12);
assert.equal(m.numFrom([1,0,0,0,0,0,0]), 11);
assert.equal(m.numFrom([1,1,0,0,0,0,0]), 2);
assert.equal(m.numFrom([1,1,1,1,1,1,0]), 6);
assert.equal(m.numFrom([1,1,1,1,1,1,1]), 7);

// PRNG: same seed gives the same sequence, outputs stay in [0,1)
const a = m.makePRNG([1, 2, 3, 4]), b = m.makePRNG([1, 2, 3, 4]), c = m.makePRNG([1, 2, 3, 5]);
let same = true, diff = false;
for (let i = 0; i < 1000; i++) { const x = a(), y = b(), z = c(); assert(x >= 0 && x < 1); if (x !== y) same = false; if (x !== z) diff = true; }
assert(same && diff);
// seeds come from the secure source and differ between calls
assert.notDeepEqual(m.randomSeed(), m.randomSeed());

// Statistics: coins are fair and every number appears at the expected rate
const N = 400000, rng = m.makePRNG(m.randomSeed());
const count = {}; let whites = 0;
for (let i = 0; i < N; i++) { const bits = m.rollBits(rng); whites += bits.reduce((x, y) => x + y, 0); const n = m.numFrom(bits); count[n] = (count[n] || 0) + 1; }
console.log("white share:", (whites / (N * 7) * 100).toFixed(2) + "% (expect 50%)");
assert(Math.abs(whites / (N * 7) - 0.5) < 0.005);
const expect = { 12: 1 / 128, 11: 7 / 128, 2: 21 / 128, 3: 35 / 128, 4: 35 / 128, 5: 21 / 128, 6: 7 / 128, 7: 1 / 128 };
for (const k of Object.keys(expect)) {
  const got = (count[k] || 0) / N;
  console.log("number", String(k).padStart(2), (got * 100).toFixed(2) + "%", "expected", (expect[k] * 100).toFixed(2) + "%");
  assert(Math.abs(got - expect[k]) < 0.004, "number " + k + " off");
}
// no correlation between consecutive rolls (chance of a 6/7 right after a 6/7 stays at the base rate)
let after = 0, hits = 0, prev = 0; const r2 = m.makePRNG([9, 8, 7, 6]);
for (let i = 0; i < 600000; i++) { const n = m.numFrom(m.rollBits(r2)); if (prev === 6 || prev === 7) { after++; if (n === 6 || n === 7) hits++; } prev = n; }
console.log("6/7 right after a 6/7:", (hits / after * 100).toFixed(2) + "% (base rate 6.25%)");
assert(Math.abs(hits / after - 8 / 128) < 0.01);

// ---------- Rule tests ----------
// scripted roll: a "coin source" that produces the wanted number
const BITS = { 12: [0,0,0,0,0,0,0], 11: [1,0,0,0,0,0,0], 2: [1,1,0,0,0,0,0], 3: [1,1,1,0,0,0,0], 4: [1,1,1,1,0,0,0], 5: [1,1,1,1,1,0,0], 6: [1,1,1,1,1,1,0], 7: [1,1,1,1,1,1,1] };
function scripted(nums) { const bits = nums.flatMap(n => BITS[n]); let i = 0; return () => (bits[i++] ? 0.1 : 0.9); }
function rollTurn(G, rng) { const tu = G.tu; do m.doRoll(G, rng); while (G.ph === "roll" && G.tu === tu); }
function fresh(n) { return m.buildGame([{ id: "a", name: "A" }, { id: "b", name: "B" }], "ind", { n: n || 6 }); }
const out = u => u.st.filter(p => p < 0).length, inplay = u => u.st.filter(p => p >= 0 && p < 48).length;

// stones per home is limited to 4..8
assert.equal(fresh(2).U[0].st.length, 4); assert.equal(fresh(8).U[0].st.length, 8); assert.equal(fresh(20).U[0].st.length, 8);

// rule 1/6: a 7 never brings a stone out; 12 neither
{ const G = fresh(); rollTurn(G, scripted([7, 4])); assert.equal(out(G.U[0]), 6); assert.equal(G.U[0].st.every(p => p < 0), true); assert.equal(G.tu, 1); }
{ const G = fresh(); rollTurn(G, scripted([12, 3])); assert.equal(out(G.U[0]), 6); assert.equal(G.tu, 1); }

// rule 3/4: 6 with nothing in play brings out 6 automatically (stones capped by how many wait), then roll again
{ const G = fresh(8); m.doRoll(G, scripted([6])); assert.equal(inplay(G.U[0]), 6); assert.equal(out(G.U[0]), 2); assert.equal(G.ph, "roll"); assert.equal(G.tu, 0); assert.deepEqual(G.pool, []); }
{ const G = fresh(4); m.doRoll(G, scripted([6])); assert.equal(inplay(G.U[0]), 4); assert.equal(G.ph, "roll"); }
// 5 brings out 5
{ const G = fresh(8); m.doRoll(G, scripted([5])); assert.equal(inplay(G.U[0]), 5); assert.equal(out(G.U[0]), 3); }
// 11 with nothing in play brings out all
{ const G = fresh(7); m.doRoll(G, scripted([11])); assert.equal(inplay(G.U[0]), 7); assert.equal(G.ph, "roll"); }

// rule 5: 12, 11, 5, 6, 7 roll again; the numbers wait in the pool until a 2, 3 or 4 ends the rolling
{ const G = fresh(8); const rng = scripted([5, 12, 7, 4]);
  m.doRoll(G, rng); assert.equal(G.ph, "roll"); assert.deepEqual(G.pool, []);        // 5 came out by itself
  m.doRoll(G, rng); assert.equal(G.ph, "roll"); assert.deepEqual(G.pool, [12]);
  m.doRoll(G, rng); assert.equal(G.ph, "roll"); assert.deepEqual(G.pool, [12, 7]);
  m.doRoll(G, rng); assert.equal(G.ph, "use"); assert.deepEqual(G.pool, [12, 7, 4]);   // nothing is moved automatically
  assert.equal(G.U[0].st.filter(p => p === 0).length, 5);
  // rule 7: numbers are used in any order, on a stone chosen by the player
  assert.equal(m.useMove(G, 1, 0), true); assert.deepEqual(G.pool, [12, 4]); assert(G.U[0].st.includes(7));
  assert.equal(m.useMove(G, 0, 7), true); assert.deepEqual(G.pool, [4]); assert(G.U[0].st.includes(19));
  assert.equal(m.useMove(G, 0, 99), false);
  assert.equal(m.useMove(G, 0, 19), true); assert(G.U[0].st.includes(23));
  assert.equal(G.tu, 1); assert.equal(G.ph, "roll");                                    // pool empty: turn passes
}
// rule 2: with stones in play, 5 / 6 / 11 go to the pool and the player may bring stones out or move
{ const G = fresh(8); G.P[0].ok = 1; G.U[0].st[0] = 10; G.U[0].st[1] = 10;
  rollTurn(G, scripted([5, 3])); assert.deepEqual(G.pool, [5, 3]); assert.equal(G.ph, "use");
  assert.equal(m.useEnter(G, 0), true); assert.equal(inplay(G.U[0]), 7); assert.equal(out(G.U[0]), 1); assert.deepEqual(G.pool, [3]);
  assert.equal(m.useEnter(G, 0), false);                                                // 3 cannot bring stones out
}
// 4 in play, 2 waiting: a 5 brings out the remaining 2 (fewer than 5)
{ const G = fresh(6); G.P[0].ok = 1; for (let i = 0; i < 4; i++) G.U[0].st[i] = 5;
  rollTurn(G, scripted([5, 2])); assert.equal(m.useEnter(G, 0), true); assert.equal(out(G.U[0]), 0); }
// 11 can bring all out if wanted, or be used as a move of 11
{ const G = fresh(6); G.P[0].ok = 1; G.U[0].st[0] = 3; rollTurn(G, scripted([11, 2])); assert.equal(m.useEnter(G, 0), true); assert.equal(out(G.U[0]), 0); }
{ const G = fresh(6); G.P[0].ok = 1; G.U[0].st[0] = 3; rollTurn(G, scripted([11, 2])); assert.equal(m.useMove(G, 0, 3), true); assert(G.U[0].st.includes(14)); }
// rule 6: 7 + 6 together: the 6 brings stones out, the 7 moves one
{ const G = fresh(8); const rng = scripted([7, 6, 3]);
  m.doRoll(G, rng); m.doRoll(G, rng); assert.equal(inplay(G.U[0]), 0 + 6);              // board empty at the 6: the stones come out by themselves
  m.doRoll(G, rng); assert.equal(G.ph, "use"); assert.deepEqual(G.pool, [7, 3]);
  assert.equal(m.useMove(G, 0, 0), true); assert(G.U[0].st.includes(7)); }
// a player who has not yet rolled 5, 6 or 11 cannot use other numbers
{ const G = fresh(); rollTurn(G, scripted([12, 4])); assert.equal(G.tu, 1); assert.equal(G.m, "Needs a 5, 6 or 11 first"); }
// numbers that cannot do anything are dropped
{ const G = fresh(4); G.P[0].ok = 1; m.doRoll(G, scripted([4])); assert.equal(G.tu, 1); assert.equal(G.m, "No move"); }
// knock-out and win
{ const G = fresh(4); G.P[0].ok = 1; G.U[0].st = [45, 48, 48, 48]; G.U[1].st = [-1, -1, -1, -1];
  m.doRoll(G, scripted([3])); assert.equal(m.useMove(G, 0, 45), true); assert.equal(G.ph, "over"); assert.equal(G.w, 0); }

// Full random games still end and never leave two homes on one plain square
function roster(mode) {
  return mode === "ind" ? [1, 2, 3, 4].map(i => ({ id: "p" + i, name: "P" + i }))
    : [["A", 2], ["B", 3], ["C", 2], ["D", 2]].flatMap(([t, n]) => Array.from({ length: n }, (_, i) => ({ id: t + i, name: t + i, team: t })));
}
for (let i = 1; i <= 16; i++) {
  const mode = i % 2 ? "ind" : "team", prng = m.makePRNG([i, i * 3, i * 7, 11]);
  const G = m.buildGame(roster(mode), mode, { n: 4 + (i % 5) });
  let t = 0;
  while (G.ph !== "over" && t++ < 200000) {
    if (G.ph === "roll") m.doRoll(G, prng);
    else {
      const u = G.U[G.tu], acts = [];
      G.pool.forEach((n, k) => { if (m.ENTRY.has(n) && u.st.includes(-1)) acts.push(["e", k]); u.st.forEach(p => { if (m.canMoveBy(p, n)) acts.push(["m", k, p]); }); });
      assert(acts.length, "stuck with a pool that has no legal action");
      const a = acts[Math.floor(prng() * acts.length)];
      assert(a[0] === "e" ? m.useEnter(G, a[1]) : m.useMove(G, a[1], a[2]));
    }
    const occ = {};
    G.U.forEach((u, k) => u.st.forEach(p => { if (p >= 0 && p < 48) { const cell = m.cellOf(u.h, p); if (!m.isSafe(cell)) { const key = cell.join(","); if (occ[key] !== undefined && occ[key] !== k) throw new Error("clash"); occ[key] = k; } } }));
  }
  assert.equal(G.ph, "over");
}
// ---------- Exact finish ----------
{ const f = m.canMoveBy;
  assert(f(43, 5) && f(43, 2) && f(43, 3));          // 5 left: 5, 2, 3 ok
  assert(!f(43, 4) && !f(43, 6) && !f(43, 7));       // 4 leaves 1; 6, 7 too big
  assert(f(46, 2) && !f(46, 3) && !f(46, 4));        // 2 left: only a 2
  assert(f(45, 3) && !f(45, 2) && !f(45, 4));        // 3 left: only a 3 (2 would leave 1)
  assert(f(44, 4) && f(44, 2) && !f(44, 3));         // 4 left: 4 or 2
  assert(f(37, 11) && f(0, 12) && !f(40, 12));
  assert(!f(48, 2));
}
{ // a stone with 5 left rolls 6 and has no other stone: the number is dropped and the turn passes
  const G = fresh(4); G.P[0].ok = 1; G.U[0].st = [43, 48, 48, 48];
  m.doRoll(G, scripted([4])); assert.equal(G.tu, 1); assert.equal(G.m, "No move");
}
{ // with another stone available, the other stone can use the number
  const G = fresh(4); G.P[0].ok = 1; G.U[0].st = [43, 10, 48, 48];
  m.doRoll(G, scripted([4])); assert.equal(G.ph, "use");
  assert.equal(m.useMove(G, 0, 43), false); assert.equal(m.useMove(G, 0, 10), true);
}
{ // 3 on a stone with 5 left is fine, leaving 2
  const G = fresh(4); G.P[0].ok = 1; G.U[0].st = [43, 48, 48, 48];
  m.doRoll(G, scripted([3])); assert.equal(m.useMove(G, 0, 43), true); assert(G.U[0].st.includes(46));
}
console.log("all ok");
