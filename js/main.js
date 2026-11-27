// The page: 3D scene, the cube's view, the animation of each robot action, and the controls.
(function () {
  'use strict';
  const THREE = window.THREE;
  const { cube: C, solver: S, sim: Sim, planner: P, lego: L, robot: R, sound: Snd } = window.RC;
  const D = R.DIM;
  const STICKER = { U: 0xf4f4f2, R: 0xc8102e, F: 0x009b48, D: 0xffd500, L: 0xff6a13, B: 0x0051ba };
  const BACKDROP = 0xdde4ea;
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

  // --- scene ----------------------------------------------------------------------------
  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKDROP);
  scene.fog = new THREE.Fog(BACKDROP, 110, 240);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new THREE.RoomEnvironment(), 0.04).texture;

  // The near plane is as far out as the closest zoom allows: depth precision, and with it
  // the ability to tell nearly touching surfaces apart, improves in proportion.
  const camera = new THREE.PerspectiveCamera(34, 1, 3, 500);
  camera.position.set(46, 27, 70);
  const controls = new THREE.OrbitControls(camera, canvas);
  controls.target.set(1.5, 5, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 22;
  controls.maxDistance = 150;
  controls.maxPolarAngle = Math.PI * 0.53;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0xaab4be, 0.45));
  const sun = new THREE.DirectionalLight(0xffffff, 0.8);
  sun.position.set(24, 48, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 140 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(240, 72).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: BACKDROP, roughness: 0.95, metalness: 0, envMapIntensity: 0.12 })
  );
  ground.position.y = D.GROUND;
  ground.receiveShadow = true;
  scene.add(ground);

  const robot = R.build();
  scene.add(robot.group);
  const sound = Snd.createEngine(window.AudioContext || window.webkitAudioContext);

  // --- the cube's view --------------------------------------------------------------------
  let machine = new Sim.Machine();
  const cubeGroup = new THREE.Group();
  const pivot = new THREE.Group(); // holds a layer while it turns
  cubeGroup.add(pivot);
  scene.add(cubeGroup);

  const cubieMeshes = (function buildCubies() {
    const s = D.CUBIE;
    const body = L.rboxGeometry(s - 0.04, s - 0.04, s - 0.04, 0.22, 0.14);
    const sticker = new THREE.ShapeGeometry(L.roundedRect(s - 0.36, s - 0.36, 0.26), 6);
    const forward = new THREE.Vector3(0, 0, 1);
    return machine.cube.cubies.map((cubie) => {
      const g = new THREE.Group();
      g.add(L.mesh(body, 0x15161a, 0.5));
      for (const f of C.FACES) {
        const n = C.NORMAL[f];
        if (C.dot(cubie.home, n) !== 1) continue;
        const m = L.mesh(sticker, STICKER[f], 0.28);
        m.castShadow = false;
        const dir = new THREE.Vector3(...n);
        m.position.copy(dir).multiplyScalar(s / 2 - 0.012);
        m.quaternion.setFromUnitVectors(forward, dir);
        g.add(m);
      }
      cubeGroup.add(g);
      return g;
    });
  })();

  const quatOf = (m) =>
    new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1)
    );

  // Place the whole cube: its settled orientation, plus any motion in progress.
  function poseCube(extra, lift) {
    cubeGroup.quaternion.copy(quatOf(machine.O));
    if (extra) cubeGroup.quaternion.premultiply(extra);
    cubeGroup.position.set(0, D.HALF + (lift || 0), 0);
  }

  // Snap every cubie to where the model says it is.
  function syncCube() {
    pivot.quaternion.identity();
    machine.cube.cubies.forEach((cubie, i) => {
      const g = cubieMeshes[i];
      cubeGroup.add(g);
      g.position.set(cubie.pos[0] * D.CUBIE, cubie.pos[1] * D.CUBIE, cubie.pos[2] * D.CUBIE);
      g.quaternion.copy(quatOf(cubie.rot));
    });
    poseCube();
  }

  // --- tweens -----------------------------------------------------------------------------
  class Abort extends Error {}
  const seq = { speed: 1, tweens: new Set() };
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const smooth = (x) => ((x = clamp01(x)), x * x * (3 - 2 * x));
  const linear = (x) => x;

  // Calls fn with eased progress 0..1 over `seconds` (at 1x speed). Resolves when done.
  function tween(seconds, fn, ease) {
    if (seq.speed === Infinity || seconds <= 0) {
      fn(1);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      seq.tweens.add({ t: 0, seconds, fn, ease: ease || smooth, resolve, reject });
    });
  }
  function stepTweens(dt) {
    for (const tw of Array.from(seq.tweens)) {
      tw.t = Math.min(1, tw.t + (dt * seq.speed) / tw.seconds);
      tw.fn(tw.ease(tw.t));
      if (tw.t >= 1) {
        seq.tweens.delete(tw);
        tw.resolve();
      }
    }
  }
  function abortTweens() {
    for (const tw of Array.from(seq.tweens)) tw.reject(new Abort());
    seq.tweens.clear();
  }

  // --- animating one robot action -----------------------------------------------------------
  const j = robot.joints;
  const turnOf = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle);

  function layerMeshes(n) {
    return cubieMeshes.filter((_, i) => C.dot(machine.cube.cubies[i].pos, n) === 1);
  }

  async function animate(op) {
    const seconds = P.duration(op);
    if (op.type === 'grip') {
      const from = j.grip, to = op.closed ? 1 : 0;
      await tween(seconds, (e) => (j.grip = from + (to - from) * e));
    } else if (op.type === 'spin') {
      const from = j.table, angle = (op.q * Math.PI) / 2;
      await tween(seconds, (e) => {
        j.table = from + angle * e;
        poseCube(turnOf(Y, angle * e));
      });
    } else if (op.type === 'flip') {
      // Lift, roll, lower. The roll waits until the cube is clear of the cradle's posts.
      const from = j.wrist, angle = (op.q * Math.PI) / 2;
      await tween(seconds, (t) => {
        const roll = smooth((t - 0.28) / 0.44);
        j.lift = D.LIFT * (smooth(t / 0.3) - smooth((t - 0.7) / 0.3));
        j.wrist = from + angle * roll;
        poseCube(turnOf(X, angle * roll), j.lift);
      }, linear);
    } else if (op.type === 'turn') {
      // The jaws hold the upper two layers; the bottom layer goes round with the table.
      const down = machine.localOf([0, -1, 0]);
      const axis = new THREE.Vector3(-down[0], -down[1], -down[2]);
      const from = j.table, angle = (op.q * Math.PI) / 2;
      for (const m of layerMeshes(down)) pivot.add(m);
      await tween(seconds, (e) => {
        j.table = from + angle * e;
        pivot.quaternion.setFromAxisAngle(axis, angle * e);
      });
    } else if (op.type === 'scan') {
      await animateScan(seconds);
    }
    machine.apply(op);
    syncCube();
  }

  // --- scanning ---------------------------------------------------------------------------
  let scanned = null; // while scanning: what the sensor has seen so far, by facelet index

  // The sticker under the sensor for a given arm angle and cube pose.
  function stickerUnderSensor(armAngle, cubeQuat) {
    const inv = cubeQuat.clone().invert();
    const p = robot.sensorPosition(armAngle);
    p.y -= D.HALF;
    p.applyQuaternion(inv);
    const up = Y.clone().applyQuaternion(inv);
    const grid = (v) => Math.max(-1, Math.min(1, Math.round(v / D.CUBIE)));
    return machine.cube.faceletAt([grid(p.x), grid(p.y), grid(p.z)], [Math.round(up.x), Math.round(up.y), Math.round(up.z)]);
  }

  function record(reading) {
    scanned[reading.index] = reading.color;
    robot.setSensorLight(STICKER[reading.color]);
    renderNet();
  }

  // Centre first, then one full turn of the table with the sensor stepping between the
  // edge and corner radius every 45 degrees.
  async function animateScan(seconds) {
    const base = quatOf(machine.O);
    const k = seconds / 2.2;
    await tween(0.3 * k, (e) => (j.sensor = D.PARK * (1 - e)));
    record(stickerUnderSensor(0, base));
    await tween(0.12 * k, (e) => (j.sensor = D.EDGE * e));
    const from = j.table;
    // The sensor swings in at an angle, so the first edge sticker comes under it a little
    // way into the turn; after that there is one sticker every 45 degrees.
    const stop = (n) => D.SCAN_PHASE + (n * Math.PI) / 4;
    let next = 0;
    await tween(1.48 * k, (e) => {
      const phi = e * Math.PI * 2;
      j.table = from + phi;
      j.sensor = D.EDGE + ((D.CORNER - D.EDGE) * (1 - Math.cos(4 * (phi - D.SCAN_PHASE)))) / 2;
      poseCube(turnOf(Y, phi));
      for (; next < 8 && phi >= stop(next) - 1e-9; next++) {
        const at = turnOf(Y, stop(next)).multiply(base);
        record(stickerUnderSensor(next % 2 ? D.CORNER : D.EDGE, at));
      }
    });
    await tween(0.3 * k, (e) => (j.sensor = D.EDGE + (D.PARK - D.EDGE) * e));
    robot.setSensorLight(null);
  }

  // --- scrambling (by an invisible hand: the cube floats up, gets mixed, and settles) -------
  const FLOAT = 2.3;
  async function twistFree(move, seconds) {
    const n = C.NORMAL[move.face];
    const axis = new THREE.Vector3(...n);
    const angle = move.k === 3 ? Math.PI / 2 : (-move.k * Math.PI) / 2;
    for (const m of layerMeshes(n)) pivot.add(m);
    await tween(seconds, (e) => pivot.quaternion.setFromAxisAngle(axis, angle * e));
    machine.cube.move(move.face, move.k);
    syncCube();
    cubeGroup.position.y = D.HALF + FLOAT;
  }

  // --- controls ---------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const ui = {
    scramble: $('scramble'), solve: $('solve'), stop: $('stop'), speed: $('speed'), speedLabel: $('speedLabel'),
    scan: $('scan'), sound: $('sound'), status: $('status'), moves: $('moves'), net: $('net'), stats: $('stats'),
  };
  const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16];
  let busy = false;
  let idleWaiters = [];

  const setStatus = (text) => (ui.status.textContent = text);

  // The unfolded cube: what the robot knows about the stickers.
  const netCells = [];
  (function buildNet() {
    const origin = { U: [3, 0], L: [0, 3], F: [3, 3], R: [6, 3], B: [9, 3], D: [3, 6] };
    C.FACELETS.forEach((f, i) => {
      const cell = document.createElement('i');
      const [c0, r0] = origin[f.face];
      cell.style.gridColumn = c0 + (i % 3) + 1;
      cell.style.gridRow = r0 + (((i % 9) / 3) | 0) + 1;
      ui.net.appendChild(cell);
      netCells.push(cell);
    });
  })();
  const css = (hex) => '#' + hex.toString(16).padStart(6, '0');
  function renderNet() {
    const known = scanned || machine.cube.facelets();
    netCells.forEach((cell, i) => {
      cell.style.background = known[i] ? css(STICKER[known[i]]) : '';
      cell.classList.toggle('unknown', !known[i]);
    });
  }

  function showSolution(moves) {
    ui.moves.textContent = '';
    for (const m of moves || []) {
      const el = document.createElement('span');
      el.textContent = C.formatMove(m);
      ui.moves.appendChild(el);
    }
  }
  function markMove(i, state) {
    const el = ui.moves.children[i];
    if (el) el.className = state;
  }

  // Put the robot back in its resting pose, in step with the model.
  function home() {
    const quarter = Math.PI / 2;
    machine.grip = false;
    j.lift = 0;
    j.grip = 0;
    j.sensor = D.PARK;
    // Both are four-fold symmetric, so keep only the quarter they ended on.
    j.table = (Math.round(j.table / quarter) % 4) * quarter;
    j.wrist = (Math.round(j.wrist / quarter) % 4) * quarter;
    robot.setSensorLight(null);
    scanned = null;
    syncCube();
    renderNet();
    sound.sync(j); // snapping the joints home is not motor movement
  }

  // Run one job (scramble or solve) with the buttons locked; Stop aborts it.
  async function run(job) {
    if (busy) return;
    busy = true;
    document.body.classList.add('busy');
    try {
      await job();
    } catch (err) {
      if (!(err instanceof Abort)) {
        console.error(err);
        setStatus('Something went wrong: ' + err.message);
      } else {
        setStatus('Stopped.');
        robot.setGlyph('smile');
      }
    } finally {
      home();
      busy = false;
      document.body.classList.remove('busy');
      idleWaiters.splice(0).forEach((resolve) => resolve());
    }
  }

  function scramble() {
    return run(async () => {
      showSolution(null);
      ui.stats.textContent = '';
      setStatus('Scrambling…');
      robot.setGlyph('blank');
      await tween(0.35, (e) => (cubeGroup.position.y = D.HALF + FLOAT * e));
      for (const move of C.randomScramble(25)) {
        await twistFree(move, 0.09);
        renderNet();
      }
      await tween(0.35, (e) => (cubeGroup.position.y = D.HALF + FLOAT * (1 - e)));
      setStatus('Scrambled. Press Solve.');
      robot.setGlyph('smile');
    });
  }

  function solve() {
    return run(async () => {
      if (machine.cube.isSolved()) {
        setStatus('Already solved. Scramble it first.');
        return;
      }
      showSolution(null);
      ui.stats.textContent = '';
      let facelets;
      if (ui.scan.checked) {
        setStatus('Scanning the six faces…');
        robot.setGlyph('eye');
        scanned = new Array(54).fill(null);
        renderNet();
        for (const op of P.scanPlan(machine.O, machine.grip)) await animate(op);
        facelets = scanned.join('');
        scanned = null;
      } else {
        facelets = machine.cube.facelets();
      }

      setStatus('Thinking…');
      robot.setGlyph('think');
      await tween(0.3, () => {});
      const found = S.solve(facelets, { timeMs: 300 });
      const best = P.pickBest(found.solutions, machine.O, machine.grip);
      showSolution(best.moves);
      ui.stats.textContent =
        best.moves.length + ' turns · ' + best.ops.length + ' robot actions · ' + Math.round(best.time) + ' s at 1×';

      for (const op of best.ops) {
        if (op.type === 'turn') {
          const move = best.moves[op.move];
          markMove(op.move, 'current');
          robot.setGlyph(move.face);
          setStatus('Move ' + (op.move + 1) + ' of ' + best.moves.length + ': ' + C.formatMove(move));
        }
        await animate(op);
        if (op.type === 'turn') {
          markMove(op.move, 'done');
          renderNet();
        }
      }

      if (!machine.cube.isSolved()) throw new Error('the cube did not end up solved');
      setStatus('Solved in ' + best.moves.length + ' moves.');
      robot.setGlyph('check');
      const from = j.table;
      await tween(1.6, (e) => {
        j.table = from + e * Math.PI * 2;
        poseCube(turnOf(Y, e * Math.PI * 2));
      });
      robot.setGlyph('smile');
    });
  }

  function stop() {
    abortTweens();
  }

  function setSpeed(v) {
    seq.speed = v;
    const i = SPEEDS.indexOf(v);
    if (i >= 0) ui.speed.value = i;
    ui.speedLabel.textContent = v === Infinity ? 'instant' : v + '×';
  }

  ui.scramble.addEventListener('click', scramble);
  ui.solve.addEventListener('click', solve);
  ui.stop.addEventListener('click', stop);
  ui.speed.addEventListener('input', () => setSpeed(SPEEDS[+ui.speed.value]));
  ui.sound.addEventListener('change', () => sound.setEnabled(ui.sound.checked));

  // Hiding the panel: the Hide button puts it away, leaving a small Controls button in its
  // place; the H key does either. The choice is remembered for the next visit.
  const PANEL_KEY = 'twisty.panelHidden';
  const showPanel = $('showPanel'), hidePanel = $('hidePanel');
  function setPanelHidden(hidden, moveFocus) {
    document.body.classList.toggle('panel-hidden', hidden);
    showPanel.setAttribute('aria-expanded', String(!hidden));
    hidePanel.setAttribute('aria-expanded', String(!hidden));
    try {
      localStorage.setItem(PANEL_KEY, hidden ? '1' : '');
    } catch (e) {
      // Storage can be unavailable (private browsing, file pages); the panel still works.
    }
    // Keep keyboard users where the action is: on whichever button is now showing.
    if (moveFocus) (hidden ? showPanel : hidePanel).focus();
  }
  hidePanel.addEventListener('click', () => setPanelHidden(true, true));
  showPanel.addEventListener('click', () => setPanelHidden(false, true));
  document.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 'h' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) && event.target.type !== 'range' && event.target.type !== 'checkbox') return;
    setPanelHidden(!document.body.classList.contains('panel-hidden'), true);
  });
  let wasHidden = false;
  try {
    wasHidden = localStorage.getItem(PANEL_KEY) === '1';
  } catch (e) {
    wasHidden = false;
  }
  setPanelHidden(wasHidden, false);
  // Browsers keep audio locked until the first click or key press.
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => sound.unlock());

  // --- start ------------------------------------------------------------------------------
  machine.cube.applyMoves(C.randomScramble(25));
  home();
  setSpeed(1);
  setStatus('Scrambled and ready. Press Solve.');
  setTimeout(() => S.init(), 300); // build the solver tables while the page is idle

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Pull back on narrow screens so the whole robot stays in view.
    camera.fov = w / h < 1 ? 50 : 34;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    stepTweens(Math.min(dt, 0.1));
    robot.update();
    sound.update(j, dt);
    controls.update();
    renderer.render(scene, camera);
  });

  // For poking at from the console and for automated checks.
  window.RC.app = {
    get machine() { return machine; },
    get busy() { return busy; },
    robot, sound, scene, camera, renderer, controls, scramble, solve, stop, setSpeed,
    idle: () => (busy ? new Promise((resolve) => idleWaiters.push(resolve)) : Promise.resolve()),
  };
})();
