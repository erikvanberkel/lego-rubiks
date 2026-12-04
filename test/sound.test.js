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

// --- how hard each motor works ----------------------------------------------------------

test('a motor knows which way it turns', () => {
  assert.ok(Snd.drives(REST, moved('table', 0.05), 1 / 60).table.level > 0);
  assert.ok(Snd.drives(REST, moved('table', -0.05), 1 / 60).table.level < 0);
  near(Math.abs(Snd.drives(REST, moved('table', -0.05), 1 / 60).table.level), Snd.levels(REST, moved('table', -0.05), 1 / 60).table);
});

test('a motor that is not turning has no load', () => {
  const d = Snd.drives(REST, REST, 1 / 60);
  for (const m of Snd.MOTORS) assert.equal(d[m.joint].load, 0, m.joint);
});

test('lifting the bridge is harder work than lowering it', () => {
  const up = Snd.drives(REST, moved('lift', 0.05), 1 / 60).lift.load;
  const down = Snd.drives(REST, moved('lift', -0.05), 1 / 60).lift.load;
  assert.ok(up > down * 2, up + ' vs ' + down);
});

test('twisting a layer against the claw is harder work than spinning the whole cube', () => {
  const open = Object.assign({}, REST, { grip: 0 }), closed = Object.assign({}, REST, { grip: 1 });
  const spin = Snd.drives(open, Object.assign({}, open, { table: 0.05 }), 1 / 60).table.load;
  const twist = Snd.drives(closed, Object.assign({}, closed, { table: 0.05 }), 1 / 60).table.load;
  assert.ok(twist > spin, twist + ' vs ' + spin);
});

test('the claw works hardest at the end of closing, when it squeezes the cube', () => {
  const at = (from, to) => Snd.drives(Object.assign({}, REST, { grip: from }), Object.assign({}, REST, { grip: to }), 1 / 60).grip.load;
  assert.ok(at(0.95, 0.99) > at(0.1, 0.14));
  assert.ok(at(0.99, 0.95) < at(0.95, 0.99), 'opening is easy');
  for (const [a, b] of [[0, 0.04], [0.5, 0.54], [0.96, 1], [1, 0.96]]) assert.ok(at(a, b) >= 0 && at(a, b) <= 1);
});

// --- what clicks, and how often -------------------------------------------------------------

test('at no-load speed the motor spins inside at 148 rev/s and its first gear mesh whines at 1480 Hz', () => {
  const p = Snd.voiceParams(1, motor('table'));
  near(p.motorHz, (185 * 48) / 60);
  near(p.motorHz, 148);
  near(p.brushes, 148 * 6);           // three commutator segments under two brushes
  near(p.whine, 1480);                // 10-tooth pinion on the motor shaft
  near(p.buzz, 148 * (9 / 4));        // second stage: 9 teeth on a shaft turning 4x slower
  near(p.rattle, 148 * (10 / 12));    // third stage: 10 teeth on a shaft turning 12x slower
  near(p.tick, 148 * (10 / 24));      // last stage: 10 teeth on a shaft turning 24x slower
  assert.equal(p.rack, 0, 'the table is driven directly');
});

test('the lift and the claw tick along their racks, once per tooth of their pinions', () => {
  assert.equal(motor('lift').rack, 24);
  assert.equal(motor('grip').rack, 8);
  // One turn of the output shaft passes all the pinion's teeth along the rack.
  near(Snd.voiceParams(1, motor('lift')).rack, (185 / 60) * 24);
  near(Snd.voiceParams(1, motor('grip')).rack, (185 / 60) * 8);
});

test('every click rate is proportional to speed', () => {
  for (const m of Snd.MOTORS) {
    const full = Snd.voiceParams(1, m), half = Snd.voiceParams(0.5, m);
    for (const k of ['motorHz', 'brushes', 'whine', 'buzz', 'rattle', 'tick', 'rack']) near(half[k], full[k] / 2);
  }
});

test('two motors of the same type at the same speed sound the same pitch', () => {
  assert.equal(Snd.voiceParams(0.7, motor('grip')).whine, Snd.voiceParams(0.7, motor('sensor')).whine);
});

test('the whine is not a harmonic of the buzz, so the two do not fuse into one note', () => {
  for (const m of Snd.MOTORS) {
    const p = Snd.voiceParams(1, m), ratio = p.whine / p.buzz;
    assert.ok(ratio > 2.5, m.joint);
    assert.ok(Math.abs(ratio - Math.round(ratio)) > 0.05, m.joint + ' ' + ratio);
  }
});

// --- the sound itself, rendered sample by sample ------------------------------------------

const DSP = Snd.dsp();
const RATE = 48000;
const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
const peak = (a) => a.reduce((s, x) => Math.max(s, Math.abs(x)), 0);
// Drive one motor through a list of [seconds, level, load], as the page does once a frame.
function play(joint, steps, seed) {
  const voice = new DSP.Motor(Snd.spec(motor(joint)), RATE, seed || 7);
  const total = steps.reduce((s, [sec]) => s + Math.round(sec * RATE), 0), out = new Float32Array(total);
  let at = 0;
  for (const [sec, level, load] of steps) {
    const end = at + Math.round(sec * RATE);
    for (; at < end; at += 800) {
      if (level !== null) voice.set(level, load);
      voice.render(out.subarray(at, Math.min(end, at + 800)), Math.min(800, end - at));
    }
  }
  return { voice, out };
}
const counts = (voice) => voice.clicks.map((c) => c.count);

test('a motor that has not been told to turn is silent', () => {
  const { out } = play('table', [[0.3, 0, 0]]);
  assert.equal(peak(out), 0);
});

test('every gear tooth and brush clicks at the rate the gearbox says', () => {
  const level = 0.5, { voice } = play('lift', [[1, level, 0.5]]);
  const p = Snd.voiceParams(level, motor('lift'));
  const expected = [p.brushes, p.whine, p.buzz, p.rattle, p.tick, p.rack];
  const got = counts(voice);
  assert.equal(got.length, expected.length);
  // Over a second, less the few milliseconds it takes to get going and the slight wander.
  got.forEach((n, i) => assert.ok(Math.abs(n - expected[i]) <= expected[i] * 0.04 + 1.5, i + ': ' + n + ' vs ' + expected[i]));
});

test('a faster motor is louder, and so is one that is pushing', () => {
  const loud = (level, load) => rms(play('table', [[0.6, level, load]]).out.subarray(RATE * 0.1));
  assert.ok(loud(0.15, 0.3) < loud(0.4, 0.3));
  assert.ok(loud(0.4, 0.3) < loud(1, 0.3));
  assert.ok(loud(0.4, 0.9) > loud(0.4, 0.1) * 1.3);
});

test('flat out and straining, the sound stays finite and within bounds', () => {
  const { out } = play('lift', [[0.5, Snd.MAX_LEVEL, 1], [0.2, -Snd.MAX_LEVEL, 1]]);
  for (const x of out) assert.ok(Number.isFinite(x));
  assert.ok(peak(out) < 4, String(peak(out)));
});

test('the gears take up their play with a "tk" when the motor starts, and settle when it stops', () => {
  // The loudest 10 ms stretch of a stretch of sound.
  const loudest = (a) => {
    let m = 0;
    for (let i = 0; i + 480 <= a.length; i += 240) m = Math.max(m, rms(a.subarray(i, i + 480)));
    return m;
  };
  for (const seed of [1, 7, 42, 99, 1234]) {
    const { voice, out } = play('table', [[0.1, 0, 0], [0.3, 0.02, 0.35], [0.2, 0, 0]], seed);
    assert.equal(voice.starts, 1);
    assert.equal(voice.stops, 1);
    // Crawling along, the start stands out well above the ticking that follows it.
    const start = loudest(out.subarray(RATE * 0.1, RATE * 0.12)), crawl = loudest(out.subarray(RATE * 0.2, RATE * 0.4));
    assert.ok(start > crawl * 2, seed + ': ' + start + ' vs ' + crawl);
    // And stopping is heard too: the moment after the motor stops is not silent.
    assert.ok(loudest(out.subarray(RATE * 0.4, RATE * 0.5)) > 0);
  }
});

test('turning back the other way passes through a stop and a fresh start', () => {
  const { voice } = play('wrist', [[0.2, 0.4, 0.2], [0.2, -0.4, 0.2]]);
  assert.equal(voice.starts, 2);
  assert.equal(voice.stops, 1);
});

test('if the page stops sending (a hidden tab), the motor winds down by itself', () => {
  const { voice, out } = play('table', [[0.05, 0.5, 0.3], [0.6, null, 0]]);
  assert.equal(peak(out.subarray(RATE * 0.4)), 0);
  assert.ok(voice.asleep, 'a still motor costs nothing to run');
});

test('the same motor started twice sounds the same, but no two motors do', () => {
  const a = play('table', [[0.2, 0.4, 0.3]]).out, b = play('table', [[0.2, 0.4, 0.3]]).out;
  assert.deepEqual(a, b);
  const c = play('table', [[0.2, 0.4, 0.3]], 99).out;
  assert.notDeepEqual(a, c);
  const frames = Snd.MOTORS.map((m) => m.frame);
  assert.equal(new Set(frames).size, frames.length, 'each is pinned to a different frame');
});

test('the audio-thread code stands on its own and plays the motors', () => {
  const vm = require('node:vm');
  let Processor = null;
  const sandbox = {
    sampleRate: RATE,
    AudioWorkletProcessor: class { constructor() { this.port = {}; } },
    registerProcessor: (name, cls) => { assert.equal(name, 'lego-motors'); Processor = cls; },
  };
  vm.runInNewContext(Snd.workletSource(), sandbox);
  assert.ok(Processor);
  const node = new Processor({ processorOptions: { specs: Snd.MOTORS.map(Snd.spec) } });
  const outputs = [[new Float32Array(128), new Float32Array(128)]];
  node.process([], outputs);
  assert.equal(peak(outputs[0][0]), 0, 'silent until told to move');
  node.port.onmessage({ data: Snd.MOTORS.map((m) => ({ level: m.joint === 'table' ? 0.5 : 0, load: 0.3 })) });
  let loudest = 0;
  for (let i = 0; i < 40; i++) {
    assert.equal(node.process([], outputs), true);
    loudest = Math.max(loudest, peak(outputs[0][0]));
    assert.deepEqual(outputs[0][1], outputs[0][0]);
  }
  assert.ok(loudest > 0);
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
