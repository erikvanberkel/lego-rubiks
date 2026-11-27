const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/cube.js');
const { Machine } = require('../js/sim.js');
const P = require('../js/planner.js');

function rngFrom(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
const types = (ops) => ops.map((o) => o.type + (o.type === 'grip' ? (o.closed ? '+' : '-') : o.q)).join(' ');
const run = (machine, ops) => ops.forEach((op) => machine.apply(op));

test('a turn of the face already underneath is just: close, turn, open', () => {
  const m = new Machine();
  assert.equal(types(P.plan(C.parseMoves('D'), m.O, m.grip).ops), 'grip+ turn1 grip-');
  assert.equal(types(P.plan(C.parseMoves("D'"), m.O, m.grip).ops), 'grip+ turn-1 grip-');
});

test('the top face is brought down with one half roll', () => {
  const m = new Machine();
  assert.equal(types(P.plan(C.parseMoves('U2'), m.O, m.grip).ops), 'grip+ flip2 turn2 grip-');
});

test('a gripped side face needs a quarter spin before it can be rolled down', () => {
  const m = new Machine();
  const ops = P.plan(C.parseMoves('R'), m.O, m.grip).ops;
  assert.match(types(ops), /^spin-?1 grip\+ flip-?1 turn1 grip-$/);
});

test('executing a plan does to the cube exactly what the moves do', () => {
  const rng = rngFrom(21);
  for (let i = 0; i < 20; i++) {
    const m = new Machine();
    // Start from an arbitrary orientation.
    m.apply({ type: 'spin', q: 1 + Math.floor(rng() * 2) });
    m.apply({ type: 'grip', closed: true });
    m.apply({ type: 'flip', q: rng() < 0.5 ? 1 : -1 });
    const moves = C.randomScramble(22, rng);
    const { ops } = P.plan(moves, m.O, m.grip);
    run(m, ops);
    assert.equal(m.cube.facelets(), new C.PhysCube().applyMoves(moves).facelets());
    assert.equal(m.grip, false, 'the claw ends open');
  }
});

test('each turn op is tagged with the move it performs', () => {
  const moves = C.parseMoves("R U F'");
  const turns = P.plan(moves, new Machine().O, false).ops.filter((o) => o.type === 'turn');
  assert.deepEqual(turns.map((o) => o.move), [0, 1, 2]);
});

test('the reported time is the sum of the op durations', () => {
  const { ops, time } = P.plan(C.parseMoves("R U F' D2 L B"), new Machine().O, false);
  const sum = ops.reduce((t, op) => t + P.duration(op), 0);
  assert.ok(Math.abs(sum - time) < 1e-9);
});

test('a plan is never slower than handling each move greedily', () => {
  const rng = rngFrom(4);
  for (let i = 0; i < 10; i++) {
    const moves = C.randomScramble(20, rng);
    const m = new Machine();
    const whole = P.plan(moves, m.O, m.grip).time;
    let greedy = 0;
    for (const mv of moves) {
      const step = P.plan([mv], m.O, m.grip);
      run(m, step.ops);
      greedy += step.time;
    }
    assert.ok(whole <= greedy + 1e-9, whole + ' vs ' + greedy);
  }
});

test('pickBest prefers the candidate the robot can do fastest, not the shortest', () => {
  const m = new Machine();
  const flippy = C.parseMoves('U D U D');
  const easy = C.parseMoves("D D2 D' D2 D");
  const pick = P.pickBest([easy, flippy], m.O, m.grip);
  assert.equal(pick.moves, easy);
  assert.ok(pick.time < P.plan(flippy, m.O, m.grip).time);
});

test('the scan plan shows each of the six faces to the sensor exactly once', () => {
  const m = new Machine();
  const seen = [];
  for (const op of P.scanPlan(m.O, m.grip)) {
    m.apply(op);
    if (op.type === 'scan') seen.push(m.faceAt([0, 1, 0]));
  }
  assert.deepEqual(seen.slice().sort(), ['B', 'D', 'F', 'L', 'R', 'U']);
  assert.equal(m.grip, false);
  assert.equal(m.cube.isSolved(), true);
});

test('scanning needs the claw open', () => {
  const m = new Machine();
  m.apply({ type: 'grip', closed: true });
  assert.throws(() => m.apply({ type: 'scan' }), /open/);
});

// --- finishing upright, so pictures on the cube end the right way up -------------------------

test('asked to finish upright, the plan ends with the top face on top and the claw open', () => {
  const rng = rngFrom(31);
  for (let i = 0; i < 20; i++) {
    const m = new Machine();
    m.apply({ type: 'grip', closed: true });
    m.apply({ type: 'flip', q: rng() < 0.5 ? 1 : 2 });
    const moves = C.randomScramble(20, rng);
    const { ops } = P.plan(moves, m.O, m.grip, { upright: true });
    run(m, ops);
    assert.equal(m.cube.facelets(), new C.PhysCube().applyMoves(moves).facelets());
    assert.equal(m.faceAt([0, 1, 0]), 'U', 'run ' + i);
    assert.equal(m.grip, false);
  }
});

test('finishing upright never costs less than finishing any way up, and its time still adds up', () => {
  const moves = C.parseMoves("R U F' D2 L B");
  const m = new Machine();
  const free = P.plan(moves, m.O, m.grip);
  const upright = P.plan(moves, m.O, m.grip, { upright: true });
  assert.ok(upright.time >= free.time - 1e-9);
  const sum = upright.ops.reduce((t, op) => t + P.duration(op), 0);
  assert.ok(Math.abs(sum - upright.time) < 1e-9);
});

test('with no moves to make, finishing upright just stands the cube up', () => {
  const m = new Machine();
  m.apply({ type: 'grip', closed: true });
  m.apply({ type: 'flip', q: 1 });
  m.apply({ type: 'grip', closed: false });
  const { ops } = P.plan([], m.O, m.grip, { upright: true });
  run(m, ops);
  assert.equal(m.faceAt([0, 1, 0]), 'U');
  assert.equal(types(ops), 'grip+ flip-1 grip-');
});

test('pickBest passes the upright wish on', () => {
  const m = new Machine();
  const pick = P.pickBest([C.parseMoves('F R')], m.O, m.grip, { upright: true });
  run(m, pick.ops);
  assert.equal(m.faceAt([0, 1, 0]), 'U');
});
