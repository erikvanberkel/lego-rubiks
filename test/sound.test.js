const test = require('node:test');
const assert = require('node:assert/strict');
const Snd = require('../js/sound.js');

const REST = { table: 0, lift: 0, grip: 0, wrist: 0, sensor: 1.3 };
const moved = (joint, by) => Object.assign({}, REST, { [joint]: REST[joint] + by });
const motor = (joint) => Snd.MOTORS.find((m) => m.joint === joint);
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= (tol || 1e-6), a + ' vs ' + b);
// Joint speed that makes a motor's output shaft turn at the given rpm.
const jointSpeedFor = (m, rpm) => rpm / 60 / m.revsPerUnit;

test('there is one voice for each of the five motors', () => {
  assert.deepEqual(Snd.MOTORS.map((m) => m.joint).sort(), ['grip', 'lift', 'sensor', 'table', 'wrist']);
});

// --- real motor figures -------------------------------------------------------------------

test('the motors use the no-load speed from the LEGO specification sheet', () => {
  // The robot is built with five medium angular motors (45603): 185 rpm at 7.2 V.
  for (const m of Snd.MOTORS) assert.equal(m.noLoadRpm, 185, m.joint);
  // The large motor (45602) is slower, 175 rpm, should one ever be swapped in.
  assert.equal(Snd.TYPES.large.noLoadRpm, 175);
});

test('the gearbox is the 48:1 train with a 10-tooth motor pinion', () => {
  assert.equal(Snd.GEARBOX.ratio, 48);
  assert.equal(Snd.GEARBOX.pinionTeeth, 10);
});

test('output rpm follows from how each joint is driven', () => {
  // Directly driven joints: one revolution per 2 pi radians.
  for (const j of ['table', 'wrist', 'sensor']) near(Snd.outputRpm(motor(j), 2 * Math.PI), 60);
  // Lift: a 24-tooth pinion (radius 1.5 studs) climbing a rack.
  near(Snd.outputRpm(motor('lift'), 2 * Math.PI * 1.5), 60);
  // Claw: joint 0..1 is 2 studs of rack travel on an 8-tooth pinion (radius 0.5 studs).
  near(Snd.outputRpm(motor('grip'), 1), (60 * 2) / (2 * Math.PI * 0.5));
  near(Snd.outputRpm(motor('table'), -2 * Math.PI), 60);
});

test('a quarter turn of the table in 0.45 s peaks at about 50 rpm, well under full speed', () => {
  const peak = (1.5 * (Math.PI / 2)) / 0.45; // a smooth start and stop peaks at 1.5x the average
  const rpm = Snd.outputRpm(motor('table'), peak);
  near(rpm, 50, 0.1);
  near(Snd.levels(REST, moved('table', peak / 60), 1 / 60).table, 50 / 185, 0.001);
});

test('lifting the bridge and closing the claw both stay well under the no-load speed', () => {
  const P = require('../js/planner.js');
  // Lift: 2.2 studs in the first 30% of a roll. Claw: 0..1 over one grip action.
  const lift = Snd.outputRpm(motor('lift'), (1.5 * 2.2) / (0.3 * P.DUR.flip1));
  const grip = Snd.outputRpm(motor('grip'), 1.5 / P.DUR.grip);
  assert.ok(lift < 185 * 0.6, 'lift ' + lift);
  assert.ok(grip < 185 * 0.85, 'grip ' + grip);
});

// --- from joint movement to motor effort --------------------------------------------------

test('a robot at rest is silent', () => {
  const lv = Snd.levels(REST, REST, 1 / 60);
  for (const m of Snd.MOTORS) assert.equal(lv[m.joint], 0);
});

test('a motor turning at its no-load speed has level 1, in either direction', () => {
  for (const m of Snd.MOTORS) {
    const dt = 1 / 60, step = jointSpeedFor(m, m.noLoadRpm) * dt;
    near(Snd.levels(REST, moved(m.joint, step), dt)[m.joint], 1, 1e-9);
    near(Snd.levels(REST, moved(m.joint, -step), dt)[m.joint], 1, 1e-9);
  }
});

test('only the motor that moved makes a sound', () => {
  const lv = Snd.levels(REST, moved('lift', 0.1), 1 / 60);
  assert.ok(lv.lift > 0);
  for (const j of ['table', 'grip', 'wrist', 'sensor']) assert.equal(lv[j], 0);
});

test('a motor cannot be heard going faster than it could on a full 9 V', () => {
  // Measured no-load speeds at 9 V are about 1.22x the 7.2 V figures.
  assert.ok(Snd.MAX_LEVEL >= 1.2 && Snd.MAX_LEVEL <= 1.3);
  assert.equal(Snd.levels(REST, moved('table', 500), 1 / 60).table, Snd.MAX_LEVEL);
});

test('a zero or missing time step gives silence, not NaN', () => {
  for (const dt of [0, -1, NaN, undefined]) {
    const lv = Snd.levels(REST, moved('table', 1), dt);
    for (const m of Snd.MOTORS) assert.equal(lv[m.joint], 0);
  }
});

// --- from motor effort to sound -----------------------------------------------------------

test('at no-load speed the motor spins inside at 148 rev/s and its first gear mesh whines at 1480 Hz', () => {
  const p = Snd.voiceParams(1, motor('table'));
  near(p.motorHz, (185 * 48) / 60);
  near(p.motorHz, 148);
  near(p.whine, 1480);          // 10-tooth pinion on the motor shaft
  near(p.freq, 148 * (9 / 4));  // second stage: 9 teeth on a shaft turning 4x slower
  near(p.rattle, 148 * (10 / 12)); // third stage: 10 teeth on a shaft turning 12x slower
});

test('every pitch is proportional to speed', () => {
  for (const m of Snd.MOTORS) {
    const full = Snd.voiceParams(1, m), half = Snd.voiceParams(0.5, m);
    for (const k of ['motorHz', 'whine', 'freq', 'rattle']) near(half[k], full[k] / 2);
  }
});

test('two motors of the same type at the same speed sound the same pitch', () => {
  assert.equal(Snd.voiceParams(0.7, motor('grip')).whine, Snd.voiceParams(0.7, motor('sensor')).whine);
});

test('a stopped motor has no volume, and volume rises with speed up to a ceiling', () => {
  const m = motor('table');
  assert.equal(Snd.voiceParams(0, m).gain, 0);
  assert.ok(Snd.voiceParams(0.2, m).gain < Snd.voiceParams(1, m).gain);
  assert.equal(Snd.voiceParams(1, m).gain, Snd.voiceParams(Snd.MAX_LEVEL, m).gain);
  assert.ok(Snd.voiceParams(Snd.MAX_LEVEL, m).gain <= 1);
});

test('the whine is not a harmonic of the buzz, so the two do not fuse into one note', () => {
  for (const m of Snd.MOTORS) {
    const p = Snd.voiceParams(1, m), ratio = p.whine / p.freq;
    assert.ok(ratio > 2.5, m.joint);
    assert.ok(Math.abs(ratio - Math.round(ratio)) > 0.05, m.joint + ' ' + ratio);
  }
});

test('every housing rings between 2 and 5 kHz, a larger one lower', () => {
  for (const m of Snd.MOTORS) assert.ok(m.body >= 2000 && m.body <= 5000, m.joint + ' ' + m.body);
  assert.ok(Snd.TYPES.large.body < Snd.TYPES.medium.body);
});

test('identical motors are told apart by small differences in how loud each is', () => {
  const vols = Snd.MOTORS.map((m) => m.vol);
  assert.equal(new Set(vols).size, vols.length);
  for (const v of vols) assert.ok(v > 0.4 && v <= 1, String(v));
});
