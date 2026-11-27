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

test('the motors use the no-load speeds from LEGO\'s specification sheets', () => {
  // Large angular motor 45602: 175 rpm. Medium angular motor 45603: 185 rpm. Both at 7.2 V.
  assert.equal(motor('table').noLoadRpm, 175);
  assert.equal(motor('lift').noLoadRpm, 175);
  for (const j of ['grip', 'wrist', 'sensor']) assert.equal(motor(j).noLoadRpm, 185);
});

test('the gearbox is the 48:1 train with a 10-tooth motor pinion', () => {
  assert.equal(Snd.GEARBOX.ratio, 48);
  assert.equal(Snd.GEARBOX.pinionTeeth, 10);
});

test('output rpm follows from how each joint is driven', () => {
  // Directly driven joints: one revolution per 2 pi radians.
  for (const j of ['table', 'wrist', 'sensor']) near(Snd.outputRpm(motor(j), 2 * Math.PI), 60);
  // Lift: a 12-tooth pinion (radius 0.75 studs) climbing a rack.
  near(Snd.outputRpm(motor('lift'), 2 * Math.PI * 0.75), 60);
  // Claw: joint 0..1 is 2 studs of rack travel on an 8-tooth pinion (radius 0.5 studs).
  near(Snd.outputRpm(motor('grip'), 1), (60 * 2) / (2 * Math.PI * 0.5));
  near(Snd.outputRpm(motor('table'), -2 * Math.PI), 60);
});

test('a quarter turn of the table in 0.45 s peaks at about 50 rpm, well under full speed', () => {
  const peak = (1.5 * (Math.PI / 2)) / 0.45; // a smooth start and stop peaks at 1.5x the average
  const rpm = Snd.outputRpm(motor('table'), peak);
  near(rpm, 50, 0.1);
  near(Snd.levels(REST, moved('table', peak / 60), 1 / 60).table, 50 / 175, 0.001);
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

test('at no-load speed the large motor spins inside at 140 rev/s and its first gear mesh whines at 1400 Hz', () => {
  const p = Snd.voiceParams(1, motor('table'));
  near(p.motorHz, (175 * 48) / 60);
  near(p.motorHz, 140);
  near(p.whine, 1400);          // 10-tooth pinion on the motor shaft
  near(p.freq, 140 * (9 / 4));  // second stage: 9 teeth on a shaft turning 4x slower
  near(p.rattle, 140 * (10 / 12)); // third stage: 10 teeth on a shaft turning 12x slower
});

test('the medium motor is a little faster, so a little higher', () => {
  const large = Snd.voiceParams(1, motor('table')), medium = Snd.voiceParams(1, motor('wrist'));
  near(medium.motorHz, (185 * 48) / 60);
  assert.ok(medium.whine > large.whine && medium.freq > large.freq);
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

test('every housing rings between 2 and 5 kHz, the large motors lowest', () => {
  for (const m of Snd.MOTORS) assert.ok(m.body >= 2000 && m.body <= 5000, m.joint + ' ' + m.body);
  assert.equal(Math.min(...Snd.MOTORS.map((m) => m.body)), motor('table').body);
  assert.ok(motor('wrist').body > motor('table').body);
});
