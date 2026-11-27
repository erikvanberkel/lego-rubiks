// Turns a list of face moves into robot actions, choosing how to reorient the cube between
// moves so the whole job takes the least time. The robot can only twist the face that is
// underneath, so most of the work is getting the right face down cheaply.
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = node ? factory(require('./cube.js'), require('./sim.js')) : factory(root.RC.cube, root.RC.sim);
  if (node) module.exports = api;
  else root.RC.planner = api;
})(typeof self !== 'undefined' ? self : this, function (C, Sim) {
  'use strict';

  // Seconds at 1x speed. The animation uses the same numbers.
  const DUR = { spin1: 0.45, spin2: 0.7, flip1: 1.0, flip2: 1.3, turn1: 0.45, turn2: 0.7, grip: 0.4, scan: 2.2 };
  function duration(op) {
    if (op.type === 'grip') return DUR.grip;
    if (op.type === 'scan') return DUR.scan;
    return DUR[op.type + Math.abs(op.q)];
  }

  // --- the 48 poses (24 orientations x claw open/closed) and the cheapest way between them
  let G = null;
  function graph() {
    if (G) return G;
    const mats = [C.IDENTITY.slice()];
    const index = { [mats[0].join()]: 0 };
    const reorients = [];
    for (const type of ['spin', 'flip']) for (const q of [1, -1, 2]) reorients.push({ type, q });
    for (let i = 0; i < mats.length; i++)
      for (const op of reorients) {
        const k = Sim.reorient(mats[i], op).join();
        if (!(k in index)) {
          index[k] = mats.length;
          mats.push(k.split(',').map(Number));
        }
      }
    const N = mats.length * 2; // node = orientation * 2 + (claw closed ? 1 : 0)
    const edges = [];
    for (let n = 0; n < N; n++) {
      const o = n >> 1, closed = n & 1;
      const out = [{ to: n ^ 1, op: { type: 'grip', closed: !closed } }];
      for (const op of reorients)
        if ((op.type === 'flip') === !!closed)
          out.push({ to: index[Sim.reorient(mats[o], op).join()] * 2 + closed, op });
      edges.push(out);
    }
    // Dijkstra from every pose; 48 nodes, so a plain scan for the minimum is fine.
    const dist = [], via = [];
    for (let s = 0; s < N; s++) {
      const d = new Array(N).fill(Infinity), prev = new Array(N).fill(null), done = new Array(N).fill(false);
      d[s] = 0;
      for (;;) {
        let u = -1;
        for (let i = 0; i < N; i++) if (!done[i] && (u < 0 || d[i] < d[u])) u = i;
        if (u < 0 || d[u] === Infinity) break;
        done[u] = true;
        for (const e of edges[u]) {
          const nd = d[u] + duration(e.op);
          if (nd < d[e.to] - 1e-12) {
            d[e.to] = nd;
            prev[e.to] = { from: u, op: e.op };
          }
        }
      }
      dist.push(d);
      via.push(prev);
    }
    const down = mats.map((m) => C.faceOfNormal(C.mulVec(C.transpose(m), [0, -1, 0])));
    const up = mats.map((m) => C.faceOfNormal(C.mulVec(C.transpose(m), [0, 1, 0])));
    G = { mats, index, N, dist, via, down, up };
    return G;
  }

  function pathOps(g, from, to) {
    const ops = [];
    for (let n = to; n !== from; n = g.via[from][n].from) ops.push(g.via[from][n].op);
    return ops.reverse();
  }

  // moves: [{face, k}], O: current orientation matrix, grip: is the claw closed now.
  // Returns { ops, time }. The plan always finishes with the claw open; with
  // opts.upright it also finishes with the cube's top face on top, so that pictures on the
  // side faces end the right way up.
  function plan(moves, O, grip, opts) {
    const g = graph();
    const start = g.index[O.join()] * 2 + (grip ? 1 : 0);
    // layers[i] maps pose -> { cost, prev } for "move i has just been made in this pose".
    let layer = new Map([[start, { cost: 0, prev: null }]]);
    const layers = [];
    for (const mv of moves) {
      const next = new Map();
      for (let o = 0; o < g.mats.length; o++) {
        if (g.down[o] !== mv.face) continue;
        const n = o * 2 + 1;
        let best = null;
        for (const [s, v] of layer) {
          const c = v.cost + g.dist[s][n];
          if (!best || c < best.cost - 1e-12) best = { cost: c, prev: s };
        }
        best.cost += DUR['turn' + (mv.k === 2 ? 2 : 1)];
        next.set(n, best);
      }
      layers.push(next);
      layer = next;
    }
    // Finish with the claw open: facing whichever way is cheapest, or upright if asked.
    const upright = opts && opts.upright;
    let end = null;
    for (const [s, v] of layer) {
      const targets = [];
      if (upright) g.up.forEach((face, o) => face === 'U' && targets.push(o * 2));
      else targets.push(s & ~1);
      for (const n of targets) {
        const c = v.cost + g.dist[s][n];
        if (!end || c < end.cost - 1e-12) end = { cost: c, from: s, to: n };
      }
    }
    const segments = [pathOps(g, end.from, end.to)];
    let at = end.from;
    for (let i = moves.length - 1; i >= 0; i--) {
      const prev = layers[i].get(at).prev;
      const k = moves[i].k;
      segments.push([{ type: 'turn', q: k === 3 ? -1 : k, move: i }]);
      segments.push(pathOps(g, prev, at));
      at = prev;
    }
    const ops = [].concat(...segments.reverse()).map((op) => Object.assign({}, op));
    return { ops, time: end.cost };
  }

  // Of several solutions, the one this robot finishes soonest.
  function pickBest(solutions, O, grip, opts) {
    let best = null;
    for (const moves of solutions) {
      const p = plan(moves, O, grip, opts);
      if (!best || p.time < best.time - 1e-12) best = { moves, ops: p.ops, time: p.time };
    }
    return best;
  }

  // Show all six faces to the colour sensor: four by rolling, then a quarter spin to reach
  // the two faces the claw was holding.
  function scanPlan(O, grip) {
    const close = { type: 'grip', closed: true }, open = { type: 'grip', closed: false };
    const roll = (q) => [close, { type: 'flip', q }, open, { type: 'scan' }];
    const ops = [].concat(
      grip ? [open] : [],
      [{ type: 'scan' }], roll(1), roll(1), roll(1),
      [{ type: 'spin', q: 1 }], roll(1), roll(2)
    );
    return ops.map((op) => Object.assign({}, op));
  }

  return { DUR, duration, plan, pickBest, scanPlan };
});
