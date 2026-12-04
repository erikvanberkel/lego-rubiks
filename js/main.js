// The page: 3D scene, the cube's view, the animation of each robot action, and the controls.
(function () {
  'use strict';
  const THREE = window.THREE;
  const { cube: C, solver: S, sim: Sim, planner: P, lego: L, robot: R, sound: Snd, festive: Fest, trainsound: TrainSnd, scenery: Sc } = window.RC;
  const D = R.DIM;
  const STICKER = { U: 0xf4f4f2, R: 0xc8102e, F: 0x009b48, D: 0xffd500, L: 0xff6a13, B: 0x0051ba };
  const BACKDROP = 0x16223f; // a winter night
  const SNOW = 0xe9eff5;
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
  scene.fog = new THREE.Fog(BACKDROP, 120, 300);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new THREE.RoomEnvironment(), 0.04).texture;

  // The near plane is as far out as the closest zoom allows: depth precision, and with it
  // the ability to tell nearly touching surfaces apart, improves in proportion.
  const camera = new THREE.PerspectiveCamera(34, 1, 3, 500);
  camera.position.set(56, 27, 90);
  const controls = new THREE.OrbitControls(camera, canvas);
  controls.target.set(0.5, 4.5, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 16;
  controls.maxDistance = 190;
  controls.maxPolarAngle = Math.PI * 0.53;
  controls.update();

  // There is no overall light: the scene is lit by the fairy lights, lanterns, lamps and
  // train lights that festive.js puts in it. (The surroundings set above add only a trace:
  // see SHEEN in lego.js.)

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(240, 72).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: SNOW, roughness: 0.95, metalness: 0, envMapIntensity: L.SHEEN })
  );
  ground.position.y = D.GROUND - 0.42; // snow, just under the baseplate
  ground.receiveShadow = true;
  scene.add(ground);

  const robot = R.build();
  scene.add(robot.group);
  const festive = Fest.build(D.GROUND);
  scene.add(festive.group);
  const trainSound = TrainSnd.createTrainSound();
  const enginePlace = new THREE.Vector3(), engineOnScreen = new THREE.Vector3();
  // Tell the train's sound where the train is; a whistle also lets off a burst of steam.
  function soundTheTrain(dt) {
    festive.train.position(enginePlace);
    engineOnScreen.copy(enginePlace).project(camera);
    const heard = trainSound.update({
      output: sound.output(), travelled: festive.train.travelled, dt,
      wheelRadius: Sc.TRAIN.driverRadius, loopRadius: Sc.TRACK.radius,
      distance: camera.position.distanceTo(enginePlace), pan: TrainSnd.pan(engineOnScreen.x),
    });
    if (heard.tooted) {
      festive.train.whistle();
      whistleGlance();
    }
  }
  const sound = Snd.createEngine(window.AudioContext || window.webkitAudioContext);

  // --- the cube's view --------------------------------------------------------------------
  let machine = new Sim.Machine();
  const cubeGroup = new THREE.Group();
  const pivot = new THREE.Group(); // holds a layer while it turns
  cubeGroup.add(pivot);
  scene.add(cubeGroup);

  const pictures = {}; // per face: the lovebird picture and how to redraw it
  const middles = {};  // per face: the middle sticker
  const cubieMeshes = (function buildCubies() {
    const s = D.CUBIE;
    const body = L.rboxGeometry(s - 0.04, s - 0.04, s - 0.04, 0.22, 0.14);
    // Each face carries one picture (a pair of lovebirds) spread over its nine stickers:
    // a sticker shows the tile of the picture that belongs to its home position.
    const outline = L.roundedRect(s - 0.36, s - 0.36, 0.26);
    const material = {};
    for (const f of C.FACES) {
      pictures[f] = window.RC.lovebirds.picture(f, '#' + STICKER[f].toString(16).padStart(6, '0'), renderer);
      material[f] = new THREE.MeshStandardMaterial({ map: pictures[f].texture, roughness: 0.3, metalness: 0, envMapIntensity: L.SHEEN });
    }
    function sticker(row, col) {
      const g = new THREE.ShapeGeometry(outline, 6);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (col + 0.5 + p.getX(i) / s) / 3, (2 - row + 0.5 + p.getY(i) / s) / 3);
      return g;
    }
    return machine.cube.cubies.map((cubie) => {
      const g = new THREE.Group();
      g.add(L.mesh(body, 0x15161a, 0.5));
      for (const f of C.FACES) {
        const { u, v, n } = C.faceFrame(f);
        if (C.dot(cubie.home, n) !== 1) continue;
        const tile = C.tileOf(cubie.home, n);
        const m = new THREE.Mesh(sticker(tile.row, tile.col), material[f]);
        m.receiveShadow = true;
        const dir = new THREE.Vector3(...n);
        m.position.copy(dir).multiplyScalar(s / 2 - 0.012);
        // Turn the sticker so the picture's right and up match the face's.
        m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...u), new THREE.Vector3(...v), dir));
        if (tile.row === 1 && tile.col === 1) middles[f] = { mesh: m, square: m.quaternion.clone() };
        g.add(m);
      }
      cubeGroup.add(g);
      return g;
    });
  })();

  // The lovebirds on every face: 0 is sitting apart, 1 is beak to beak in the middle.
  // Redrawing a picture is the expensive part, so while the birds are moving only the faces
  // turned towards the camera are redrawn; the rest catch up on the last frame.
  let together = 0;
  const drawn = {};
  function setTogether(t) {
    together = t;
    const toCamera = new THREE.Vector3().subVectors(camera.position, cubeGroup.position);
    const out = new THREE.Vector3();
    for (const f of C.FACES) {
      if (drawn[f] === t) continue;
      const settled = t === 0 || t === 1;
      if (!settled && out.set(...C.NORMAL[f]).applyQuaternion(cubeGroup.quaternion).dot(toCamera) <= 0) continue;
      pictures[f].draw(t);
      drawn[f] = t;
    }
  }
  // The solver leaves each centre piece turned whichever way it happens to end up. Before
  // the birds meet on the middle sticker, turn that sticker on its piece to line up with
  // the rest of the face. Nothing is seen to move: until the birds arrive, the middle
  // sticker only holds a motif that looks the same at any quarter turn.
  function squareMiddles() {
    const turn = new THREE.Quaternion(), out = new THREE.Vector3(0, 0, 1);
    for (const f of C.FACES) {
      const quarters = machine.cube.centreTurns(f);
      middles[f].mesh.quaternion.copy(middles[f].square).multiply(turn.setFromAxisAngle(out, (-quarters * Math.PI) / 2));
    }
  }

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

  // --- moving the camera ----------------------------------------------------------------------
  // A view is where the camera is and what it looks at. The close-up looks at the cube from
  // the front, a little to the right and above, where no part of the robot is in the way.
  const CLOSE_UP = (() => {
    const target = new THREE.Vector3(0, D.HALF + 0.2, 0);
    const turn = (20 * Math.PI) / 180, lift = (22 * Math.PI) / 180, distance = 23;
    const offset = new THREE.Vector3(Math.sin(turn) * Math.cos(lift), Math.sin(lift), Math.cos(turn) * Math.cos(lift));
    return { position: target.clone().addScaledVector(offset, distance), target };
  })();
  // The camera keeps an eye on the train. The point it looks at is the point it would look
  // at anyway (what dragging and the fly-ins set) plus a small lean towards the train (see
  // camera.js). `lean.now` is the lean currently added to controls.target, `lean.aim` is
  // where it is heading, and `lean.whistle` runs 0 to 1 through a whistle's extra glance.
  const Follow = window.RC.camera;
  const lean = { now: new THREE.Vector3(), aim: new THREE.Vector3(), whistle: 1 };
  const CUBE_RADIUS = D.HALF * Math.sqrt(3);
  const cubeCentre = new THREE.Vector3(0, D.HALF, 0);
  const plain = new THREE.Vector3();
  const lookingAt = (out) => out.copy(controls.target).sub(lean.now); // the view without the lean

  const currentView = () => ({ position: camera.position.clone(), target: lookingAt(new THREE.Vector3()) });
  function setView(view) {
    camera.position.copy(view.position);
    controls.target.copy(view.target).add(lean.now);
  }
  // Dragging or zooming during a camera move means the viewer wants the camera back.
  let viewerHasCamera = false, dragging = false;
  controls.addEventListener('start', () => {
    viewerHasCamera = true;
    dragging = true;
  });
  controls.addEventListener('end', () => (dragging = false));
  // While solving, the camera moves in on the robot (most people never find out that they
  // can zoom); after the finale it stays close in on the cube. This is where to pull back to.
  let overview = null;

  // The robot at work: the whole of it, as big as it will go in the part of the picture the
  // control panel leaves free, seen from the front, a little to the right and above.
  const ROBOT = { centre: [1.5, 6, 1.5], radius: 20, turn: 22, lift: 20 };
  function workingView() {
    const turn = (ROBOT.turn * Math.PI) / 180, lift = (ROBOT.lift * Math.PI) / 180;
    const from = [Math.sin(turn) * Math.cos(lift), Math.sin(lift), Math.cos(turn) * Math.cos(lift)];
    const free = { left: -1, right: 1, bottom: -1, top: 1 };
    const panel = ui.panel.getBoundingClientRect(), w = window.innerWidth, h = window.innerHeight;
    if (panel.width > 0 && panel.height > 0) {
      // Down the left side, or along the bottom on a narrow screen.
      if (panel.top > h * 0.3) free.bottom = 1 - (2 * panel.top) / h;
      else free.left = (2 * panel.right) / w - 1;
    }
    const v = Follow.frame({ centre: ROBOT.centre, radius: ROBOT.radius, from, fov: (camera.fov * Math.PI) / 180, aspect: camera.aspect, free });
    return { position: new THREE.Vector3().fromArray(v.position), target: new THREE.Vector3().fromArray(v.target) };
  }

  // Is the train in the picture? 1 if it is, 0 if it is out of it, in between across the
  // edge. Judged by the view as it would be without the lean: otherwise leaning towards the
  // train would itself decide whether the train counts as visible.
  const probe = camera.clone(), seen = new THREE.Vector3();
  function trainInView() {
    probe.position.copy(camera.position);
    probe.fov = camera.fov;
    probe.aspect = camera.aspect;
    probe.updateProjectionMatrix();
    probe.lookAt(plain);
    probe.updateMatrixWorld();
    const inFront = seen.copy(enginePlace).applyMatrix4(probe.matrixWorldInverse).z < 0;
    seen.copy(enginePlace).project(probe);
    return Follow.inView(seen.x, seen.y, inFront);
  }

  // Once a frame: aim the lean at the train, as far as the cube's place in the picture
  // allows, and ease towards it. While the viewer is dragging the aim is held still, so the
  // view does not pull against their hand.
  function stepLean(dt) {
    lookingAt(plain);
    if (!dragging) {
      lean.whistle = Math.min(1, lean.whistle + dt / Follow.GLANCE.seconds);
      const halfUp = (camera.fov * Math.PI) / 360;
      const halfAcross = Math.atan(Math.tan(halfUp) * camera.aspect);
      const fraction = Follow.followFraction({
        distance: camera.position.distanceTo(plain),
        halfFov: Math.min(halfUp, halfAcross),
        // the cube, plus however far the view has been moved off it
        radius: CUBE_RADIUS + plain.distanceTo(cubeCentre),
        want: Follow.FOLLOW.fraction * (1 + Follow.FOLLOW.whistle * Follow.glanceAmount(lean.whistle)) * trainInView(),
      });
      lean.aim.fromArray(Follow.glanceOffset(camera.position.toArray(), plain.toArray(), enginePlace.toArray(), fraction));
    }
    lean.now.fromArray(Follow.approach(lean.now.toArray(), lean.aim.toArray(), dt, Follow.FOLLOW.ease));
    controls.target.copy(plain).add(lean.now);
  }
  // A whistle draws the eye a little further for a moment.
  function whistleGlance() {
    lean.whistle = 0;
  }
  function fly(from, to, seconds) {
    return tween(seconds, (e) => {
      if (viewerHasCamera) return;
      camera.position.lerpVectors(from.position, to.position, e);
      controls.target.lerpVectors(from.target, to.target, e).add(lean.now);
    });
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
    scan: $('scan'), sound: $('sound'), occlusion: $('occlusion'), status: $('status'), moves: $('moves'), net: $('net'), stats: $('stats'),
    panel: $('panel'),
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
        robot.setGlyph('tree');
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
      // First the lovebirds go back to their own ends of the branch. If the view is still
      // close in on them from the last finale, it pulls back to where it was meanwhile,
      // unless the viewer has moved the camera since.
      const was = together;
      const leaving = [];
      if (was > 0) leaving.push(tween(0.5, (e) => setTogether(was * (1 - e)), linear));
      if (overview && !viewerHasCamera) leaving.push(fly(currentView(), overview, 1.0));
      overview = null;
      await Promise.all(leaving);
      await tween(0.35, (e) => (cubeGroup.position.y = D.HALF + FLOAT * e));
      for (const move of C.randomScramble(25)) {
        await twistFree(move, 0.09);
        renderNet();
      }
      await tween(0.35, (e) => (cubeGroup.position.y = D.HALF + FLOAT * (1 - e)));
      setStatus('Scrambled. Press Solve.');
      robot.setGlyph('tree');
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
      // Move in on the robot first, unless the viewer is already as close or closer. The
      // next scramble pulls back out again (see scramble).
      viewerHasCamera = false;
      const working = workingView();
      if (camera.position.distanceTo(working.target) > working.position.distanceTo(working.target) * 1.1) {
        const from = currentView();
        if (!overview) overview = from;
        await fly(from, working, 1.2);
      }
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
      // Finish with the cube upright, so the pictures on its faces end the right way up.
      const best = P.pickBest(found.solutions, machine.O, machine.grip, { upright: true });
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
      festive.cheer();
      trainSound.toot(); // the train joins in
      festive.train.whistle();
      robot.setGlyph('check');
      // The finale: move in close on the cube, let the lovebirds on every face come
      // together, and turn the cube once so each face goes past. The view then stays on
      // the birds; the next scramble pulls it back to where it was before the solve (see
      // scramble). If the viewer takes the camera at any point, it is theirs to keep. Close
      // in, there is no room to lean towards the train without losing part of the cube, so
      // the lean fades out by itself.
      squareMiddles();
      const before = currentView();
      viewerHasCamera = false;
      try {
        await fly(before, CLOSE_UP, 1.3);
        if (!overview) overview = before;
        await tween(2.6, setTogether, linear);
        const from = j.table;
        await tween(2.6, (e) => {
          j.table = from + e * Math.PI * 2;
          poseCube(turnOf(Y, e * Math.PI * 2));
        });
      } catch (err) {
        // Stopped part-way: put the view back at once.
        if (!viewerHasCamera) setView(before);
        throw err;
      }
      robot.setGlyph('tree');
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
  ui.occlusion.addEventListener('change', () => (occlusion.on = ui.occlusion.checked));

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

  // --- ambient occlusion ---------------------------------------------------------------------
  // Creases and contact points get darker: under studs, between beams, where things stand
  // on the snow. It is done on the finished picture: the scene is drawn once normally and
  // once as surface directions, and wherever nearby surfaces crowd a point, that point is
  // shaded. Distances are in studs: `kernelRadius` is how far round a point to look.
  // (`minDistance` and `maxDistance` are in the pass's own units, a fraction of the
  // camera's depth range: here about a tenth of a stud to four studs.)
  const occlusion = (() => {
    // Half-float targets: the night scene is mostly dark tones, which 8 bits would band.
    const composer = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
    const pass = new THREE.SSAOPass(scene, camera, 1, 1);
    pass.kernelRadius = 2.2;
    pass.minDistance = 0.0002;
    pass.maxDistance = 0.008;
    pass.beautyRenderTarget.texture.type = THREE.HalfFloatType;
    // As it comes the shading is faint. Raising it to a power deepens it where surfaces
    // crowd most, where things stand on the baseplate and on each other, and leaves open
    // surfaces as they were.
    const DEPTH_OF_SHADE = 1.8;
    // Two things are not surfaces and must not be shaded or cast shade. The sky: as it
    // comes, the pass darkens empty sky by about half, stars and all. And anything
    // see-through, which here is the train's smoke and the halos round the fairy lights:
    // the pass draws them as solid, even the puffs of smoke that have faded out.
    pass.ssaoMaterial.fragmentShader = pass.ssaoMaterial.fragmentShader.replace(
      'vec3( 1.0 - occlusion )',
      'vec3( depth >= 1.0 ? 1.0 : pow( 1.0 - occlusion, ' + DEPTH_OF_SHADE.toFixed(2) + ' ) )'
    );
    const hideDots = pass.overrideVisibility;
    pass.overrideVisibility = function () {
      hideDots.call(this);
      scene.traverse((o) => { if (o.isSprite || (o.isMesh && o.material.transparent)) o.visible = false; });
    };
    composer.addPass(pass);
    // Drawing through a composer skips the renderer's own colour conversion and edge
    // smoothing, so both are done here as the last two steps.
    composer.addPass(new THREE.ShaderPass(THREE.GammaCorrectionShader));
    // (The smoothing asks for the sharpest copy of the picture with a number some graphics
    // drivers warn about and clamp to -16; asking for -16 outright is the same thing.)
    const smoothing = new THREE.ShaderPass(Object.assign({}, THREE.FXAAShader, {
      fragmentShader: THREE.FXAAShader.fragmentShader.split('-100.0').join('-16.0'),
    }));
    composer.addPass(smoothing);
    function setSize(w, h) {
      const ratio = renderer.getPixelRatio();
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
      smoothing.material.uniforms.resolution.value.set(1 / (w * ratio), 1 / (h * ratio));
    }
    return { composer, pass, setSize, on: true };
  })();

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    occlusion.setSize(w, h);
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
    festive.update(Math.min(dt, 0.1), clock.elapsedTime);
    soundTheTrain(dt);
    stepLean(Math.min(dt, 0.1));
    controls.update();
    if (occlusion.on) occlusion.composer.render();
    else renderer.render(scene, camera);
  });

  // For poking at from the console and for automated checks.
  window.RC.app = {
    get machine() { return machine; },
    get busy() { return busy; },
    get together() { return together; },
    get lean() { return lean.now.toArray(); },
    whistleGlance,
    robot, sound, trainSound, scene, camera, renderer, controls, occlusion, scramble, solve, stop, setSpeed,
    idle: () => (busy ? new Promise((resolve) => idleWaiters.push(resolve)) : Promise.resolve()),
  };
})();
