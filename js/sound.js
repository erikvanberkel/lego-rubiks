// Motor sounds, synthesised sample by sample (no audio files) from how fast real LEGO
// motors turn.
//
// Nothing here is scripted per action. Every frame the engine looks at how far each joint
// moved, works out how fast the output shaft of the motor driving it must be turning, and
// from that how fast the little electric motor and each gear inside the housing are
// turning. A motor that is not turning is silent.
//
// A small geared motor does not hum like an oscillator. It clicks, hundreds or thousands of
// times a second, and the clicks ring the plastic around it. That is what is modelled:
//   brushes     the brushes snap from one commutator segment to the next, six times a
//               motor turn: a gritty buzz, with a hiss of brush noise under it
//   gear teeth  every tooth ticks as it meets its partner. The first mesh ticks so fast it
//               blurs into the whine; the last ones are slow enough to hear as a rattle.
//               No two plastic teeth are quite alike, so every gear has its own rhythm.
//   racks       the lift and the claw drive racks outside the motor; their teeth tick too
//   backlash    a gear train has play. Starting, a motor takes it up with a "tk"; stopping,
//               the gears settle back with a softer one.
//   housing     the clicks ring the motor's shell and the beams it is pinned to, each at
//               its own pitches, which do not change with speed
//   load        a motor that is pushing (lifting, squeezing the cube, twisting a layer)
//               clicks harder than one running free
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
// ASSUMPTIONS: nobody seems to have published the gear train inside the angular motors, so
// the NXT train stands in for it. It is the same kind of motor (a small DC motor behind a
// plastic spur gearbox) with nearly the same output speed, so the pitches should be close,
// but they are an estimate, not a measurement. The three-segment commutator is what almost
// every small DC motor has, not something seen inside this one. The resonances and how hard
// each motor works are tuning choices, made to sound right, not measured.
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

  // The internal gearbox: the motor's pinion, then each later stage as (teeth on the
  // driving gear) and (how many times slower than the motor its shaft turns).
  const GEARBOX = {
    ratio: 48,               // motor turns per output turn
    pinionTeeth: 10,         // on the motor shaft: the fastest mesh, heard as the whine
    stages: [
      { teeth: 9, slower: 4 },   // 9:27, after the first 1:4: the buzz
      { teeth: 10, slower: 12 }, // 10:20, after 1:4 and 1:3: the rattle
      { teeth: 10, slower: 24 }, // 10:13:20, the last stage before the output: the tick
    ],
    brushTicks: 6,           // per motor turn: three commutator segments, two brushes
  };

  // Which motor drives which joint, and how many output-shaft turns one unit of the joint
  // takes. The pinion sizes and claw travel mirror build.js. All five are the medium motor.
  //   vol    how loud, so the ear can tell identical motors apart (a tuning choice)
  //   frame  the pitch the beams it is pinned to ring at, in Hz (a tuning choice)
  //   rack   the pinion outside the motor that drives a rack, in teeth (0 for none)
  const TURN = 2 * Math.PI;
  const MOTORS = [
    { joint: 'table', type: 'medium', vol: 0.9, frame: 520, rack: 0, revsPerUnit: 1 / TURN },            // direct drive, radians
    { joint: 'lift', type: 'medium', vol: 0.8, frame: 610, rack: 24, revsPerUnit: 1 / (TURN * 1.5) },    // 24-tooth pinion on a rack, studs
    { joint: 'wrist', type: 'medium', vol: 0.7, frame: 700, rack: 0, revsPerUnit: 1 / TURN },            // direct drive, radians
    { joint: 'grip', type: 'medium', vol: 0.6, frame: 830, rack: 8, revsPerUnit: 2 / (TURN * 0.5) },     // 0..1 is 2 studs on an 8-tooth pinion
    { joint: 'sensor', type: 'medium', vol: 0.45, frame: 960, rack: 0, revsPerUnit: 1 / TURN },          // direct drive, radians
  ].map((m) => Object.assign(m, TYPES[m.type]));

  // Fast-forwarding the animation cannot make a motor sound faster than it could really
  // go: this is the no-load speed on a full 9 V, relative to the 7.2 V figure.
  const MAX_LEVEL = 1.22;
  const MASTER = 0.13;
  const RESPONSE = 0.012; // seconds; small motors start and stop almost at once

  // Output shaft speed, in rpm, for a joint moving at jointSpeed units per second.
  const outputRpm = (m, jointSpeed) => Math.abs(jointSpeed) * m.revsPerUnit * 60;

  // How hard each motor has to push, from 0 (turning freely) to 1 (straining), given which
  // way it turns (v) and the joints. Tuning choices, but each follows from the build.
  const LOAD = {
    // Twisting the bottom layer against the two the claw holds, or carrying the whole cube.
    table: (v, j) => (j.grip > 0.5 ? 0.8 : 0.35),
    // Raising the bridge and the cube; going down, gravity does most of the work.
    lift: (v) => (v > 0 ? 0.75 : 0.15),
    // Rolling the cube once it is lifted clear, or turning the empty jaws.
    wrist: (v, j) => (j.lift > 0.5 ? 0.45 : 0.15),
    // Closing on the cube squeezes hardest at the end; opening is easy.
    grip: (v, j) => (v > 0 ? 0.25 + 0.75 * Math.max(0, Math.min(1, (j.grip - 0.75) / 0.25)) : 0.15),
    // A light arm.
    sensor: () => 0.1,
  };

  // Each motor's signed speed, as a fraction of its no-load speed (negative turns the other
  // way), and its load, from two joint snapshots dt seconds apart.
  function drives(prev, cur, dt) {
    const out = {};
    for (const m of MOTORS) {
      const v = dt > 0 ? (cur[m.joint] - prev[m.joint]) / dt : 0;
      const level = Math.min(MAX_LEVEL, outputRpm(m, v) / m.noLoadRpm);
      out[m.joint] = { level: v < 0 ? -level : level, load: level > 0 ? LOAD[m.joint](v, cur) : 0 };
    }
    return out;
  }

  // How fast each motor is turning, as a fraction of its no-load speed.
  function levels(prev, cur, dt) {
    const d = drives(prev, cur, dt), out = {};
    for (const m of MOTORS) out[m.joint] = Math.abs(d[m.joint].level);
    return out;
  }

  // How often each part of one motor clicks at a given level, in clicks per second.
  function voiceParams(level, m) {
    const rpm = level * m.noLoadRpm;
    const motorHz = (rpm / 60) * GEARBOX.ratio; // turns per second of the electric motor inside
    const [second, third, fourth] = GEARBOX.stages.map((s) => (motorHz * s.teeth) / s.slower);
    return {
      rpm,
      motorHz,
      brushes: motorHz * GEARBOX.brushTicks,
      whine: motorHz * GEARBOX.pinionTeeth,
      buzz: second,
      rattle: third,
      tick: fourth,
      rack: (motorHz * m.rack) / GEARBOX.ratio,
    };
  }

  // Everything the sample-by-sample code needs to know about one motor, as plain numbers,
  // so it can be posted to the audio thread.
  function spec(m) {
    // Per motor turn; how many take turns (teeth); loudness; ms to die away; how much of
    // it is a spray of noise rather than a clean snap (a tooth snaps the same way every
    // time, which is what makes a gear whine; brushes spark); and what it rings: 0 the
    // housing's high modes, 1 its lower ones, 2 the beams it is pinned to.
    const clicks = [
      { perRev: GEARBOX.brushTicks, teeth: GEARBOX.brushTicks, amp: 0.45, ms: 0.12, noise: 0.7, ring: 0 },
      { perRev: GEARBOX.pinionTeeth, teeth: GEARBOX.pinionTeeth, amp: 0.7, ms: 0.18, noise: 0.15, ring: 0 },
      ...GEARBOX.stages.map((s, i) => ({
        perRev: s.teeth / s.slower, teeth: s.teeth, amp: [0.85, 1, 1.1][i], ms: [0.3, 0.5, 0.8][i], noise: 0.2, ring: [1, 1, 2][i],
      })),
    ];
    // The pinion outside: the bridge's two pinions turn together on one shaft, and the
    // claw's one pinion meets both racks at once, so each tooth is one (double) tick.
    if (m.rack) clicks.push({ perRev: m.rack / GEARBOX.ratio, teeth: m.rack, amp: 1.3, ms: 1.1, noise: 0.3, ring: 2 });
    return {
      joint: m.joint,
      turnsPerLevel: (m.noLoadRpm / 60) * GEARBOX.ratio,
      body: m.body,
      frame: m.frame,
      vol: m.vol,
      response: RESPONSE,
      clicks,
    };
  }

  // The sound itself, sample by sample. This function uses nothing from outside itself, so
  // the same code runs under node for the tests and, turned back into source, on the audio
  // thread.
  function dsp() {
    const START = 0.006; // level at which a stopped motor counts as moving again
    const STOP = 0.003;  // and below which a moving one counts as stopped
    const GAIN = 4.6;    // overall loudness: keeps the motors as loud against the train as they were
    const QUIET = 0.1;   // seconds of silence before a motor stops being computed
    const WATCHDOG = 0.12; // seconds without news before a motor winds down (hidden tab)
    const TURN_ = 2 * Math.PI;

    // Small, fast, repeatable random numbers in [0, 1).
    function random(seed) {
      let s = seed | 0 || 1;
      return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return (s >>> 0) / 4294967296;
      };
    }

    // A resonance: band-pass with a peak gain of 1, ringing for longer the higher q is.
    function resonance(sampleRate, freq, q, gain) {
      const w = (TURN_ * Math.min(freq, sampleRate * 0.45)) / sampleRate;
      const alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
      return { b0: alpha / a0, a1: (-2 * Math.cos(w)) / a0, a2: (1 - alpha) / a0, gain, x1: 0, x2: 0, y1: 0, y2: 0 };
    }
    function ring(r, x) {
      const y = r.b0 * (x - r.x2) - r.a1 * r.y1 - r.a2 * r.y2;
      r.x2 = r.x1;
      r.x1 = x;
      r.y2 = r.y1;
      r.y1 = y;
      return y * r.gain;
    }

    class Motor {
      constructor(spec, sampleRate, seed) {
        const rnd = random(seed);
        const fade = (seconds) => Math.exp(-1 / (seconds * sampleRate));
        this.rnd = rnd;
        this.sampleRate = sampleRate;
        this.turnsPerLevel = spec.turnsPerLevel / sampleRate; // motor turns per sample at level 1
        this.follow = 1 - fade(spec.response);
        this.followLoad = 1 - fade(0.05);
        this.watchdog = WATCHDOG * sampleRate;
        this.gain = spec.vol * GAIN;
        this.target = 0;
        this.level = 0;
        this.load = 0;
        this.loadNow = 0;
        this.since = 0;
        this.running = false;
        this.asleep = true;
        this.quiet = 0;
        this.drift = 0; // a slow wander in speed: no motor turns perfectly evenly
        this.driftK = 1 - Math.exp((-TURN_ * 5) / sampleRate);
        this.starts = 0;
        this.stops = 0;
        // Every tooth (or commutator segment) is a little different, and stays so.
        this.clicks = spec.clicks.map((c) => ({
          perRev: c.perRev,
          amp: c.amp,
          decay: fade(c.ms / 1000),
          noise: c.noise,
          ring: c.ring,
          err: Array.from({ length: c.teeth }, () => 0.75 + 0.5 * rnd()),
          phase: rnd(),
          tooth: 0,
          env: 0,
          last: 0,
          count: 0,
        }));
        // Backlash: clicks still to come, as [samples to wait, loudness].
        this.pending = [];
        this.kickEnv = 0;
        this.kickLast = 0;
        this.kickDecay = fade(0.0015);
        // The housing (high and lower modes) and the beams the motor is pinned to.
        const b = spec.body, f = spec.frame;
        this.rings = [
          [resonance(sampleRate, b * 0.8, 9, 1), resonance(sampleRate, b, 12, 1.4),
            resonance(sampleRate, b * 1.55, 10, 0.9), resonance(sampleRate, b * 2.2, 8, 0.6)],
          [resonance(sampleRate, b * 0.42, 7, 1), resonance(sampleRate, b * 0.6, 6, 0.8)],
          [resonance(sampleRate, f, 5, 1.2), resonance(sampleRate, f * 1.7, 6, 0.9), resonance(sampleRate, f * 2.9, 7, 0.6)],
        ];
        this.hp = { x: 0, y: 0, k: Math.exp((-TURN_ * 90) / sampleRate) };
        this.lp = { y: 0, k: 1 - Math.exp((-TURN_ * 8000) / sampleRate) };
      }

      // level: signed fraction of no-load speed; load: 0 (free) to 1 (straining).
      set(level, load) {
        this.target = level || 0;
        this.load = load || 0;
        this.since = 0;
        if (this.target !== 0) this.asleep = false;
      }

      kick(list) {
        for (const [ms, amp] of list) this.pending.push([Math.round((ms / 1000) * this.sampleRate), amp]);
      }

      // Adds this motor's sound for the next n samples into out.
      render(out, n) {
        if (this.asleep) return;
        const rnd = this.rnd, clicks = this.clicks, nc = clicks.length;
        const [hi, mid, low] = this.rings, hp = this.hp, lp = this.lp;
        for (let i = 0; i < n; i++) {
          if (++this.since > this.watchdog) this.target = 0;
          this.level += (this.target - this.level) * this.follow;
          this.loadNow += (this.load - this.loadNow) * this.followLoad;
          const speed = Math.abs(this.level), load = this.loadNow;

          if (!this.running && speed > START) {
            // Taking up the play in the gear train, stage by stage: the output's the loudest.
            this.running = true;
            this.starts++;
            this.kick([[0, 0.35], [1.6, 0.55], [4.2, 1.2]]);
          } else if (this.running && speed < STOP) {
            this.running = false;
            this.stops++;
            this.kick([[0, 0.55], [2.8, 0.25]]);
          }

          this.drift += (rnd() * 2 - 1 - this.drift) * this.driftK;
          const turns = speed * this.turnsPerLevel * (1 + 1.6 * this.drift);
          const hit = (0.6 + 0.4 * Math.min(speed, 1)) * (1 + 1.2 * load);

          let b0 = 0, b1 = 0, b2 = 0;
          for (let k = 0; k < nc; k++) {
            const c = clicks[k];
            if (this.running) {
              c.phase += turns * c.perRev;
              if (c.phase >= 1) {
                c.phase -= Math.floor(c.phase);
                c.tooth = (c.tooth + 1) % c.err.length;
                c.env += c.amp * c.err[c.tooth] * hit * (0.92 + 0.16 * rnd());
                c.count++;
              }
            }
            if (c.env > 1e-6 || c.last !== 0) {
              // The snap is the sudden step of the contact (the same every time), the
              // spray is noise riding on it.
              const x = c.env - c.last + c.noise * c.env * (rnd() * 2 - 1);
              c.last = c.env > 1e-6 ? c.env : 0;
              c.env = c.last * c.decay;
              if (c.ring === 0) b0 += x;
              else if (c.ring === 1) b1 += x;
              else b2 += x;
            }
          }
          // The brushes hiss all the time they are sliding.
          if (this.running) b0 += 0.025 * Math.sqrt(speed) * (1 + 0.6 * load) * (rnd() * 2 - 1);

          if (this.pending.length) {
            for (let p = this.pending.length - 1; p >= 0; p--) {
              if (this.pending[p][0]-- <= 0) {
                this.kickEnv += this.pending[p][1] * (0.6 + load);
                this.pending.splice(p, 1);
              }
            }
          }
          if (this.kickEnv > 1e-6 || this.kickLast !== 0) {
            const x = this.kickEnv - this.kickLast + this.kickEnv * (rnd() * 2 - 1);
            this.kickLast = this.kickEnv > 1e-6 ? this.kickEnv : 0;
            this.kickEnv = this.kickLast * this.kickDecay;
            b2 += x;
            b1 += 0.5 * x;
          }

          let y = 0.08 * (b0 + b1);
          for (let r = 0; r < hi.length; r++) y += ring(hi[r], b0);
          for (let r = 0; r < mid.length; r++) y += ring(mid[r], b1 + 0.4 * b2);
          for (let r = 0; r < low.length; r++) y += ring(low[r], b2);

          // No rumble (the housing is far too small) and nothing harsh on top.
          hp.y = hp.k * (hp.y + y - hp.x);
          hp.x = y;
          lp.y += (hp.y - lp.y) * lp.k;
          out[i] += lp.y * this.gain;

          // Fall asleep once stopped and rung out, so a still robot costs nothing.
          const still = !this.running && this.target === 0 && speed < 1e-5 && !this.pending.length && this.kickEnv < 1e-6;
          if (still && Math.abs(lp.y) < 1e-5) {
            if (++this.quiet > QUIET * this.sampleRate) this.sleep();
          } else this.quiet = 0;
          if (this.asleep) return;
        }
      }

      sleep() {
        this.asleep = true;
        this.quiet = 0;
        this.level = 0;
        for (const c of this.clicks) c.env = c.last = 0;
        this.kickEnv = this.kickLast = 0;
        for (const group of this.rings) for (const r of group) r.x1 = r.x2 = r.y1 = r.y2 = 0;
        this.hp.x = this.hp.y = this.lp.y = 0;
      }
    }

    // All the motors, mixed into one output.
    class Bank {
      constructor(specs, sampleRate) {
        this.motors = specs.map((s, i) => new Motor(s, sampleRate, Math.imul(i + 1, 2654435761) ^ 0x5bd1e995));
      }
      // drives: one { level, load } per motor, in the order of the specs.
      set(drives) {
        for (let i = 0; i < this.motors.length; i++) if (drives[i]) this.motors[i].set(drives[i].level, drives[i].load);
      }
      render(out, n) {
        out.fill(0, 0, n);
        for (const m of this.motors) m.render(out, n);
      }
    }

    return { Motor, Bank, random };
  }

  // The audio-thread side, as source text: the DSP above and a processor that runs it.
  function workletSource() {
    return [
      'const DSP = (' + dsp.toString() + ')();',
      'registerProcessor("lego-motors", class extends AudioWorkletProcessor {',
      '  constructor(options) {',
      '    super();',
      '    this.bank = new DSP.Bank(options.processorOptions.specs, sampleRate);',
      '    this.port.onmessage = (e) => this.bank.set(e.data);',
      '  }',
      '  process(inputs, outputs) {',
      '    const out = outputs[0];',
      '    this.bank.render(out[0], out[0].length);',
      '    for (let c = 1; c < out.length; c++) out[c].set(out[0]);',
      '    return true;',
      '  }',
      '});',
    ].join('\n');
  }

  // Browser only. AudioContextCtor is window.AudioContext.
  function createEngine(AudioContextCtor) {
    let ctx = null, master = null, enabled = true, prev = null, send = null, kind = 'none', wasSilent = false;
    const rpm = {}, loads = {};
    for (const m of MOTORS) rpm[m.joint] = loads[m.joint] = 0;

    function build() {
      ctx = new AudioContextCtor();
      master = ctx.createGain();
      master.gain.value = enabled ? MASTER : 0;
      const limiter = ctx.createDynamicsCompressor();
      master.connect(limiter);
      limiter.connect(ctx.destination);

      const specs = MOTORS.map(spec);
      // Older browsers, and pages not served from a secure origin, have no audio worklet:
      // run the same code on the page's own thread instead.
      function onPage() {
        const bank = new (dsp().Bank)(specs, ctx.sampleRate);
        const node = ctx.createScriptProcessor(1024, 1, 1);
        node.onaudioprocess = (e) => {
          const out = e.outputBuffer.getChannelData(0);
          bank.render(out, out.length);
        };
        node.connect(master);
        send = (d) => bank.set(d);
        kind = 'page';
      }
      if (ctx.audioWorklet && typeof AudioWorkletNode === 'function') {
        const url = URL.createObjectURL(new Blob([workletSource()], { type: 'text/javascript' }));
        ctx.audioWorklet.addModule(url).then(() => {
          const node = new AudioWorkletNode(ctx, 'lego-motors', {
            numberOfInputs: 0, outputChannelCount: [1], processorOptions: { specs },
          });
          node.connect(master);
          send = (d) => node.port.postMessage(d);
          kind = 'worklet';
        }).catch(onPage);
      } else onPage();
    }

    // Browsers only allow sound after a click or key press; call this from one.
    function unlock() {
      if (!enabled || !AudioContextCtor) return;
      if (!ctx) build();
      if (ctx.state === 'suspended') ctx.resume();
    }

    // Call once per frame with the current joints and the real time since the last call.
    function update(joints, dt) {
      const d = drives(prev || joints, joints, dt);
      prev = Object.assign({}, joints);
      let silent = true;
      for (const m of MOTORS) {
        rpm[m.joint] = Math.abs(d[m.joint].level) * m.noLoadRpm;
        loads[m.joint] = d[m.joint].load;
        if (d[m.joint].level !== 0) silent = false;
      }
      // While the robot stands still there is nothing to say after the first quiet frame.
      if (send && ctx.state === 'running' && !(silent && wasSilent)) send(MOTORS.map((m) => d[m.joint]));
      wasSilent = silent;
    }

    // Forget the last snapshot, so a joint that was snapped into place makes no sound.
    function sync(joints) {
      prev = Object.assign({}, joints);
      for (const m of MOTORS) rpm[m.joint] = loads[m.joint] = 0;
    }

    function setEnabled(on) {
      enabled = on;
      if (on) unlock();
      if (ctx) master.gain.setTargetAtTime(on ? MASTER : 0, ctx.currentTime, 0.02);
    }

    // For checks: is audio running and where, and each motor's output rpm and load.
    function state() {
      return {
        enabled, context: ctx ? ctx.state : 'none', engine: kind, master: master ? master.gain.value : 0,
        rpm: Object.assign({}, rpm), loads: Object.assign({}, loads),
      };
    }

    // The node everything plays through, for anyone who wants to meter or record it.
    const output = () => master;

    return { unlock, update, sync, setEnabled, state, output };
  }

  return { TYPES, GEARBOX, MOTORS, MAX_LEVEL, LOAD, outputRpm, drives, levels, voiceParams, spec, dsp, workletSource, createEngine };
});
