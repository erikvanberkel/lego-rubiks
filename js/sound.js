// Motor sounds, synthesised with the Web Audio API (no audio files) from how fast real
// LEGO motors turn.
//
// Nothing here is scripted per action. Every frame the engine looks at how far each joint
// moved, works out how fast the output shaft of the motor driving it must be turning, and
// from that how fast the little electric motor and each gear inside the housing are
// turning. Those speeds are the pitches you hear. A motor that is not turning is silent.
//
// Sources for the numbers:
//   LEGO Education technical specification sheets, at 7.2 V:
//     Technic Large Angular Motor 45602    no-load 175 rpm, 135 rpm at best efficiency
//     Technic Medium Angular Motor 45603   no-load 185 rpm, 135 rpm at best efficiency
//   Philo's motor measurements (philohome.com/motors/motorcomp.htm), no load at 9 V:
//     Spike L 213 rpm, Spike M 228 rpm, i.e. about 1.22x the 7.2 V figures
//   Philo's NXT motor teardown (philohome.com/nxtmotor/nxtmotor.htm), motor to output:
//     10:30:40 (1:4), 9:27 (1:3), 10:20 (1:2), 10:13:20 (1:2), overall 1:48
//
// ASSUMPTION: nobody seems to have published the gear train inside the angular motors, so
// the NXT train stands in for it. It is the same kind of motor (a small DC motor behind a
// plastic spur gearbox) with nearly the same output speed, so the pitches should be close,
// but they are an estimate, not a measurement.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).sound = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // noLoadRpm  output shaft speed with nothing attached, at 7.2 V
  // body       the pitch the plastic housing rings at, in Hz (a tuning choice, not measured)
  const TYPES = {
    large: { noLoadRpm: 175, body: 2300 },
    medium: { noLoadRpm: 185, body: 3100 },
  };

  // The internal gearbox. Each mesh makes a tone at (teeth passing per second).
  const GEARBOX = {
    ratio: 48,          // motor turns per output turn
    pinionTeeth: 10,    // on the motor shaft: the fastest mesh, heard as the whine
    secondMesh: 9 / 4,  // 9 teeth on a shaft turning 4x slower: the buzz
    thirdMesh: 10 / 12, // 10 teeth on a shaft turning 12x slower: the rattle
  };

  // Which motor drives which joint, and how many output-shaft turns one unit of the joint
  // takes. The pinion sizes and claw travel mirror build.js. All five are the medium motor;
  // `vol` is a tuning choice that gives each a slightly different loudness, so the ear can
  // tell them apart.
  const TURN = 2 * Math.PI;
  const MOTORS = [
    { joint: 'table', type: 'medium', vol: 0.9, revsPerUnit: 1 / TURN },          // direct drive, radians
    { joint: 'lift', type: 'medium', vol: 0.8, revsPerUnit: 1 / (TURN * 1.5) },   // 24-tooth pinion on a rack, studs
    { joint: 'wrist', type: 'medium', vol: 0.7, revsPerUnit: 1 / TURN },          // direct drive, radians
    { joint: 'grip', type: 'medium', vol: 0.6, revsPerUnit: 2 / (TURN * 0.5) },   // 0..1 is 2 studs on an 8-tooth pinion
    { joint: 'sensor', type: 'medium', vol: 0.45, revsPerUnit: 1 / TURN },        // direct drive, radians
  ].map((m) => Object.assign(m, TYPES[m.type]));

  // Fast-forwarding the animation cannot make a motor sound faster than it could really
  // go: this is the no-load speed on a full 9 V, relative to the 7.2 V figure.
  const MAX_LEVEL = 1.22;
  const MASTER = 0.13;
  const RESPONSE = 0.012; // seconds; small motors start and stop almost at once

  // Output shaft speed, in rpm, for a joint moving at jointSpeed units per second.
  const outputRpm = (m, jointSpeed) => Math.abs(jointSpeed) * m.revsPerUnit * 60;

  // How fast each motor is turning as a fraction of its no-load speed, from two joint
  // snapshots dt seconds apart.
  function levels(prev, cur, dt) {
    const out = {};
    for (const m of MOTORS) {
      const speed = dt > 0 ? (cur[m.joint] - prev[m.joint]) / dt : 0;
      out[m.joint] = Math.min(MAX_LEVEL, outputRpm(m, speed) / m.noLoadRpm);
    }
    return out;
  }

  // What one motor sounds like at a given level.
  function voiceParams(level, m) {
    const rpm = level * m.noLoadRpm;
    const motorHz = (rpm / 60) * GEARBOX.ratio; // turns per second of the electric motor inside
    return {
      rpm,
      motorHz,
      whine: motorHz * GEARBOX.pinionTeeth,
      freq: motorHz * GEARBOX.secondMesh,
      rattle: motorHz * GEARBOX.thirdMesh,
      gain: m.vol * Math.pow(Math.min(level, 1), 0.6),
    };
  }

  // Browser only. AudioContextCtor is window.AudioContext.
  function createEngine(AudioContextCtor) {
    let ctx = null, master = null, enabled = true, prev = null;
    const voices = {};
    const rpm = {};
    for (const m of MOTORS) rpm[m.joint] = 0;

    function build() {
      ctx = new AudioContextCtor();
      master = ctx.createGain();
      master.gain.value = enabled ? MASTER : 0;
      const limiter = ctx.createDynamicsCompressor();
      master.connect(limiter);
      limiter.connect(ctx.destination);

      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

      for (const m of MOTORS) {
        const out = ctx.createGain();
        out.gain.value = 0;

        // Sources: the second gear mesh (buzz), the first (whine), and hiss from the train.
        const buzz = ctx.createOscillator();
        buzz.type = 'sawtooth';
        const whine = ctx.createOscillator();
        whine.type = 'sawtooth';
        const whineGain = ctx.createGain();
        whineGain.gain.value = 0.4;
        const grit = ctx.createBufferSource();
        grit.buffer = noise;
        grit.loop = true;
        const gritBand = ctx.createBiquadFilter();
        gritBand.type = 'bandpass';
        gritBand.frequency.value = m.body * 1.3;
        gritBand.Q.value = 0.8;
        const gritGain = ctx.createGain();
        gritGain.gain.value = 0.35;

        // Rattle: the third mesh is too low to hear as a note; it makes the loudness flutter.
        const flutter = ctx.createGain();
        flutter.gain.value = 0.65;
        const rattle = ctx.createOscillator();
        rattle.type = 'sine';
        const rattleDepth = ctx.createGain();
        rattleDepth.gain.value = 0.35;
        rattle.connect(rattleDepth).connect(flutter.gain);

        // The housing: far too small to put out bass, rings at its own pitch, nothing
        // harsh on top.
        const thin = ctx.createBiquadFilter();
        thin.type = 'highpass';
        thin.frequency.value = 350;
        thin.Q.value = 0.7;
        const ring = ctx.createBiquadFilter();
        ring.type = 'peaking';
        ring.frequency.value = m.body;
        ring.Q.value = 3;
        ring.gain.value = 10;
        const top = ctx.createBiquadFilter();
        top.type = 'lowpass';
        top.frequency.value = 7500;

        buzz.connect(flutter);
        whine.connect(whineGain).connect(flutter);
        grit.connect(gritBand).connect(gritGain).connect(flutter);
        flutter.connect(thin).connect(ring).connect(top).connect(out).connect(master);
        buzz.start();
        whine.start();
        rattle.start();
        grit.start(0, Math.random() * 2);
        voices[m.joint] = { out, buzz, whine, rattle };
      }
    }

    // Browsers only allow sound after a click or key press; call this from one.
    function unlock() {
      if (!enabled || !AudioContextCtor) return;
      if (!ctx) build();
      if (ctx.state === 'suspended') ctx.resume();
    }

    // Call once per frame with the current joints and the real time since the last call.
    function update(joints, dt) {
      const lv = levels(prev || joints, joints, dt);
      prev = Object.assign({}, joints);
      const running = ctx && ctx.state === 'running';
      for (const m of MOTORS) {
        const p = voiceParams(lv[m.joint], m);
        rpm[m.joint] = p.rpm;
        if (!running) continue;
        const t = ctx.currentTime;
        const v = voices[m.joint];
        v.out.gain.cancelScheduledValues(t);
        v.out.gain.setTargetAtTime(p.gain, t, RESPONSE);
        // If the frames stop coming (hidden tab), fade out instead of droning on.
        v.out.gain.setTargetAtTime(0, t + 0.12, 0.04);
        if (p.gain > 0) {
          v.buzz.frequency.setTargetAtTime(p.freq, t, RESPONSE);
          v.whine.frequency.setTargetAtTime(p.whine, t, RESPONSE);
          v.rattle.frequency.setTargetAtTime(p.rattle, t, RESPONSE);
        }
      }
    }

    // Forget the last snapshot, so a joint that was snapped into place makes no sound.
    function sync(joints) {
      prev = Object.assign({}, joints);
      for (const m of MOTORS) rpm[m.joint] = 0;
    }

    function setEnabled(on) {
      enabled = on;
      if (on) unlock();
      if (ctx) master.gain.setTargetAtTime(on ? MASTER : 0, ctx.currentTime, 0.02);
    }

    // For checks: is audio running, and each motor's current output rpm and loudness.
    function state() {
      const gains = {};
      for (const m of MOTORS) gains[m.joint] = voices[m.joint] ? voices[m.joint].out.gain.value : 0;
      return {
        enabled, context: ctx ? ctx.state : 'none', master: master ? master.gain.value : 0,
        gains, rpm: Object.assign({}, rpm),
      };
    }

    // The node everything plays through, for anyone who wants to meter or record it.
    const output = () => master;

    return { unlock, update, sync, setEnabled, state, output };
  }

  return { TYPES, GEARBOX, MOTORS, MAX_LEVEL, outputRpm, levels, voiceParams, createEngine };
});
