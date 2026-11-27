// Kociemba's two-phase algorithm.
//
// Phase 1 brings the cube into the subgroup where no corner is twisted, no edge is flipped
// and the four middle-layer edges are in the middle layer. Phase 2 finishes from there
// using only U, D and half turns of the other faces. Nothing here is hard-coded from
// lookup tables in the literature: the effect of each face turn is derived from geometry
// (cube.js), and the move and pruning tables are generated at first use (~0.3 s).
(function (root, factory) {
  const cube = typeof module === 'object' && module.exports ? require('./cube.js') : root.RC.cube;
  const api = factory(cube);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RC.solver = api;
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  const { FACES, NORMAL, key, dot, mulVec } = C;

  // Piece slots. Each name lists the faces a piece touches; for corners the order runs
  // clockwise seen from outside, starting with the U or D face.
  const CORNERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
  const EDGES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
  const slotPos = (name) => name.split('').reduce((p, f) => p.map((v, i) => v + NORMAL[f][i]), [0, 0, 0]);
  const slotFacelets = (names) =>
    names.map((name) => name.split('').map((f) => C.faceletIndex(slotPos(name), NORMAL[f])));
  const CORNER_FACELETS = slotFacelets(CORNERS);
  const EDGE_FACELETS = slotFacelets(EDGES);

  // A cube arrangement: slot i holds piece cp[i] / ep[i]; co[i] / eo[i] says which of the
  // slot's facelets shows that piece's first sticker.
  const identity = () => ({
    cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  });

  function compose(perm, ori, mPerm, mOri, mod) {
    const n = perm.length, p = new Array(n), o = new Array(n);
    for (let j = 0; j < n; j++) {
      p[j] = perm[mPerm[j]];
      o[j] = (ori[mPerm[j]] + mOri[j]) % mod;
    }
    return [p, o];
  }
  function mulState(s, m) {
    const [cp, co] = compose(s.cp, s.co, m.cp, m.co, 3);
    const [ep, eo] = compose(s.ep, s.eo, m.ep, m.eo, 2);
    return { cp, co, ep, eo };
  }

  // What one clockwise quarter turn of a face does, worked out by rotating the slots.
  function basicMove(face) {
    const n = NORMAL[face];
    const R = C.rot(n, -1);
    const derive = (names) => {
      const perm = names.map((_, i) => i);
      const ori = names.map(() => 0);
      names.forEach((name, i) => {
        const p = slotPos(name);
        if (dot(p, n) !== 1) return;
        const target = key(mulVec(R, p));
        const j = names.findIndex((nm) => key(slotPos(nm)) === target);
        const first = key(mulVec(R, NORMAL[name[0]]));
        perm[j] = i;
        ori[j] = names[j].split('').findIndex((f) => key(NORMAL[f]) === first);
      });
      return [perm, ori];
    };
    const [cp, co] = derive(CORNERS);
    const [ep, eo] = derive(EDGES);
    return { cp, co, ep, eo };
  }

  // MOVES[3 * face + (k - 1)] = face turned k quarter turns.
  const MOVES = [];
  for (const f of FACES) {
    const b = basicMove(f);
    let s = identity();
    for (let k = 0; k < 3; k++) {
      s = mulState(s, b);
      MOVES.push(s);
    }
  }
  const moveIndex = (m) => FACES.indexOf(m.face) * 3 + m.k - 1;
  const moveOf = (i) => ({ face: FACES[(i / 3) | 0], k: (i % 3) + 1 });
  const applyMove = (s, m) => mulState(s, MOVES[moveIndex(m)]);

  // --- reading a cube from its 54 stickers ---------------------------------------------
  function parity(p) {
    let s = 0;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) s ^= 1;
    return s;
  }

  function fromFacelets(str) {
    if (typeof str !== 'string' || str.length !== 54) throw new Error('Expected 54 facelets');
    const read = (names, facelets, kind) => {
      const n = names[0].length, perm = [], ori = [];
      names.forEach((slot, j) => {
        const cols = facelets[j].map((i) => str[i]);
        let found = -1, o = 0;
        for (; o < n; o++) {
          let cand = '';
          for (let k = 0; k < n; k++) cand += cols[(o + k) % n];
          found = names.indexOf(cand);
          if (found >= 0) break;
        }
        if (found < 0) throw new Error('The stickers at the ' + slot + ' ' + kind + ' do not form a real piece');
        if (perm.includes(found)) throw new Error('The ' + names[found] + ' ' + kind + ' piece appears twice');
        perm.push(found);
        ori.push(o);
      });
      return [perm, ori];
    };
    const [cp, co] = read(CORNERS, CORNER_FACELETS, 'corner');
    const [ep, eo] = read(EDGES, EDGE_FACELETS, 'edge');
    if (co.reduce((a, b) => a + b) % 3) throw new Error('A corner is twisted in place');
    if (eo.reduce((a, b) => a + b) % 2) throw new Error('An edge is flipped in place');
    if (parity(cp) !== parity(ep)) throw new Error('Two pieces are swapped (parity)');
    return { cp, co, ep, eo };
  }

  // --- coordinates ------------------------------------------------------------------------
  const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_PERM8 = 40320, N_PERM4 = 24;
  const CNK = [];
  for (let n = 0; n <= 12; n++) {
    CNK.push([1]);
    for (let k = 1; k <= 4; k++) CNK[n].push(n === 0 ? 0 : CNK[n - 1][k - 1] + (CNK[n - 1][k] || 0));
  }

  const getOri = (o, base) => {
    let v = 0;
    for (let i = 0; i < o.length - 1; i++) v = v * base + o[i];
    return v;
  };
  const setOri = (v, n, base) => {
    const o = new Array(n);
    let sum = 0;
    for (let i = n - 2; i >= 0; i--) {
      o[i] = v % base;
      sum += o[i];
      v = (v / base) | 0;
    }
    o[n - 1] = (base - (sum % base)) % base;
    return o;
  };

  // Which four slots hold the middle-layer edges (pieces 8..11).
  function getSlice(ep) {
    let idx = 0, k = 1;
    for (let p = 0; p < 12; p++) if (ep[p] >= 8) idx += CNK[p][k++];
    return idx;
  }
  function setSlice(idx) {
    const ep = new Array(12).fill(-1);
    for (let k = 4; k >= 1; k--) {
      let p = 11;
      while (CNK[p][k] > idx) p--;
      idx -= CNK[p][k];
      ep[p] = 7 + k;
    }
    let other = 0;
    for (let p = 0; p < 12; p++) if (ep[p] < 0) ep[p] = other++;
    return ep;
  }
  const SLICE_GOAL = getSlice(identity().ep);

  function permIndex(a, start, n) {
    let idx = 0;
    for (let i = 0; i < n; i++) {
      let c = 0;
      for (let j = i + 1; j < n; j++) if (a[start + j] < a[start + i]) c++;
      idx = idx * (n - i) + c;
    }
    return idx;
  }
  function permFromIndex(idx, n) {
    const digits = new Array(n);
    for (let i = n - 1; i >= 0; i--) {
      digits[i] = idx % (n - i);
      idx = (idx / (n - i)) | 0;
    }
    const avail = [];
    for (let i = 0; i < n; i++) avail.push(i);
    return digits.map((d) => avail.splice(d, 1)[0]);
  }

  // --- tables -----------------------------------------------------------------------------
  // Phase 2 may use U, U2, U', D, D2, D', R2, L2, F2, B2.
  const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
  const IS_P2 = new Array(18).fill(false);
  P2.forEach((m) => (IS_P2[m] = true));

  let T = null;

  function bfs(size, start, nMoves, next) {
    const dist = new Int8Array(size).fill(-1);
    const queue = new Int32Array(size);
    let head = 0, tail = 0;
    dist[start] = 0;
    queue[tail++] = start;
    while (head < tail) {
      const s = queue[head++];
      const d = dist[s] + 1;
      for (let m = 0; m < nMoves; m++) {
        const n = next(s, m);
        if (dist[n] < 0) {
          dist[n] = d;
          queue[tail++] = n;
        }
      }
    }
    return dist;
  }

  function init() {
    if (T) return T;
    const ID8 = [0, 1, 2, 3, 4, 5, 6, 7];
    const ID12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const ZERO8 = new Array(8).fill(0);
    const ZERO12 = new Array(12).fill(0);

    const twistMove = new Uint16Array(N_TWIST * 18);
    for (let t = 0; t < N_TWIST; t++) {
      const co = setOri(t, 8, 3);
      for (let m = 0; m < 18; m++) twistMove[t * 18 + m] = getOri(compose(ID8, co, MOVES[m].cp, MOVES[m].co, 3)[1], 3);
    }
    const flipMove = new Uint16Array(N_FLIP * 18);
    for (let f = 0; f < N_FLIP; f++) {
      const eo = setOri(f, 12, 2);
      for (let m = 0; m < 18; m++) flipMove[f * 18 + m] = getOri(compose(ID12, eo, MOVES[m].ep, MOVES[m].eo, 2)[1], 2);
    }
    const sliceMove = new Uint16Array(N_SLICE * 18);
    for (let s = 0; s < N_SLICE; s++) {
      const ep = setSlice(s);
      for (let m = 0; m < 18; m++) sliceMove[s * 18 + m] = getSlice(compose(ep, ZERO12, MOVES[m].ep, MOVES[m].eo, 2)[0]);
    }

    const cpMove = new Uint16Array(N_PERM8 * 10);
    const epMove = new Uint16Array(N_PERM8 * 10);
    for (let c = 0; c < N_PERM8; c++) {
      const p = permFromIndex(c, 8);
      const e = p.concat([8, 9, 10, 11]);
      for (let k = 0; k < 10; k++) {
        const mv = MOVES[P2[k]];
        cpMove[c * 10 + k] = permIndex(compose(p, ZERO8, mv.cp, mv.co, 3)[0], 0, 8);
        epMove[c * 10 + k] = permIndex(compose(e, ZERO12, mv.ep, mv.eo, 2)[0], 0, 8);
      }
    }
    const spMove = new Uint8Array(N_PERM4 * 10);
    for (let s = 0; s < N_PERM4; s++) {
      const e = ID8.concat(permFromIndex(s, 4).map((v) => v + 8));
      for (let k = 0; k < 10; k++) {
        const mv = MOVES[P2[k]];
        spMove[s * 10 + k] = permIndex(compose(e, ZERO12, mv.ep, mv.eo, 2)[0], 8, 4);
      }
    }

    const prunTS = bfs(N_TWIST * N_SLICE, SLICE_GOAL, 18,
      (s, m) => twistMove[((s / N_SLICE) | 0) * 18 + m] * N_SLICE + sliceMove[(s % N_SLICE) * 18 + m]);
    const prunFS = bfs(N_FLIP * N_SLICE, SLICE_GOAL, 18,
      (s, m) => flipMove[((s / N_SLICE) | 0) * 18 + m] * N_SLICE + sliceMove[(s % N_SLICE) * 18 + m]);
    const prunCS = bfs(N_PERM8 * N_PERM4, 0, 10,
      (s, k) => cpMove[((s / N_PERM4) | 0) * 10 + k] * N_PERM4 + spMove[(s % N_PERM4) * 10 + k]);
    const prunES = bfs(N_PERM8 * N_PERM4, 0, 10,
      (s, k) => epMove[((s / N_PERM4) | 0) * 10 + k] * N_PERM4 + spMove[(s % N_PERM4) * 10 + k]);

    T = { twistMove, flipMove, sliceMove, cpMove, epMove, spMove, prunTS, prunFS, prunCS, prunES };
    return T;
  }

  // --- search -----------------------------------------------------------------------------
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // Returns every solution found, each shorter than the one before; `best` is the last.
  //   timeMs     keep looking for shorter solutions for this long (default 250)
  //   maxLength  never return anything longer than this (default 24)
  function solve(facelets, opts) {
    opts = opts || {};
    const st = fromFacelets(facelets);
    const { twistMove, flipMove, sliceMove, cpMove, epMove, spMove, prunTS, prunFS, prunCS, prunES } = init();
    const deadline = now() + (opts.timeMs === undefined ? 250 : opts.timeMs);
    const maxLength = opts.maxLength === undefined ? 24 : opts.maxLength;
    const MAX_PHASE2 = 10;

    const solutions = [];
    const path = new Int8Array(64);
    let bestLen = maxLength + 1;
    let stop = false;
    let nodes = 0;

    // Two turns of the same face in a row are one turn; opposite faces commute, so only
    // one order of each such pair is tried.
    const redundant = (face, last) => face === last || face + 3 === last;

    function search2(c, e, s, togo, depth, last) {
      if (togo === 0) return c === 0 && e === 0 && s === 0;
      for (let k = 0; k < 10; k++) {
        const face = (P2[k] / 3) | 0;
        if (redundant(face, last)) continue;
        const c2 = cpMove[c * 10 + k], e2 = epMove[e * 10 + k], s2 = spMove[s * 10 + k];
        if (prunCS[c2 * N_PERM4 + s2] >= togo || prunES[e2 * N_PERM4 + s2] >= togo) continue;
        path[depth] = P2[k];
        if (search2(c2, e2, s2, togo - 1, depth + 1, face)) return true;
      }
      return false;
    }

    function phase2(d1, last) {
      let s = st;
      for (let i = 0; i < d1; i++) s = mulState(s, MOVES[path[i]]);
      const c = permIndex(s.cp, 0, 8), e = permIndex(s.ep, 0, 8), sp = permIndex(s.ep, 8, 4);
      const lower = Math.max(prunCS[c * N_PERM4 + sp], prunES[e * N_PERM4 + sp]);
      const upper = Math.min(bestLen - 1 - d1, MAX_PHASE2);
      for (let d2 = lower; d2 <= upper; d2++) {
        if (search2(c, e, sp, d2, d1, last)) {
          bestLen = d1 + d2;
          solutions.push(Array.from(path.subarray(0, bestLen), moveOf));
          return;
        }
      }
    }

    function search1(t, f, s, togo, depth, last) {
      if (stop) return;
      if (togo === 0) {
        if (t !== 0 || f !== 0 || s !== SLICE_GOAL) return;
        // A phase-1 path ending in a phase-2 move is a shorter path plus that move.
        if (depth > 0 && IS_P2[path[depth - 1]]) return;
        phase2(depth, last);
        return;
      }
      if ((++nodes & 1023) === 0 && solutions.length && now() > deadline) {
        stop = true;
        return;
      }
      for (let m = 0; m < 18; m++) {
        const face = (m / 3) | 0;
        if (redundant(face, last)) continue;
        const t2 = twistMove[t * 18 + m], f2 = flipMove[f * 18 + m], s2 = sliceMove[s * 18 + m];
        if (prunTS[t2 * N_SLICE + s2] >= togo || prunFS[f2 * N_SLICE + s2] >= togo) continue;
        path[depth] = m;
        search1(t2, f2, s2, togo - 1, depth + 1, face);
        if (stop) return;
      }
    }

    const t0 = getOri(st.co, 3), f0 = getOri(st.eo, 2), s0 = getSlice(st.ep);
    for (let d1 = 0; d1 < bestLen && d1 < 30 && !stop; d1++) search1(t0, f0, s0, d1, 0, -1);

    if (!solutions.length) throw new Error('No solution found within ' + maxLength + ' moves');
    return { solutions, best: solutions[solutions.length - 1] };
  }

  return { CORNERS, EDGES, MOVES, identity, mulState, applyMove, fromFacelets, init, solve };
});
