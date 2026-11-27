// The robot, drawn from the parts list in build.js: a gantry claw over a turntable.
//
//   Turntable   (motor T, under the cradle)   the cradle is pinned straight onto its disc.
//   Claw        (motor G, behind the bridge)  one pinion between two racks slides both jaws
//               together, so they pinch the cube's left and right centres.
//   Wrist       (motor W, in the left jaw)    rolls the pinched cube about the jaws' axis.
//   Lift        (motor L, on the right carriage) one long axle with a pinion on each column
//               rack raises the bridge so the cube clears the cradle while it rolls.
//   Sensor arm  (motor S, behind the right column) swings a colour sensor over the top face.
//
// With the claw closed and the cube resting, the jaws hold the top two layers still while
// the turntable twists the bottom one. That is the only face turn the robot needs.
//
// World frame: origin at the centre of the cradle floor, +Y up, +Z towards the viewer.
(function (root) {
  'use strict';
  const THREE = root.THREE;
  const L = root.RC.lego;
  const B = root.RC.build;
  // Seasonal colours, if a scene is loaded: it maps one part colour to another.
  const PALETTE = (root.RC.scenery && root.RC.scenery.PALETTE) || {};

  const { model, dims } = B.robot();
  const pins = B.validate(model).pins;

  const DIM = {
    CUBIE: (dims.cubeHalf * 2) / 3,   // 19.2 mm cubies: a standard 57 mm cube
    HALF: dims.cubeHalf,
    LIFT: dims.lift,                  // how far the bridge climbs for a roll
    OPEN: dims.open,                  // how far each jaw backs off
    GROUND: dims.ground,
    SENSOR_Y: dims.sensorY,           // underside of the sensor
    PARK: dims.park,                  // arm angle when parked; 0 is pointing at the cube's centre
  };

  // Where the sensor looks from, for an arm angle measured back from "pointing at the centre".
  function sensorPosition(angle) {
    const turn = DIM.PARK - angle;
    return new THREE.Vector3(
      dims.pivot[0] - dims.sensorArm * Math.cos(turn), DIM.SENSOR_Y, dims.pivot[1] + dims.sensorArm * Math.sin(turn));
  }
  // The arm angle that puts the sensor a given distance from the cube's axis.
  function angleForRadius(r) {
    let lo = 0, hi = DIM.PARK;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2, p = sensorPosition(mid);
      if (Math.hypot(p.x, p.z) < r) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }
  DIM.EDGE = angleForRadius(DIM.CUBIE);
  DIM.CORNER = angleForRadius(DIM.CUBIE * Math.SQRT2);
  // How far the table must be turned for an edge sticker to sit under the sensor.
  const edgeSpot = sensorPosition(DIM.EDGE);
  DIM.SCAN_PHASE = ((Math.atan2(edgeSpot.x, edgeSpot.z) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);

  const GLYPHS = {
    U: ['10001', '10001', '10001', '10001', '01110'],
    R: ['11110', '10001', '11110', '10010', '10001'],
    F: ['11111', '10000', '11110', '10000', '10000'],
    D: ['11110', '10001', '10001', '10001', '11110'],
    L: ['10000', '10000', '10000', '10000', '11111'],
    B: ['11110', '10001', '11110', '10001', '11110'],
    smile: ['00000', '01010', '00000', '10001', '01110'],
    tree: ['00100', '01110', '11111', '00100', '00100'],
    eye: ['00000', '01110', '11011', '01110', '00000'],
    think: ['01110', '10001', '00110', '00000', '00100'],
    check: ['00000', '00001', '00010', '10100', '01000'],
    blank: ['00000', '00000', '00000', '00000', '00000'],
  };

  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const centreOf = (cells) => scale(cells.reduce(add, [0, 0, 0]), 1 / cells.length);

  // One part from the list, as a Three.js object placed on its assembly's grid.
  function draw(part, refs) {
    part = Object.assign({}, part, { color: PALETTE[part.color] || part.color });
    const m = part.meta;
    const at = (obj, p) => {
      obj.position.set(p[0], p[1], p[2]);
      return obj;
    };
    switch (part.kind) {
      case 'beam':
        return at(L.beam(m.n, part.color, m.dir, m.hole), add(m.at, scale(m.dir, (m.n - 1) / 2)));
      case 'ell': {
        const g = new THREE.Group();
        g.add(at(L.beam(5, part.color, m.long, m.hole), add(m.corner, scale(m.long, 2))));
        g.add(at(L.beam(3, part.color, m.short, m.hole), add(m.corner, m.short)));
        return g;
      }
      case 'connector': {
        const g = new THREE.Group();
        g.add(at(L.beam(3, part.color, m.len, m.hole, [1]), add(m.at, m.len)));
        const axis = m.pin[0] ? 'x' : m.pin[1] ? 'y' : 'z';
        for (const i of [0, 2]) g.add(at(L.cyl(0.3, 2.84, part.color, axis, 12), add(m.at, scale(m.len, i))));
        return g;
      }
      case 'hubPin': {
        const g = new THREE.Group();
        g.add(at(L.beam(1, part.color, L.perpendicular(m.hole), m.hole), m.at));
        const axis = m.pin[0] ? 'x' : m.pin[1] ? 'y' : 'z';
        g.add(at(L.cyl(0.3, 1.3, part.color, axis, 12), add(m.at, scale(m.pin, 0.75))));
        return g;
      }
      case 'rack':
        return at(L.basis(L.rack(m.n, part.color), m.dir, m.teeth), add(m.at, scale(m.dir, (m.n - 1) / 2)));
      case 'motor':
        return at(L.basis(L.motorBody(), m.len, m.axis), add(add(m.face, scale(m.axis, -1)), scale(m.len, 1.5)));
      case 'rotor':
        return at(L.basis(L.motorDisc(), m.len, m.axis), add(m.face, scale(m.axis, 0.5)));
      case 'hub':
        return at((refs.hub = L.hub()), centreOf([m.min, m.max]));
      case 'sensor':
        return at((refs.sensor = L.sensor()), centreOf([m.min, m.max]));
      case 'axle':
        // An axle pokes just past a bush on its end (and stops just inside a wheel hub), so
        // the two end faces are never in the same plane.
        return at(L.axle(m.len - 0.06, m.axis), add(m.at, scale(m.dir, (m.len - 1) / 2)));
      case 'gear':
        return at(L.gear(m.teeth, 0.9, part.color, m.axis), m.at);
      case 'bush':
        return at(L.bush(m.axis), m.at);
      case 'wheel':
        return at(L.wheel(), m.at);
      case 'post':
        return at(L.cyl(0.3, 2.9, 'longPin', m.axis, 14), add(m.at, m.dir));
      default:
        throw new Error('Cannot draw a ' + part.kind);
    }
  }

  function build() {
    // One group per assembly, nested the way the assemblies carry each other. A turning
    // assembly's group sits on its pivot, so rotating the group turns it in place.
    const groups = {}, rest = {};
    const pivotOf = (asm) => asm.pivot || [0, 0, 0];
    const baseOf = (asm) => add(asm.origin, pivotOf(asm));
    for (const asm of Object.values(model.asms)) groups[asm.name] = new THREE.Group();
    const top = new THREE.Group();
    for (const asm of Object.values(model.asms)) {
      const parent = asm.parent ? model.asms[asm.parent] : null;
      const p = parent ? add(baseOf(asm), scale(baseOf(parent), -1)) : baseOf(asm);
      rest[asm.name] = p;
      groups[asm.name].position.set(p[0], p[1], p[2]);
      (parent ? groups[parent.name] : top).add(groups[asm.name]);
    }

    const refs = {};
    const place = (obj, asmName) => {
      const pivot = pivotOf(model.asms[asmName]);
      obj.position.x -= pivot[0];
      obj.position.y -= pivot[1];
      obj.position.z -= pivot[2];
      groups[asmName].add(obj);
    };
    for (const part of model.parts) place(draw(part, refs), part.asm);
    for (const p of pins) {
      const obj = L.pin(p.cells.length, p.axis);
      const c = centreOf(p.cells);
      obj.position.set(c[0], c[1], c[2]);
      place(obj, p.asm);
    }

    const joints = { table: 0, lift: 0, grip: 0, wrist: 0, sensor: DIM.PARK };

    function update() {
      groups.table.rotation.y = joints.table;
      groups.bridge.position.y = rest.bridge[1] + joints.lift;
      // The lift pinions roll up racks that stand behind them; the claw pinion turns between
      // two racks that move opposite ways.
      groups.liftShaft.rotation.x = -joints.lift / dims.liftPinion;
      const back = (1 - joints.grip) * DIM.OPEN;
      groups.jawL.position.x = rest.jawL[0] - back;
      groups.jawR.position.x = rest.jawR[0] + back;
      groups.gripShaft.rotation.z = back / dims.gripPinion;
      groups.padL.rotation.x = joints.wrist;
      groups.padR.rotation.x = joints.wrist;
      groups.arm.rotation.y = DIM.PARK - joints.sensor;
    }

    function setGlyph(name) {
      const rows = GLYPHS[name] || GLYPHS.blank;
      refs.hub.userData.leds.forEach((led, i) => {
        led.material.color.setHex(rows[(i / 5) | 0][i % 5] === '1' ? 0xffd23f : 0x3a4048);
      });
    }

    function setSensorLight(hex) {
      refs.sensor.userData.light.color.setHex(hex === null ? 0x2a2f36 : hex);
    }

    update();
    setGlyph('tree');
    return { group: top, joints, update, sensorPosition, setGlyph, setSensorLight };
  }

  root.RC.robot = { DIM, GLYPHS, build, parts: model.parts.length, pins: pins.length };
})(window);
