const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/build.js');
const Sc = require('../js/scenery.js');

// The rectangle of floor the robot needs, from its parts list: everything it is made of,
// with the jaws backed off as far as they go.
function robotFootprint() {
  const { model, dims } = B.robot();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const grow = (x, z, slack) => {
    minX = Math.min(minX, x - 0.5 - slack);
    maxX = Math.max(maxX, x + 0.5 + slack);
    minZ = Math.min(minZ, z - 0.5);
    maxZ = Math.max(maxZ, z + 0.5);
  };
  for (const part of model.parts) {
    const o = model.asms[part.asm].origin;
    const slack = /^(jaw|pad)/.test(part.asm) ? dims.open : 0;
    for (const c of part.cells) grow(c.p[0] + o[0], c.p[2] + o[2], slack);
    for (const p of part.meta.cells || []) grow(p[0] + o[0], p[2] + o[2], slack);
  }
  return { minX, maxX, minZ, maxZ };
}

const props = Sc.PROPS;
const ofKind = (kind) => props.filter((p) => p.kind === kind);

test('the scene has a tree, presents, a snowman and three minifigures, one of them Santa', () => {
  assert.equal(ofKind('tree').length, 1);
  assert.ok(ofKind('present').length >= 5);
  assert.equal(ofKind('snowman').length, 1);
  const figures = ofKind('minifig');
  assert.equal(figures.length, 3);
  assert.deepEqual(figures.map((f) => f.who).sort(), ['child', 'elf', 'santa']);
});

test('everything stands on the baseplate', () => {
  const b = Sc.BASEPLATE;
  for (const p of props) {
    assert.ok(p.at[0] - p.r >= b.min[0] && p.at[0] + p.r <= b.max[0], p.kind + ' x ' + p.at);
    assert.ok(p.at[1] - p.r >= b.min[1] && p.at[1] + p.r <= b.max[1], p.kind + ' z ' + p.at);
  }
});

test('the baseplate is a whole number of studs and reaches under the whole robot', () => {
  const b = Sc.BASEPLATE, f = robotFootprint();
  for (const v of b.min.concat(b.max)) assert.equal(Math.abs(v * 2) % 2, 1, 'edges fall between studs: ' + v);
  assert.ok(b.min[0] < f.minX && b.max[0] > f.maxX && b.min[1] < f.minZ && b.max[1] > f.maxZ);
});

test('nothing stands inside the space the robot needs, with a stud and a half to spare', () => {
  const f = robotFootprint();
  const margin = 1.5;
  for (const p of props) {
    const dx = Math.max(f.minX - p.at[0], 0, p.at[0] - f.maxX);
    const dz = Math.max(f.minZ - p.at[1], 0, p.at[1] - f.maxZ);
    assert.ok(Math.hypot(dx, dz) >= p.r + margin, p.kind + ' ' + (p.who || '') + ' at ' + p.at + ' is ' + Math.hypot(dx, dz).toFixed(2) + ' from the robot');
  }
});

test('no two things stand in the same spot, except presents stacked on purpose', () => {
  for (let i = 0; i < props.length; i++)
    for (let j = i + 1; j < props.length; j++) {
      const a = props[i], b = props[j];
      if (a.on === b.id || b.on === a.id) continue;
      const d = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
      assert.ok(d >= a.r + b.r, a.kind + ' at ' + a.at + ' and ' + b.kind + ' at ' + b.at + ' overlap');
    }
});

test('the minifigures face the robot, so they are watching it work', () => {
  for (const f of ofKind('minifig')) {
    const toRobot = Math.atan2(-f.at[0], -f.at[1]);
    let off = Math.abs(f.facing - toRobot) % (2 * Math.PI);
    if (off > Math.PI) off = 2 * Math.PI - off;
    assert.ok(off < Math.PI / 3, f.who + ' is turned ' + ((off * 180) / Math.PI).toFixed(0) + ' degrees away');
  }
});

test('the festive palette swaps the robot to Christmas colours', () => {
  assert.equal(Sc.PALETTE.yellow, 'red');
  assert.equal(Sc.PALETTE.blue, 'green');
});
