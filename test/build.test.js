const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/build.js');

// A tiny model with one fixed assembly, for exercising the rules one at a time.
const tiny = () => new B.Model().asm('chassis', { origin: [0, 0, 0] });
const errorsOf = (m, opts) => B.validate(m, opts).errors;

// --- the rules, on toy models ---------------------------------------------------------------

test('two beams side by side with their holes lined up are pinned together', () => {
  const m = tiny();
  m.beam('chassis', 5, [0, 0, 0], '+x', 'z');
  m.beam('chassis', 5, [0, 0, 1], '+x', 'z');
  const r = B.validate(m);
  assert.deepEqual(r.errors, []);
  assert.equal(r.pins.length, 5);
  assert.ok(r.pins.every((p) => p.axis === 'z' && p.cells.length === 2));
});

test('a beam that touches nothing is reported as not connected', () => {
  const m = tiny();
  m.beam('chassis', 5, [0, 0, 0], '+x', 'z');
  m.beam('chassis', 5, [0, 0, 1], '+x', 'z');
  m.beam('chassis', 3, [0, 5, 0], '+x', 'z');
  assert.match(errorsOf(m).join('\n'), /not connected/);
});

test('beams whose holes point different ways are not pinned, so they do not hold', () => {
  const m = tiny();
  m.beam('chassis', 5, [0, 0, 0], '+x', 'z');
  m.beam('chassis', 5, [0, 0, 1], '+x', 'y');
  const r = B.validate(m);
  assert.equal(r.pins.length, 0);
  assert.match(r.errors.join('\n'), /not connected/);
});

test('two parts cannot occupy the same space', () => {
  const m = tiny();
  m.beam('chassis', 5, [0, 0, 0], '+x', 'z');
  m.beam('chassis', 5, [2, 0, 0], '+y', 'z');
  assert.match(errorsOf(m).join('\n'), /same space/);
});

test('only beam lengths that exist are allowed', () => {
  const m = tiny();
  m.beam('chassis', 6, [0, 0, 0], '+x', 'z');
  assert.match(errorsOf(m).join('\n'), /1 x 6/);
});

test('three layers in a row take one long pin, not two short ones', () => {
  const m = tiny();
  for (const z of [0, 1, 2]) m.beam('chassis', 3, [0, 0, z], '+x', 'z');
  const r = B.validate(m);
  assert.deepEqual(r.errors, []);
  assert.equal(r.pins.length, 3);
  assert.ok(r.pins.every((p) => p.cells.length === 3));
});

test('an L-shaped beam makes a corner that is pinned on both legs', () => {
  const m = tiny();
  m.beam('chassis', 7, [0, 0, 0], '+y', 'x');
  m.beam('chassis', 7, [0, 0, 1], '+z', 'x');
  m.ell('chassis', [1, 0, 0], '+z', '+y', 'x');
  const r = B.validate(m);
  assert.deepEqual(r.errors, []);
  assert.equal(r.pins.length, 7); // 5 along the long leg, 2 more up the short one
});

test('an axle may pass through holes and free space but not through solid plastic', () => {
  const ok = tiny();
  ok.beam('chassis', 3, [0, 0, 0], '+y', 'x');
  ok.beam('chassis', 3, [2, 0, 0], '+y', 'x');
  ok.beam('chassis', 3, [1, 0, 0], '+y', 'x');
  ok.asm('shaft', { origin: [0, 0, 0], parent: 'chassis', pivot: [0, 1, 0], axis: 'x' });
  ok.axle('shaft', [-1, 1, 0], '+x', 5);
  ok.bush('shaft', [-1, 1, 0], 'x');
  ok.bush('shaft', [3, 1, 0], 'x');
  assert.deepEqual(errorsOf(ok), []);

  const bad = tiny();
  bad.beam('chassis', 3, [0, 0, 0], '+x', 'z');
  bad.asm('shaft', { origin: [0, 0, 0], parent: 'chassis', pivot: [0, 0, 0], axis: 'x' });
  bad.axle('shaft', [0, 0, 0], '+x', 3);
  assert.match(errorsOf(bad).join('\n'), /axle .* solid|no hole/i);
});

test('only axle lengths that exist are allowed', () => {
  const m = tiny();
  m.asm('shaft', { origin: [0, 0, 0], parent: 'chassis', pivot: [0, 0, 0], axis: 'x' });
  m.axle('shaft', [0, 0, 0], '+x', 13);
  assert.match(errorsOf(m).join('\n'), /axle of length 13/);
});

test('a perpendicular connector joins beams whose holes point different ways', () => {
  const m = tiny();
  m.beam('chassis', 5, [0, 0, 0], '+z', 'x');        // holes along x
  m.beam('chassis', 5, [2, 0, 0], '+z', 'x');
  m.connector('chassis', [1, 0, 1], '+z', '+x');     // its pins go into both, at z = 1 and 3
  m.beam('chassis', 5, [1, 1, 0], '+z', 'y');        // holes along y, sits on the connector's centre hole
  const r = B.validate(m);
  assert.deepEqual(r.errors, []);
  assert.equal(r.stubs.length, 0);
});

test('a connector pin that meets a hole pointing the wrong way is an error', () => {
  const m = tiny();
  m.beam('chassis', 5, [0, 0, 0], '+z', 'y');
  m.connector('chassis', [1, 0, 1], '+z', '+x');
  assert.match(errorsOf(m).join('\n'), /connector pin/);
});

test('a part of one assembly must not run into a part of another', () => {
  const m = tiny();
  m.beam('chassis', 5, [0, 0, 0], '+x', 'z');
  m.beam('chassis', 5, [0, 0, 1], '+x', 'z');
  m.asm('slider', { origin: [0, 0, 0], parent: 'chassis', move: (pose) => [0, pose.lift, 0] });
  m.beam('slider', 3, [0, 2, 0], '+x', 'z');
  m.beam('slider', 3, [0, 2, 1], '+x', 'z');
  m.slide('slider', 'chassis');
  const poses = [{ name: 'down', lift: -1.5 }];
  assert.match(errorsOf(m, { poses }).join('\n'), /collides/);
  assert.deepEqual(errorsOf(m, { poses: [{ name: 'resting', lift: -1 }] }), []);
});

// --- the robot ------------------------------------------------------------------------------

const robot = B.robot();
const result = B.validate(robot.model, { poses: robot.poses });
const partsOf = (kind) => robot.model.parts.filter((p) => p.kind === kind);

test('the robot passes every buildability rule, in every pose it takes', () => {
  assert.deepEqual(result.errors, []);
});

test('the robot is held together by pins: black ones, and blue ones through three layers', () => {
  const short = result.pins.filter((p) => p.cells.length === 2).length;
  const long = result.pins.filter((p) => p.cells.length === 3).length;
  assert.ok(short > 100, 'short pins: ' + short);
  assert.ok(long > 20, 'long pins: ' + long);
});

test('every beam in the robot is a length LEGO makes', () => {
  for (const p of partsOf('beam')) assert.ok(B.BEAM_LENGTHS.includes(p.meta.n), p.id + ' ' + p.meta.n);
  assert.ok(partsOf('beam').length > 60);
});

test('the only bare connector pins are the four on the bridge carriages', () => {
  assert.equal(result.stubs.length, 4);
  assert.ok(result.stubs.every((s) => s.asm === 'bridge'));
});

test('the wrist axis is at the height of the cube centre and the pads meet its faces', () => {
  const d = robot.dims;
  assert.equal(d.wristY, d.cubeHalf);
  assert.ok(Math.abs(d.padFace - d.cubeHalf) < 1e-9);
});

test('the claw pinion sits between its two racks and the lift pinions on theirs', () => {
  const gears = partsOf('gear');
  assert.equal(gears.filter((g) => g.meta.teeth === 8).length, 1);
  assert.equal(gears.filter((g) => g.meta.teeth === 24).length, 2);
  assert.equal(partsOf('rack').length, 4);
});

test('five motors, each with a turning part in a different moving assembly', () => {
  const rotors = partsOf('rotor').map((p) => p.asm).sort();
  assert.deepEqual(rotors, ['arm', 'gripShaft', 'liftShaft', 'padL', 'table']);
});

test('the sensor can reach the centre, edge and corner stickers of the top face', () => {
  const d = robot.dims;
  assert.ok(d.sensorReach.min < 0.6, 'closest approach to the cube axis: ' + d.sensorReach.min);
  assert.ok(d.sensorReach.max > 3.6);
  assert.ok(d.sensorClearance > 0.5 && d.sensorClearance < 2, 'gap above the cube: ' + d.sensorClearance);
});

test('every motor housing, the hub and the sensor are held on by at least two pins', () => {
  for (const kind of ['motor', 'hub', 'sensor'])
    for (const p of partsOf(kind)) assert.ok(result.held[p.id] >= 2, p.id + ' ' + (p.meta.name || '') + ': ' + result.held[p.id]);
});

test('the only beams held by a single pin are small guides that rest against a rail or column', () => {
  const loose = result.loose.map((id) => robot.model.parts.find((p) => p.id === id));
  assert.ok(loose.length <= 5, result.loose.join(' '));
  for (const p of loose) {
    assert.ok(p.meta.n <= 3, p.id + ' is ' + p.meta.n + ' long');
    assert.ok(['bridge', 'jawL', 'jawR'].includes(p.asm), p.id + ' in ' + p.asm);
  }
});
