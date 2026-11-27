const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/cube.js');
const S = require('../js/solver.js');

function rngFrom(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
const scrambled = (moves) => new C.PhysCube().applyMoves(moves);
const swap = (s, i, j) => {
  const a = s.split('');
  [a[i], a[j]] = [a[j], a[i]];
  return a.join('');
};

test('the solved facelets read as the identity arrangement', () => {
  const st = S.fromFacelets(C.SOLVED);
  assert.deepEqual(st.cp, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(st.co, [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(st.ep, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(st.eo, new Array(12).fill(0));
});

test('reading facelets agrees with applying the same moves to the cubie arrangement', () => {
  const moves = C.randomScramble(40, rngFrom(3));
  let st = S.fromFacelets(C.SOLVED);
  for (const m of moves) st = S.applyMove(st, m);
  assert.deepEqual(S.fromFacelets(scrambled(moves).facelets()), st);
});

test('a single flipped edge is rejected as unsolvable', () => {
  // U8 (index 7) and F2 (index 19) are the two stickers of the UF edge.
  assert.throws(() => S.fromFacelets(swap(C.SOLVED, 7, 19)), /edge/i);
});

test('a single twisted corner is rejected as unsolvable', () => {
  // URF corner: U9 (8), R1 (9), F3 (20) cycled.
  const a = C.SOLVED.split('');
  [a[8], a[9], a[20]] = [a[20], a[8], a[9]];
  assert.throws(() => S.fromFacelets(a.join('')), /corner/i);
});

test('two swapped edges are rejected as unsolvable', () => {
  // Swap the UF and UR edges whole: U8<->U6, F2<->R2.
  const s = swap(swap(C.SOLVED, 7, 5), 19, 10);
  assert.throws(() => S.fromFacelets(s), /parity/i);
});

test('stickers that do not form real pieces are rejected', () => {
  assert.throws(() => S.fromFacelets(swap(C.SOLVED, 0, 9)), /corner|piece/i);
  assert.throws(() => S.fromFacelets('UUU'), /54/);
});

test('a solved cube needs no moves', () => {
  assert.deepEqual(S.solve(C.SOLVED).best, []);
});

test('one turn is undone by one turn', () => {
  assert.equal(C.formatMoves(S.solve(scrambled('R').facelets()).best), "R'");
  assert.equal(C.formatMoves(S.solve(scrambled('F2').facelets()).best), 'F2');
});

test('random scrambles are solved in at most 24 moves', () => {
  const rng = rngFrom(11);
  for (let i = 0; i < 25; i++) {
    const cube = scrambled(C.randomScramble(30, rng));
    const { best } = S.solve(cube.facelets(), { timeMs: 150 });
    cube.applyMoves(best);
    assert.equal(cube.isSolved(), true, 'scramble ' + i);
    assert.ok(best.length <= 24, 'length ' + best.length);
  }
});

test('every candidate solution works, and each is shorter than the one before', () => {
  const moves = C.randomScramble(30, rngFrom(5));
  const { solutions, best } = S.solve(scrambled(moves).facelets(), { timeMs: 300 });
  assert.ok(solutions.length >= 1);
  for (let i = 0; i < solutions.length; i++) {
    assert.equal(scrambled(moves).applyMoves(solutions[i]).isSolved(), true);
    if (i) assert.ok(solutions[i].length < solutions[i - 1].length);
  }
  assert.equal(best, solutions[solutions.length - 1]);
});

test('no solution turns the same face twice in a row', () => {
  const { best } = S.solve(scrambled(C.randomScramble(30, rngFrom(9))).facelets());
  for (let i = 1; i < best.length; i++) assert.notEqual(best[i].face, best[i - 1].face);
});
