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
