const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/cube.js');

const face = (s, f) => s.slice('URFDLB'.indexOf(f) * 9, 'URFDLB'.indexOf(f) * 9 + 9);

test('a new cube is solved', () => {
  const c = new C.PhysCube();
  assert.equal(c.facelets(), C.SOLVED);
  assert.equal(c.isSolved(), true);
});

test('one quarter turn unsolves it and four restore it, for every face', () => {
  for (const f of 'URFDLB') {
    const c = new C.PhysCube();
    c.move(f, 1);
    assert.equal(c.isSolved(), false, f);
    c.move(f, 3);
    assert.equal(c.isSolved(), true, f);
  }
});

test('U turns clockwise seen from above: the front top row comes from the right', () => {
  const c = new C.PhysCube();
  c.move('U', 1);
  assert.equal(face(c.facelets(), 'F'), 'RRRFFFFFF');
  assert.equal(face(c.facelets(), 'U'), 'UUUUUUUUU');
});

test('R brings the front column up, F brings the left column up', () => {
  const r = new C.PhysCube();
  r.move('R', 1);
  assert.equal(face(r.facelets(), 'U'), 'UUFUUFUUF');
  const f = new C.PhysCube();
  f.move('F', 1);
  assert.equal(face(f.facelets(), 'U'), 'UUUUUULLL');
});

test('D and B and L turn clockwise seen from their own side', () => {
  const d = new C.PhysCube();
  d.move('D', 1);
  assert.equal(face(d.facelets(), 'F'), 'FFFFFFLLL');
  const b = new C.PhysCube();
  b.move('B', 1);
  assert.equal(face(b.facelets(), 'U'), 'RRRUUUUUU');
  const l = new C.PhysCube();
  l.move('L', 1);
  assert.equal(face(l.facelets(), 'F'), 'UFFUFFUFF');
});

test('the six half turns make a checkerboard', () => {
  const c = new C.PhysCube();
  c.applyMoves("U2 D2 R2 L2 F2 B2");
  assert.equal(c.facelets(),
    'UDUDUDUDU' + 'RLRLRLRLR' + 'FBFBFBFBF' + 'DUDUDUDUD' + 'LRLRLRLRL' + 'BFBFBFBFB');
});

test("(R U R' U') six times is the identity", () => {
  const c = new C.PhysCube();
  for (let i = 0; i < 6; i++) {
    c.applyMoves("R U R' U'");
    assert.equal(c.isSolved(), i === 5);
  }
});

test('parseMoves and formatMoves round-trip', () => {
  const s = "R U2 F' D B2 L'";
  assert.deepEqual(C.parseMoves(s)[1], { face: 'U', k: 2 });
  assert.deepEqual(C.parseMoves(s)[2], { face: 'F', k: 3 });
  assert.equal(C.formatMoves(C.parseMoves(s)), s);
  assert.deepEqual(C.parseMoves('  '), []);
});

test('randomScramble gives the requested length with no face repeated back to back', () => {
  let seed = 7;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const m = C.randomScramble(25, rng);
  assert.equal(m.length, 25);
  for (let i = 1; i < m.length; i++) assert.notEqual(m[i].face, m[i - 1].face);
  for (const x of m) assert.ok([1, 2, 3].includes(x.k));
});

test('faceletAt reads the sticker sitting at a position, by face normal', () => {
  const c = new C.PhysCube();
  c.move('U', 1);
  assert.equal(c.faceletAt([0, 1, 1], [0, 0, 1]).color, 'R');
  assert.equal(c.faceletAt([0, 1, 1], [0, 0, 1]).index, 18 + 1);
  assert.equal(c.faceletAt([0, 0, 1], [0, 0, 1]).color, 'F');
});

test('rot gives right-handed quarter turns about an axis', () => {
  assert.deepEqual(C.mulVec(C.rot([0, 1, 0], 1), [0, 0, 1]), [1, 0, 0]);
  assert.deepEqual(C.mulVec(C.rot([1, 0, 0], 1), [0, 1, 0]), [0, 0, 1]);
  assert.deepEqual(C.mulVec(C.rot([0, 0, 1], 1), [1, 0, 0]), [0, 1, 0]);
  assert.deepEqual(C.mulVec(C.rot([0, -1, 0], 1), [0, 0, 1]), [-1, 0, 0]);
  assert.deepEqual(C.mul(C.rot([1, 0, 0], 2), C.rot([1, 0, 0], 2)), C.IDENTITY);
});

// --- laying a picture across a face -------------------------------------------------------

test('each face has a frame: right and up as seen from outside, and outwards', () => {
  // "+ 0" turns a negative zero into a plain zero, which strict equality tells apart.
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map((x) => x + 0);
  for (const f of C.FACES) {
    const { u, v, n } = C.faceFrame(f);
    assert.deepEqual(n, C.NORMAL[f]);
    assert.deepEqual(cross(u, v), n, f + ': right x up must point out of the face');
  }
  assert.deepEqual(C.faceFrame('F'), { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] });
  assert.deepEqual(C.faceFrame('U').v, [0, 0, -1], 'on top, up the picture is away from the viewer');
});

test('the frame agrees with the reading order of the stickers', () => {
  C.FACELETS.forEach((facelet, i) => {
    const { u, v, n } = C.faceFrame(facelet.face);
    const row = ((i % 9) / 3) | 0, col = i % 3;
    const expected = [0, 1, 2].map((k) => n[k] + u[k] * (col - 1) + v[k] * (1 - row));
    assert.deepEqual(facelet.pos, expected, 'sticker ' + i);
  });
});

test('tileOf says which row and column of the picture a sticker is, top left first', () => {
  assert.deepEqual(C.tileOf([-1, 1, 1], [0, 0, 1]), { face: 'F', row: 0, col: 0 });
  assert.deepEqual(C.tileOf([1, -1, 1], [0, 0, 1]), { face: 'F', row: 2, col: 2 });
  assert.deepEqual(C.tileOf([0, 1, 0], [0, 1, 0]), { face: 'U', row: 1, col: 1 });
  assert.deepEqual(C.tileOf([1, 1, 1], [1, 0, 0]), { face: 'R', row: 0, col: 0 });
});

// --- how far a centre piece is turned --------------------------------------------------------

test('on a new cube no centre is turned', () => {
  const c = new C.PhysCube();
  for (const f of C.FACES) assert.equal(c.centreTurns(f), 0, f);
});

test('turning a face turns its centre with it, and only its own', () => {
  for (const f of C.FACES) {
    const c = new C.PhysCube();
    c.move(f, 1); // one clockwise quarter turn is three anticlockwise ones
    assert.equal(c.centreTurns(f), 3, f);
    for (const other of C.FACES) if (other !== f) assert.equal(c.centreTurns(other), 0, f + ' moved ' + other);
    c.move(f, 1);
    assert.equal(c.centreTurns(f), 2, f + ' twice');
    c.move(f, 2);
    assert.equal(c.centreTurns(f), 0, f + ' four times');
  }
});

test('a cube can be solved and still have its centres turned', () => {
  // A well-known sequence that puts every piece back but leaves the top centre half turned.
  const c = new C.PhysCube().applyMoves("U R L U2 R' L' U R L U2 R' L'");
  assert.equal(c.isSolved(), true);
  assert.equal(c.centreTurns('U'), 2);
  for (const f of 'RFDLB') assert.equal(c.centreTurns(f), 0, f);
});

test('centre turns add up over a sequence of moves', () => {
  const c = new C.PhysCube().applyMoves("R U2 F' R R D L2 B' U'");
  // clockwise quarter turns per face: R 3, U 2 + 3 = 5, F 3, D 1, L 2, B 3
  const clockwise = { R: 3, U: 5, F: 3, D: 1, L: 2, B: 3 };
  for (const f of C.FACES) assert.equal(c.centreTurns(f), (4 - (clockwise[f] % 4)) % 4, f);
});
