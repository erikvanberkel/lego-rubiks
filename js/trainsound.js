// The sound of the train, synthesised with the Web Audio API (no audio files).
//
// Like the motor sounds, nothing is scripted: every frame the page says how far the train
// has travelled, and the sounds follow from that.
//   chuff    four to each turn of the driving wheels, the first of each four the strong one
//   clack    over each joint in the rails, sixteen to a lap
//   whistle  "too-toot", two blasts, now and then (and whenever toot() is called)
// The train is louder when it is near the camera and sits left or right with where it is
// on screen. It plays through the same output as the motor sounds, so the same switch
// turns it off.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).trainsound = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TURN = 2 * Math.PI;
  const CHUFFS_PER_TURN = 4;   // two cylinders, each pushing both ways
  const JOINTS_PER_LAP = 16;   // a circle of standard curves is sixteen pieces
  const NEAR = 45;             // studs: closer than this the train is at full volume
  const TOOT = [{ start: 0, length: 0.42 }, { start: 0.54, length: 0.22 }]; // seconds: "too", "toot"
  const TOOT_EVERY = [15, 30]; // seconds between whistles: at least, at most
  const LEVEL = 1.5;           // against the motors, which share the output

  // How many times something that happens every `every` studs happened between two
  // distances. The tiny nudge keeps an exact multiple from landing just short.
  const crossings = (d0, d1, every) => Math.floor(d1 / every + 1e-9) - Math.floor(d0 / every + 1e-9);
  const chuffsBetween = (d0, d1, wheelRadius) => crossings(d0, d1, (TURN * wheelRadius) / CHUFFS_PER_TURN);
  const jointsBetween = (d0, d1, loopRadius) => crossings(d0, d1, (TURN * loopRadius) / JOINTS_PER_LAP);

  // CHUFF-chuff-chuff-chuff.
  const chuffAccent = (index) => (((index % CHUFFS_PER_TURN) + CHUFFS_PER_TURN) % CHUFFS_PER_TURN === 0 ? 1 : 0.6);

  // 1 when close, falling away with distance.
  const loudness = (distance) => (distance <= NEAR ? 1 : Math.pow(NEAR / distance, 1.3));

  // Left-right position from where the train is across the screen (-1 left edge, 1 right).
  const pan = (screenX) => Math.max(-0.9, Math.min(0.9, screenX * 0.8));

  const nextTootIn = (rng) => TOOT_EVERY[0] + rng() * (TOOT_EVERY[1] - TOOT_EVERY[0]);

  function createTrainSound(rng) {
    rng = rng || Math.random;
    let last = null, untilToot = nextTootIn(rng);
    let chuffs = 0, toots = 0, level = 0;
    let ctx = null, bus = null, panner = null, noise = null;

    // Build the train's own corner of the audio graph the first time there is somewhere
    // to play it: everything goes through `bus` (distance) and `panner` (left-right).
    function connect(output) {
      if (ctx === output.context) return;
      ctx = output.context;
      bus = ctx.createGain();
      bus.gain.value = 0;
      panner = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
      bus.connect(panner).connect(output);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      // A steady low rumble of wheels on rails under everything else.
      const rumble = ctx.createBufferSource();
      rumble.buffer = noise;
      rumble.loop = true;
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 180;
      const quiet = ctx.createGain();
      quiet.gain.value = 0.22;
      rumble.connect(low).connect(quiet).connect(bus);
      rumble.start();
    }

    // A burst of noise through a filter, with a sharp start and a quick fade.
    function burst(at, type, frequency, q, peak, fade) {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(peak, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + fade);
      source.connect(filter).connect(gain).connect(bus);
      source.start(at, Math.random() * 0.5);
      source.stop(at + fade + 0.05);
    }
    function chuff(at, accent) {
      // the breathy exhaust, and a lower thump with the strong beat
      burst(at, 'bandpass', 620 + 260 * accent, 0.8, 0.75 * accent, 0.15);
      if (accent === 1) burst(at, 'lowpass', 240, 0.7, 0.5, 0.18);
    }
    function clack(at) {
      for (const dt of [0, 0.085]) burst(at + dt, 'highpass', 2600, 0.7, 0.22, 0.035);
    }
    // One blast of the whistle: three notes together, each sliding up into pitch, with a
    // breath of steam.
    function blast(at, length) {
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, at);
      env.gain.exponentialRampToValueAtTime(1, at + 0.035);
      env.gain.setValueAtTime(1, at + length - 0.05);
      env.gain.exponentialRampToValueAtTime(0.0001, at + length + 0.06);
      env.connect(bus);
      for (const f of [622, 740, 932]) {
        for (const [type, amount] of [['sine', 0.2], ['triangle', 0.09]]) {
          const osc = ctx.createOscillator();
          osc.type = type;
          osc.frequency.setValueAtTime(f * 0.955, at);
          osc.frequency.exponentialRampToValueAtTime(f, at + 0.07);
          const g = ctx.createGain();
          g.gain.value = amount;
          osc.connect(g).connect(env);
          osc.start(at);
          osc.stop(at + length + 0.1);
        }
      }
      const steam = ctx.createBufferSource();
      steam.buffer = noise;
      steam.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 2400;
      band.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.value = 0.12;
      steam.connect(band).connect(g).connect(env);
      steam.start(at);
      steam.stop(at + length + 0.1);
    }

    // Too-toot. Safe to call at any time; without audio it only counts.
    function toot() {
      toots++;
      if (!ctx || ctx.state !== 'running') return;
      const at = ctx.currentTime + 0.03;
      for (const b of TOOT) blast(at + b.start, b.length);
    }

    // Call once a frame.
    //   output       the audio node to play through, or null if there is no audio yet
    //   travelled    how far the train has gone, in studs
    //   wheelRadius  of the engine's driving wheels; loopRadius of the track
    //   distance     from the listener to the engine; pan from pan(screenX)
    //   dt           seconds since the last call
    // Returns what happened this frame, so the page can show a puff of steam with a whistle.
    function update(f) {
      const from = last === null ? f.travelled : last;
      last = f.travelled;
      // After a pause (a hidden tab) do not play everything that was missed.
      const n = Math.min(2, Math.max(0, chuffsBetween(from, f.travelled, f.wheelRadius)));
      const joints = Math.min(1, Math.max(0, jointsBetween(from, f.travelled, f.loopRadius)));
      const first = Math.floor(f.travelled / ((TURN * f.wheelRadius) / CHUFFS_PER_TURN) + 1e-9) - n + 1;
      chuffs += n;
      untilToot -= f.dt;
      const tooted = untilToot <= 0;
      if (tooted) untilToot = nextTootIn(rng);
      level = loudness(f.distance);

      const playing = f.output && f.output.context.state === 'running';
      if (playing) {
        connect(f.output);
        const t = ctx.currentTime;
        bus.gain.cancelScheduledValues(t);
        bus.gain.setTargetAtTime(LEVEL * level, t, 0.12);
        // If the frames stop coming, fade out instead of rumbling on.
        bus.gain.setTargetAtTime(0, t + 0.3, 0.1);
        if (panner.pan) panner.pan.setTargetAtTime(f.pan, t, 0.12);
        for (let i = 0; i < n; i++) chuff(t + 0.005 + i * 0.05, chuffAccent(first + i));
        if (joints) clack(t + 0.01);
      }
      if (tooted) toot();
      return { chuffs: n, joints, tooted };
    }

    const state = () => ({ chuffs, toots, level, connected: !!bus });

    return { update, toot, state };
  }

  return { CHUFFS_PER_TURN, JOINTS_PER_LAP, NEAR, TOOT, TOOT_EVERY, chuffsBetween, jointsBetween, chuffAccent, loudness, pan, nextTootIn, createTrainSound };
});
