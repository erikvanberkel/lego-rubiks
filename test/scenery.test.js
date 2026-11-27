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

test('the scene has a tree, presents, a snowman and eight minifigures, one of them Santa', () => {
  assert.equal(ofKind('tree').length, 1);
  assert.ok(ofKind('present').length >= 5);
  assert.equal(ofKind('snowman').length, 1);
  const figures = ofKind('minifig');
  assert.equal(figures.length, 8);
  for (const who of ['child', 'elf', 'santa']) assert.equal(figures.filter((f) => f.who === who).length, 1, who);
  for (const f of figures) assert.ok(Sc.LOOKS[f.who], 'there is a look for ' + f.who);
});

// Santa, the elf and the child are classic yellow minifigures. The five guests have skin
// colours: light nougat, nougat and medium brown.
test('five guests have come to watch: one Thai, one Black and three white, two of the white ones bald', () => {
  const cast = ['child', 'elf', 'santa'];
  const guests = ofKind('minifig').filter((f) => !cast.includes(f.who)).map((f) => Sc.LOOKS[f.who]);
  assert.equal(guests.length, 5);
  const withSkin = (skin) => guests.filter((g) => g.skin === skin);
  assert.equal(withSkin('nougat').length, 1);
  assert.equal(withSkin('mediumBrown').length, 1);
  assert.equal(withSkin('lightNougat').length, 3);
  const bald = guests.filter((g) => !g.hair);
  assert.equal(bald.length, 2);
  for (const g of bald) {
    assert.equal(g.skin, 'lightNougat');
    assert.equal(g.hat, undefined, 'no hat, or nobody could tell');
  }
  // no two guests are dressed alike
  assert.equal(new Set(guests.map((g) => g.torso + ' ' + g.legs)).size, 5);
});

test('everything inside the railway loop stands on the baseplate', () => {
  const b = Sc.BASEPLATE;
  const inside = props.filter((p) => Math.hypot(p.at[0] - Sc.TRACK.centre[0], p.at[1] - Sc.TRACK.centre[1]) < Sc.TRACK.radius);
  assert.ok(inside.length >= 10);
  for (const p of inside) {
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

// --- village, railway and mountains -----------------------------------------------------------

const distFromLoop = (x, z) => Math.hypot(x - Sc.TRACK.centre[0], z - Sc.TRACK.centre[1]);

test('there is a village of at least four houses, in different colours', () => {
  const houses = ofKind('house');
  assert.ok(houses.length >= 4);
  assert.ok(new Set(houses.map((h) => h.wall)).size >= 3);
  for (const h of houses) assert.ok(h.size[0] >= 6 && h.size[1] >= 5, 'big enough for a minifigure to live in');
});

test('the railway is a loop on the baseplate that goes right round the robot', () => {
  const t = Sc.TRACK, b = Sc.BASEPLATE, half = t.width / 2;
  assert.equal(t.radius, 40, 'the radius of standard LEGO curved track');
  assert.ok(t.centre[0] - t.radius - half >= b.min[0] && t.centre[0] + t.radius + half <= b.max[0]);
  assert.ok(t.centre[1] - t.radius - half >= b.min[1] && t.centre[1] + t.radius + half <= b.max[1]);
  const f = robotFootprint();
  for (const [x, z] of [[f.minX, f.minZ], [f.minX, f.maxZ], [f.maxX, f.minZ], [f.maxX, f.maxZ]])
    assert.ok(distFromLoop(x, z) < t.radius - half - 1.5, 'robot corner ' + x + ', ' + z);
});

test('nothing stands on the track: everything is clear inside the loop or clear outside it', () => {
  const inner = Sc.TRACK.radius - Sc.TRACK.width / 2, outer = Sc.TRACK.radius + Sc.TRACK.width / 2;
  for (const p of props) {
    const d = distFromLoop(p.at[0], p.at[1]);
    assert.ok(d + p.r <= inner - 0.5 || d - p.r >= outer + 0.5, p.kind + ' ' + (p.who || p.id || '') + ' at ' + p.at);
  }
});

test('the houses all stand outside the loop, so the train runs between them and the robot', () => {
  const outer = Sc.TRACK.radius + Sc.TRACK.width / 2;
  for (const h of ofKind('house')) assert.ok(distFromLoop(h.at[0], h.at[1]) - h.r >= outer + 0.5, h.id + ' at ' + h.at);
});

test('there are fir trees, most of them out among the houses', () => {
  const firs = ofKind('fir');
  assert.ok(firs.length >= 10, 'firs: ' + firs.length);
  const outside = firs.filter((f) => distFromLoop(f.at[0], f.at[1]) > Sc.TRACK.radius);
  assert.ok(outside.length >= 7);
  assert.ok(new Set(firs.map((f) => f.size)).size >= 3, 'in a mix of sizes');
});

test('what stands outside the loop keeps to the back and sides, and stops short of the mountains', () => {
  const range = Sc.mountains();
  const foot = Math.min(...range.columns.map((c) => distFromLoop(c.x, c.z) - range.column / 2));
  for (const p of props) {
    const d = distFromLoop(p.at[0], p.at[1]);
    if (d < Sc.TRACK.radius) continue;
    assert.ok(p.at[1] <= 12, p.kind + ' at ' + p.at + ' would stand between the viewer and the robot');
    assert.ok(d + p.r <= foot - 1, p.kind + ' at ' + p.at + ' is in the mountains');
  }
});

test('the train is an engine pulling at least three wagons, and is much shorter than the loop', () => {
  assert.equal(Sc.TRAIN.cars[0].kind, 'engine');
  assert.ok(Sc.TRAIN.cars.length >= 4);
  const length = Sc.TRAIN.cars.reduce((sum, c) => sum + c.length + Sc.TRAIN.gap, 0);
  assert.ok(length < (2 * Math.PI * Sc.TRACK.radius) / 4);
  for (const c of Sc.TRAIN.cars) assert.ok(c.length <= 12, 'short enough for the curve');
});

test('the mountains are the same every time, built in whole brick steps', () => {
  const a = Sc.mountains(), b = Sc.mountains();
  assert.deepEqual(a, b);
  assert.ok(a.columns.length > 200, 'columns: ' + a.columns.length);
  for (const c of a.columns) {
    const steps = c.h / a.step;
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-9 && steps >= 1, 'height ' + c.h);
  }
});

test('the mountains stand well beyond the railway, behind and beside the scene, never in front', () => {
  const m = Sc.mountains();
  for (const c of m.columns) {
    assert.ok(distFromLoop(c.x, c.z) >= Sc.TRACK.radius + 28, 'too close: ' + c.x + ', ' + c.z);
    assert.ok(c.z <= 45, 'in front of the scene: ' + c.x + ', ' + c.z);
  }
});

test('the mountains tower over the robot, with snow on the heights and rock below', () => {
  const m = Sc.mountains();
  const tallest = Math.max(...m.columns.map((c) => c.h));
  assert.ok(tallest >= 45, 'tallest ' + tallest);
  assert.ok(m.columns.some((c) => c.snow) && m.columns.some((c) => !c.snow));
  for (const c of m.columns) if (c.h >= tallest * 0.75) assert.equal(c.snow, true, 'a high column without snow');
});

// --- lamp posts ----------------------------------------------------------------------------------

test('four lamp posts stand round the robot, one towards each corner, inside the railway', () => {
  const lamps = ofKind('lamp');
  assert.equal(lamps.length, 4);
  const corners = lamps.map((l) => (l.at[0] > 0 ? 'right' : 'left') + ' ' + (l.at[1] > 0 ? 'front' : 'back')).sort();
  assert.deepEqual(corners, ['left back', 'left front', 'right back', 'right front']);
  const f = robotFootprint();
  for (const l of lamps) {
    assert.ok(distFromLoop(l.at[0], l.at[1]) < Sc.TRACK.radius - Sc.TRACK.width / 2);
    // close enough to light the robot: within twenty studs of its footprint
    const dx = Math.max(f.minX - l.at[0], 0, l.at[0] - f.maxX), dz = Math.max(f.minZ - l.at[1], 0, l.at[1] - f.maxZ);
    assert.ok(Math.hypot(dx, dz) <= 20, 'lamp at ' + l.at + ' is ' + Math.hypot(dx, dz).toFixed(1) + ' away');
  }
});

test('four floodlights sit on the baseplate, two in front of the robot and two behind', () => {
  const floods = ofKind('flood');
  assert.equal(floods.length, 4);
  assert.equal(floods.filter((l) => l.at[1] > 0).length, 2);
  assert.equal(floods.filter((l) => l.at[1] < 0).length, 2);
  const f = robotFootprint();
  for (const l of floods) {
    assert.ok(l.at[0] > f.minX && l.at[0] < f.maxX, 'in line with the robot, so it lights the cube face on');
    assert.ok(Math.abs(l.at[1]) < 20, 'and close by');
  }
});

test('the Thai guest and one of the bald guests stand side by side, hand in hand', () => {
  const figures = ofKind('minifig');
  const holding = figures.filter((f) => f.holds);
  assert.equal(holding.length, 1, 'one of the pair says whose hand it holds');
  const a = holding[0], b = figures.find((f) => f.who === a.holds);
  assert.ok(b, 'the other one is in the scene');
  const looks = [Sc.LOOKS[a.who], Sc.LOOKS[b.who]];
  assert.equal(looks.filter((l) => l.skin === 'nougat').length, 1);
  assert.equal(looks.filter((l) => l.skin === 'lightNougat' && !l.hair).length, 1);
  // close enough for their hands to meet, but not standing in each other
  const dx = b.at[0] - a.at[0], dz = b.at[1] - a.at[1], apart = Math.hypot(dx, dz);
  assert.ok(apart >= a.r + b.r && apart <= 3.4, 'they are ' + apart.toFixed(2) + ' apart');
  // looking the same way, and beside each other rather than one behind the other
  assert.equal(a.facing, b.facing);
  const ahead = [Math.sin(a.facing), Math.cos(a.facing)];
  assert.ok(Math.abs(dx * ahead[0] + dz * ahead[1]) < 0.1, 'one stands ahead of the other');
});
