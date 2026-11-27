// The robot: a gantry claw over a turntable.
//
//   Turntable   (motor T, under the deck)  spins the cradle the cube sits in.
//   Claw        (motor G, behind the bridge) one pinion between two racks slides both
//               jaws together, so they pinch the cube's left and right centres.
//   Wrist       (motor W, on the left jaw)  rolls the pinched cube about the jaws' axis.
//   Lift        (motor L, on the bridge)    climbs the two column racks to raise the cube
//               clear of the cradle while it rolls.
//   Sensor arm  (motor S, at the back)      swings a colour sensor over the top face.
//
// With the claw closed and the cube resting, the jaws hold the top two layers still while
// the turntable twists the bottom one. That is the only face turn the robot needs.
//
// World frame: origin at the centre of the cradle floor, +Y up, +Z towards the viewer.
(function (root) {
  'use strict';
  const THREE = root.THREE;
  const L = root.RC.lego;

  const DIM = {
    CUBIE: 2.4,          // 19.2 mm cubies: a standard 57 mm cube
    HALF: 3.6,
    LIFT: 2.2,           // how far the bridge climbs for a roll
    OPEN: 2.0,           // how far each jaw backs off
    GROUND: -10.5,
    PIVOT_Z: -10,        // sensor arm pivot
    ARM: 10,             // sensor arm length
    SENSOR_Y: 7.9,       // underside of the sensor
    PARK: (75 * Math.PI) / 180,
  };
  // Sensor arm angles that put the sensor over an edge sticker and over a corner sticker.
  DIM.EDGE = 2 * Math.asin(DIM.CUBIE / (2 * DIM.ARM));
  DIM.CORNER = 2 * Math.asin((DIM.CUBIE * Math.SQRT2) / (2 * DIM.ARM));

  const GLYPHS = {
    U: ['10001', '10001', '10001', '10001', '01110'],
    R: ['11110', '10001', '11110', '10010', '10001'],
    F: ['11111', '10000', '11110', '10000', '10000'],
    D: ['11110', '10001', '10001', '10001', '11110'],
    L: ['10000', '10000', '10000', '10000', '11111'],
    B: ['11110', '10001', '11110', '10001', '11110'],
    smile: ['00000', '01010', '00000', '10001', '01110'],
    eye: ['00000', '01110', '11011', '01110', '00000'],
    think: ['01110', '10001', '00110', '00000', '00100'],
    check: ['00000', '00001', '00010', '10100', '01000'],
    blank: ['00000', '00000', '00000', '00000', '00000'],
  };

  function build() {
    const g = new THREE.Group();
    const add = (parent, obj, x, y, z) => {
      obj.position.set(x, y, z);
      parent.add(obj);
      return obj;
    };

    // --- chassis: two rectangular frames joined by corner posts -------------------------
    for (const [y, c] of [[-10, 'black'], [-2.5, 'darkGrey']]) {
      add(g, L.beam(29, c, 'x', 'z'), 0, y, 8);
      add(g, L.beam(29, c, 'x', 'z'), 0, y, -12);
      for (const x of [-14, -3, 3, 14]) add(g, L.beam(19, c, 'z', 'x'), x, y, -2);
    }
    for (const x of [-13, 13]) for (const z of [9, -13]) add(g, L.beam(9, 'lightGrey', 'y', 'z'), x, -6, z);

    // --- portal: two columns with a rack each, tied across the top -----------------------
    for (const x of [-13, 13]) {
      for (const z of [-2, 2]) add(g, L.beam(31, 'yellow', 'y', 'x'), x, 5, z);
      add(g, L.beam(5, 'yellow', 'z', 'y'), x, 21, 0);
      add(g, L.basis(L.rack(7.5, 'darkGrey'), 'y', 'z'), x, 16.25, -1.0);
    }
    add(g, L.beam(25, 'yellow', 'x', 'z'), 0, 21, 0);

    // --- turntable ------------------------------------------------------------------------
    add(g, L.plate(8, 6, 'darkGrey', { studs: false }), 0, -9.5, 0);
    const motorT = add(g, L.basis(L.motor({ len: 6.5, w: 4.6, h: 4.6 }), 'y', 'z'), 0, -2.6, 0);
    add(g, L.cyl(3.7, 0.7, 'black', 'y', 48), 0, -1.65, 0);

    const table = new THREE.Group();
    g.add(table);
    add(table, L.gear(56, 0.7, 'darkGrey', 'y'), 0, -0.95, 0);
    add(table, L.plate(10, 10, 'lightGrey'), 0, -0.61, 0);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        add(table, L.block(1, 1.21, 2, 'red'), sx * 4.25, -0.21, sz * 3.75);
        add(table, L.block(1, 1.21, 1, 'red'), sx * 3.25, -0.21, sz * 4.25);
      }

    // --- bridge: everything that rides up and down the columns ----------------------------
    const bridge = new THREE.Group();
    g.add(bridge);
    for (const z of [-1, 1]) add(bridge, L.beam(25, 'blue', 'x', 'z'), 0, 13.5, z);
    for (const x of [-11.5, 11.5]) add(bridge, L.beam(3, 'lightGrey', 'y', 'x'), x, 14.5, 0);

    // Lift: motor L turns one long axle with a pinion on each column rack.
    const liftAxle = new THREE.Group();
    add(bridge, liftAxle, 0, 15.5, 0);
    liftAxle.add(L.axle(27.6, 'x'));
    for (const x of [-13, 13]) add(liftAxle, L.gear(12, 0.5, 'darkGrey', 'x'), x, 0, 0);
    const motorL = add(bridge, L.motor({ len: 4, w: 3, h: 3 }), 2, 15.5, 0);

    // Claw drive: motor G turns a pinion that sits between the two jaw racks.
    const motorG = add(bridge, L.basis(L.motor({ len: 3.8, w: 3, h: 3 }), 'z', 'y'), 0, 12.3, -2.2);
    for (const x of [-2, 2]) add(bridge, L.beam(3, 'lightGrey', 'y', 'x'), x, 12.5, -2);
    const gripPinion = new THREE.Group();
    add(bridge, gripPinion, 0, 12.3, 0);
    gripPinion.add(L.gear(8, 0.5, 'black', 'z'));
    add(gripPinion, L.axle(2.6, 'z'), 0, 0, -0.9);

    // Jaws: a hanging arm, a rack up at the bridge and a rubber pad down at the cube.
    const jaws = [], pads = [];
    let motorW = null;
    for (const side of [-1, 1]) {
      const jaw = new THREE.Group();
      bridge.add(jaw);
      add(jaw, L.beam(11, 'white', 'y', 'x'), side * 5.5, 8.6, 0);
      add(jaw, L.plate(3, 3, 'yellow'), side * 5.5, 14.1, 0);
      if (side < 0) add(jaw, L.basis(L.rack(8, 'darkGrey'), 'x', [0, -1, 0]), -1, 13.05, 0);
      else add(jaw, L.rack(8, 'darkGrey'), 1, 11.55, 0);
      const pad = new THREE.Group();
      add(jaw, pad, side * 4.05, DIM.HALF, 0);
      pad.add(L.wheel());
      add(pad, L.axle(2.6, 'x'), side * 1.15, 0, 0);
      if (side < 0) motorW = add(jaw, L.motor({ len: 3.4, w: 3, h: 3 }), -6.5, DIM.HALF, 0);
      else add(jaw, L.cyl(0.45, 0.5, 'lightGrey', 'x', 20), 6.3, DIM.HALF, 0);
      jaws.push(jaw);
      pads.push(pad);
    }

    // --- colour sensor on a swing arm -----------------------------------------------------
    add(g, L.plate(8, 4, 'darkGrey'), 0, -2, DIM.PIVOT_Z);
    const motorS = add(g, L.basis(L.motor({ len: 4.2, w: 3, h: 3 }), 'y', 'z'), 0, 2.6, DIM.PIVOT_Z);
    const sensorArm = new THREE.Group();
    add(g, sensorArm, 0, 0, DIM.PIVOT_Z);
    add(sensorArm, L.cyl(0.9, 6.0, 'lightGrey', 'y', 24), 0, 6.05, 0);
    add(sensorArm, L.beam(11, 'lightGrey', 'z', 'y'), 0, 9.6, 5);
    const sensor = add(sensorArm, L.sensor(), 0, DIM.SENSOR_Y + 0.6, DIM.ARM);

    // --- hub, hung on the front of the chassis --------------------------------------------
    const hub = add(g, L.hub(), 0, -6.4, 10.3);

    const joints = { table: 0, lift: 0, grip: 0, wrist: 0, sensor: DIM.PARK };

    function update() {
      table.rotation.y = joints.table;
      motorT.userData.rotor.rotation.x = joints.table;
      bridge.position.y = joints.lift;
      liftAxle.rotation.x = -joints.lift / 0.75;
      motorL.userData.rotor.rotation.x = liftAxle.rotation.x;
      const back = (1 - joints.grip) * DIM.OPEN;
      jaws[0].position.x = -back;
      jaws[1].position.x = back;
      gripPinion.rotation.z = back / 0.5;
      motorG.userData.rotor.rotation.x = gripPinion.rotation.z;
      pads[0].rotation.x = joints.wrist;
      pads[1].rotation.x = joints.wrist;
      motorW.userData.rotor.rotation.x = joints.wrist;
      sensorArm.rotation.y = joints.sensor;
      motorS.userData.rotor.rotation.x = joints.sensor;
    }

    // Where the sensor is looking from, for a given arm angle.
    function sensorPosition(angle) {
      return new THREE.Vector3(DIM.ARM * Math.sin(angle), DIM.SENSOR_Y, DIM.PIVOT_Z + DIM.ARM * Math.cos(angle));
    }

    function setGlyph(name) {
      const rows = GLYPHS[name] || GLYPHS.blank;
      hub.userData.leds.forEach((led, i) => {
        led.material.color.setHex(rows[(i / 5) | 0][i % 5] === '1' ? 0xffd23f : 0x3a4048);
      });
    }

    function setSensorLight(hex) {
      sensor.userData.light.color.setHex(hex === null ? 0x2a2f36 : hex);
    }

    update();
    setGlyph('smile');
    return { group: g, joints, update, sensorPosition, setGlyph, setSensorLight };
  }

  root.RC.robot = { DIM, GLYPHS, build };
})(window);
