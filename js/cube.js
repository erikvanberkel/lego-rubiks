// The cube as a physical object: 26 cubies on an integer grid, each with a position and
// an orientation. Everything is exact integer maths, so it runs the same in Node and in
// the browser, and the 3D view simply mirrors this model.
//
// Axes: +X right (R), +Y up (U), +Z towards the viewer (F).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).cube = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FACES = 'URFDLB';
  const NORMAL = {
    U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1],
    D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1],
  };
  const SOLVED = FACES.split('').map((f) => f.repeat(9)).join('');
  const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  // --- tiny integer 3x3 matrix kit (row-major arrays of 9) -------------------------
  const mul = (a, b) => {
    const o = new Array(9);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++)
        o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    return o;
  };
  const mulVec = (m, v) => [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
  const transpose = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const key = (v) => v[0] + ',' + v[1] + ',' + v[2];

  // Right-handed rotation by q quarter turns about an axis-aligned unit vector n.
  function rot(n, q) {
    q = ((q % 4) + 4) % 4;
    const c = [1, 0, -1, 0][q];
    const s = [0, 1, 0, -1][q];
    const [x, y, z] = n;
    const t = 1 - c;
    return [
      c + t * x * x, t * x * y - s * z, t * x * z + s * y,
      t * x * y + s * z, c + t * y * y, t * y * z - s * x,
      t * x * z - s * y, t * y * z + s * x, c + t * z * z,
    ];
  }

  const faceOfNormal = (n) => FACES[FACES.split('').findIndex((f) => key(NORMAL[f]) === key(n))];

  // --- the 54 sticker positions, in the usual U R F D L B reading order -------------
  const GRID = {
    U: (r, c) => [c - 1, 1, r - 1],
    R: (r, c) => [1, 1 - r, 1 - c],
    F: (r, c) => [c - 1, 1 - r, 1],
    D: (r, c) => [c - 1, -1, 1 - r],
    L: (r, c) => [-1, 1 - r, c - 1],
    B: (r, c) => [1 - c, 1 - r, -1],
  };
  const FACELETS = [];
  const FACELET_INDEX = {};
  for (const f of FACES)
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        const pos = GRID[f](r, c);
        FACELET_INDEX[key(pos) + '|' + f] = FACELETS.length;
        FACELETS.push({ face: f, pos, n: NORMAL[f] });
      }
  const faceletIndex = (pos, n) => FACELET_INDEX[key(pos) + '|' + faceOfNormal(n)];

  // For laying a picture across a face: which way is right (u) and up (v) when the face is
  // seen from outside, with n pointing out of it. Derived from the reading order above.
  function faceFrame(face) {
    const mid = GRID[face](1, 1), right = GRID[face](1, 2), top = GRID[face](0, 1);
    return { u: right.map((x, i) => x - mid[i]), v: top.map((x, i) => x - mid[i]), n: NORMAL[face] };
  }
  // Which tile of its face's picture the sticker at a (home) position is: row 0 is the top.
  function tileOf(pos, n) {
    const i = faceletIndex(pos, n);
    return { face: FACES[(i / 9) | 0], row: ((i % 9) / 3) | 0, col: i % 3 };
  }

  // --- the cube ---------------------------------------------------------------------
  class PhysCube {
    constructor() {
      this.cubies = [];
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++)
          for (let z = -1; z <= 1; z++)
            if (x || y || z) this.cubies.push({ home: [x, y, z], pos: [x, y, z], rot: IDENTITY.slice() });
    }

    clone() {
      const c = new PhysCube();
      c.cubies = this.cubies.map((q) => ({ home: q.home.slice(), pos: q.pos.slice(), rot: q.rot.slice() }));
      return c;
    }

    layer(n) {
      return this.cubies.filter((q) => dot(q.pos, n) === 1);
    }

    // Rotate the layer on the n side by q right-handed quarter turns about n.
    turnLayer(n, q) {
      const R = rot(n, q);
      for (const cubie of this.layer(n)) {
        cubie.pos = mulVec(R, cubie.pos);
        cubie.rot = mul(R, cubie.rot);
      }
      return this;
    }

    // Standard notation: k quarter turns clockwise, looking at the face from outside.
    move(face, k) {
      return this.turnLayer(NORMAL[face], -k);
    }

    applyMoves(moves) {
      for (const m of typeof moves === 'string' ? parseMoves(moves) : moves) this.move(m.face, m.k);
      return this;
    }

    // Which sticker sits at grid position pos, facing n? Colours are named after the
    // face they belong to when solved.
    faceletAt(pos, n) {
      const cubie = this.cubies.find((q) => key(q.pos) === key(pos));
      const homeNormal = mulVec(transpose(cubie.rot), n);
      return { index: faceletIndex(pos, n), color: faceOfNormal(homeNormal) };
    }

    facelets() {
      return FACELETS.map((f) => this.faceletAt(f.pos, f.n).color).join('');
    }

    isSolved() {
      return this.facelets() === SOLVED;
    }

    // How far a face's centre piece is turned from the way it started: the number of
    // anticlockwise quarter turns, seen from outside (0 to 3). Colours cannot show this,
    // but a picture on the face can, so a cube may be "solved" with centres still turned.
    centreTurns(face) {
      const n = NORMAL[face];
      const centre = this.cubies.find((q) => key(q.home) === key(n));
      const { u } = faceFrame(face);
      const now = key(mulVec(centre.rot, u));
      for (let j = 0; j < 4; j++) if (key(mulVec(rot(n, j), u)) === now) return j;
      throw new Error('The ' + face + ' centre is not square to its face');
    }
  }

  // --- move notation -----------------------------------------------------------------
  function parseMoves(str) {
    return str.trim().split(/\s+/).filter(Boolean).map((t) => {
      const face = t[0];
      if (!NORMAL[face]) throw new Error('Unknown move: ' + t);
      const k = t[1] === '2' ? 2 : t[1] === "'" ? 3 : 1;
      return { face, k };
    });
  }
  const formatMove = (m) => m.face + ['', '', '2', "'"][m.k];
  const formatMoves = (moves) => moves.map(formatMove).join(' ');

  function randomScramble(n, rng) {
    rng = rng || Math.random;
    const out = [];
    while (out.length < n) {
      const f = Math.floor(rng() * 6);
      const prev = out[out.length - 1];
      const prev2 = out[out.length - 2];
      if (prev && FACES[f] === prev.face) continue;
      // Skip U D U style triples: the outer two would merge.
      if (prev && prev2 && FACES[f] === prev2.face && FACES.indexOf(prev.face) % 3 === f % 3) continue;
      out.push({ face: FACES[f], k: 1 + Math.floor(rng() * 3) });
    }
    return out;
  }

  return {
    FACES, NORMAL, SOLVED, IDENTITY, FACELETS,
    mul, mulVec, transpose, dot, rot, key, faceOfNormal, faceletIndex, faceFrame, tileOf,
    PhysCube, parseMoves, formatMove, formatMoves, randomScramble,
  };
});
