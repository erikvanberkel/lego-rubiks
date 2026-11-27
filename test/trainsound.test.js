const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/trainsound.js');

const TURN = 2 * Math.PI;

test('a steam engine chuffs four times for each turn of its driving wheels', () => {
  const r = 1.25;
  assert.equal(T.chuffsBetween(0, TURN * r, r), 4);
  assert.equal(T.chuffsBetween(0, TURN * r * 2.5, r), 10);
  assert.equal(T.chuffsBetween(3, 3, r), 0, 'standing still is silent');
});

test('a chuff happens exactly when the wheel passes a quarter turn', () => {
  const r = 1.25, quarter = (TURN * r) / 4;
  assert.equal(T.chuffsBetween(quarter - 0.01, quarter + 0.01, r), 1);
  assert.equal(T.chuffsBetween(quarter + 0.01, quarter + 0.5, r), 0);
});

test('the first chuff of each four is the strong one', () => {
  assert.ok(T.chuffAccent(0) > T.chuffAccent(1));
  assert.equal(T.chuffAccent(1), T.chuffAccent(2));
  assert.equal(T.chuffAccent(4), T.chuffAccent(0));
  for (let i = 0; i < 8; i++) assert.ok(T.chuffAccent(i) > 0 && T.chuffAccent(i) <= 1);
});

test('the wheels clack over a rail joint sixteen times a lap', () => {
  const R = 40;
  assert.equal(T.jointsBetween(0, TURN * R, R), 16);
  assert.equal(T.jointsBetween(0, 1, R), 0);
});

test('the train is loudest close to the listener and fades with distance, but never to nothing', () => {
  assert.equal(T.loudness(10), 1);
  assert.equal(T.loudness(T.NEAR), 1);
  let last = 1;
  for (const d of [60, 90, 130, 200, 400]) {
    const l = T.loudness(d);
    assert.ok(l < last && l > 0, d + ' studs: ' + l);
    last = l;
  }
  assert.ok(T.loudness(150) < 0.4, 'the far side of the loop is clearly quieter');
});

test('the sound sits left or right with the train on screen, and stays in range off screen', () => {
  assert.equal(T.pan(0), 0);
  assert.ok(T.pan(-0.5) < 0 && T.pan(0.5) > 0);
  assert.equal(T.pan(-3), -T.pan(3));
  assert.ok(Math.abs(T.pan(5)) <= 1);
});

test('the whistle goes "too-toot": two blasts, the first one longer', () => {
  assert.equal(T.TOOT.length, 2);
  const [first, second] = T.TOOT;
  assert.ok(first.length > second.length);
  assert.ok(second.start > first.start + first.length, 'with a gap between them');
  assert.ok(second.start + second.length < 1.2, 'and it is over in about a second');
});

test('it whistles now and then: every quarter to half a minute or so', () => {
  assert.equal(T.nextTootIn(() => 0), T.TOOT_EVERY[0]);
  assert.ok(Math.abs(T.nextTootIn(() => 0.999999) - T.TOOT_EVERY[1]) < 0.001);
  assert.ok(T.TOOT_EVERY[0] >= 10 && T.TOOT_EVERY[1] <= 40);
});

test('with no audio available the train still keeps time and still decides when to whistle', () => {
  const sound = T.createTrainSound(() => 0);
  let toots = 0;
  // Sixty-two seconds at 9 studs a second, in sixtieths of a second. (Not a whole number of
  // intervals, so rounding in the running time cannot change the count.)
  const seconds = 62;
  for (let i = 1; i <= seconds * 60; i++) {
    const r = sound.update({ output: null, travelled: (i * 9) / 60, wheelRadius: 1.25, loopRadius: 40, distance: 80, pan: 0, dt: 1 / 60 });
    if (r.tooted) toots++;
  }
  assert.equal(toots, Math.floor(seconds / T.TOOT_EVERY[0]), 'one whistle per interval');
  const chuffs = sound.state().chuffs;
  assert.ok(Math.abs(chuffs - T.chuffsBetween(0, seconds * 9, 1.25)) <= 1, 'chuffs counted: ' + chuffs);
});

test('a long pause does not come out as a burst of chuffs', () => {
  const sound = T.createTrainSound(() => 0.5);
  sound.update({ output: null, travelled: 0, wheelRadius: 1.25, loopRadius: 40, distance: 80, pan: 0, dt: 1 / 60 });
  const r = sound.update({ output: null, travelled: 500, wheelRadius: 1.25, loopRadius: 40, distance: 80, pan: 0, dt: 55 });
  assert.ok(r.chuffs <= 2, 'chuffs this frame: ' + r.chuffs);
});
