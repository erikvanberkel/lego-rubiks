const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/cube.js');
const { Machine } = require('../js/sim.js');

const closed = () => {
  const m = new Machine();
  m.apply({ type: 'grip', closed: true });
  return m;
};

test('a new machine holds a solved cube upright with the claw open', () => {
  const m = new Machine();
  assert.equal(m.grip, false);
  assert.equal(m.faceAt([0, -1, 0]), 'D');
  assert.equal(m.faceAt([0, 0, 1]), 'F');
  assert.equal(m.cube.isSolved(), true);
});

test('turning the table with the claw closed is a clockwise turn of the bottom face', () => {
  const m = closed();
  m.apply({ type: 'turn', q: 1 });
  assert.equal(m.cube.facelets(), new C.PhysCube().move('D', 1).facelets());
  m.apply({ type: 'turn', q: -1 });
  assert.equal(m.cube.isSolved(), true);
  m.apply({ type: 'turn', q: 2 });
  assert.equal(m.cube.facelets(), new C.PhysCube().move('D', 2).facelets());
});

test('a turn leaves the cube facing the same way', () => {
  const m = closed();
  m.apply({ type: 'turn', q: 1 });
  assert.equal(m.faceAt([0, 0, 1]), 'F');
  assert.equal(m.faceAt([0, -1, 0]), 'D');
});

test('flip +1 rolls the front face down, flip -1 the back, flip 2 the top', () => {
  for (const [q, face] of [[1, 'F'], [-1, 'B'], [2, 'U']]) {
    const m = closed();
    m.apply({ type: 'flip', q });
    assert.equal(m.faceAt([0, -1, 0]), face);
    assert.equal(m.faceAt([1, 0, 0]), 'R', 'the gripped faces stay put');
    m.apply({ type: 'turn', q: 1 });
    assert.equal(m.cube.facelets(), new C.PhysCube().move(face, 1).facelets());
  }
});

test('spin +1 carries the front face round to the right', () => {
  const m = new Machine();
  m.apply({ type: 'spin', q: 1 });
  assert.equal(m.faceAt([1, 0, 0]), 'F');
  assert.equal(m.faceAt([0, 1, 0]), 'U');
  assert.equal(m.cube.isSolved(), true);
});

test('the claw must be open to spin and closed to flip or turn', () => {
  assert.throws(() => closed().apply({ type: 'spin', q: 1 }), /open/);
  assert.throws(() => new Machine().apply({ type: 'flip', q: 1 }), /closed/);
  assert.throws(() => new Machine().apply({ type: 'turn', q: 1 }), /closed/);
});

test('readAt reports the sticker seen from a world direction', () => {
  const m = closed();
  m.apply({ type: 'flip', q: 1 });
  // The cube's U face now faces the viewer; its centre sticker is at world (0, 0, 1).
  assert.deepEqual(m.readAt([0, 0, 1], [0, 0, 1]), { index: 4, color: 'U' });
});
