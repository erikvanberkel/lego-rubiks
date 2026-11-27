// A small library of LEGO-style parts built from Three.js primitives.
// One unit is one stud (8 mm). Parts are centred on their own origin unless noted.
(function (root) {
  'use strict';
  const THREE = root.THREE;
  // Treat hex colours as sRGB (the r147 default would wash them out).
  THREE.ColorManagement.legacyMode = false;

  const COLORS = {
    black: 0x1c1e22, darkGrey: 0x5a6168, lightGrey: 0xa7adb1, white: 0xf1f2f0,
    yellow: 0xf5c400, red: 0xc5281c, blue: 0x0c6bb0, azure: 0x38b4d6, rubber: 0x121214,
  };
  const AXIS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

  const materials = {};
  function mat(color, roughness) {
    const hex = typeof color === 'string' ? COLORS[color] : color;
    const r = roughness === undefined ? 0.36 : roughness;
    const k = hex + '|' + r;
    if (!materials[k])
      materials[k] = new THREE.MeshStandardMaterial({ color: hex, roughness: r, metalness: 0, envMapIntensity: 0.12 });
    return materials[k];
  }

  function mesh(geometry, color, roughness) {
    const m = new THREE.Mesh(geometry, mat(color, roughness));
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // Point an object's local X along ex and local Y along ey (axis names or vectors).
  function basis(obj, ex, ey) {
    const a = new THREE.Vector3(...(AXIS[ex] || ex));
    const b = new THREE.Vector3(...(AXIS[ey] || ey));
    const c = new THREE.Vector3().crossVectors(a, b);
    obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, c));
    return obj;
  }

  const cache = {};
  const cached = (k, make) => cache[k] || (cache[k] = make());

  function roundedRect(w, h, r) {
    const s = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }

  function extrude(shape, depth, bevel, curveSegments) {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
      bevelOffset: -bevel, bevelSegments: 2, curveSegments: curveSegments || 8,
    });
    g.translate(0, 0, -(depth - 2 * bevel) / 2);
    return g;
  }

  // Box with rounded vertical edges (corner radius r) and softened rims. w along X, h along Y.
  function rboxGeometry(w, h, d, r, bevel) {
    return extrude(roundedRect(w, h, r), d, bevel === undefined ? 0.06 : bevel, 6);
  }
  const rbox = (w, h, d, r, color, bevel) => mesh(rboxGeometry(w, h, d, r, bevel), color);
  const box = (w, h, d, color) => mesh(rboxGeometry(w, h, d, 0.04, 0.03), color);

  function cyl(r, h, color, axis, segments) {
    const g = new THREE.CylinderGeometry(r, r, h, segments || 28);
    if (axis === 'x') g.rotateZ(-Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    return mesh(g, color);
  }

  // Technic beam (liftarm) 1 x n with a pin hole at every stud.
  function beam(n, color, lengthAxis, holeAxis) {
    const geometry = cached('beam' + n, () => {
      const half = (n - 1) / 2, r = 0.49;
      const s = new THREE.Shape();
      s.moveTo(-half, -r);
      s.lineTo(half, -r);
      s.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2, false);
      s.lineTo(-half, r);
      s.absarc(-half, 0, r, Math.PI / 2, Math.PI * 1.5, false);
      for (let i = 0; i < n; i++) {
        const hole = new THREE.Path();
        hole.absarc(-half + i, 0, 0.3, 0, Math.PI * 2, true);
        s.holes.push(hole);
      }
      return extrude(s, 0.94, 0.035, 9);
    });
    const m = mesh(geometry, color);
    const ex = new THREE.Vector3(...AXIS[lengthAxis || 'x']);
    const ez = new THREE.Vector3(...AXIS[holeAxis || 'z']);
    return basis(m, ex.toArray(), new THREE.Vector3().crossVectors(ez, ex).toArray());
  }

  const axle = (len, axis, color) => cyl(0.22, len, color || 'black', axis || 'x', 10);

  // A grid of studs sitting on the plane y = 0 of the returned object.
  function studs(w, d, color) {
    const g = cached('stud', () => new THREE.CylinderGeometry(0.3, 0.3, 0.21, 18).translate(0, 0.105, 0));
    const im = new THREE.InstancedMesh(g, mat(color), w * d);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < w; i++)
      for (let j = 0; j < d; j++)
        im.setMatrixAt(i * d + j, m4.makeTranslation(-w / 2 + 0.5 + i, 0, -d / 2 + 0.5 + j));
    im.castShadow = true;
    im.receiveShadow = true;
    return im;
  }

  // Studded brick or plate, w x d studs and h tall. Origin at the centre of its underside.
  function block(w, h, d, color, opts) {
    const g = new THREE.Group();
    const body = mesh(rboxGeometry(w - 0.02, d - 0.02, h, 0.05, 0.03), color);
    body.rotation.x = Math.PI / 2;
    body.position.y = h / 2;
    g.add(body);
    if (!opts || opts.studs !== false) {
      const s = studs(w, d, color);
      s.position.y = h;
      g.add(s);
    }
    return g;
  }
  const plate = (w, d, color, opts) => block(w, 0.4, d, color, opts);

  function gearShape(n) {
    const rp = n / 16, ro = rp + 0.1, rr = rp - 0.14;
    const s = new THREE.Shape();
    const step = (Math.PI * 2) / n;
    const profile = [[0.2, rr], [0.36, ro], [0.64, ro], [0.8, rr]];
    for (let i = 0; i < n; i++)
      for (const [f, r] of profile) {
        const a = (i + f) * step;
        if (i === 0 && f === 0.2) s.moveTo(r * Math.cos(a), r * Math.sin(a));
        else s.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
    s.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, Math.min(0.22, rr * 0.5), 0, Math.PI * 2, true);
    s.holes.push(hole);
    return s;
  }

  // Spur gear with n teeth (pitch radius n / 16 studs, as on real Technic gears).
  function gear(n, thickness, color, axis) {
    const g = cached('gear' + n + '|' + thickness + '|' + axis, () => {
      const geo = extrude(gearShape(n), thickness, 0, 6);
      if (axis === 'x') geo.rotateY(Math.PI / 2);
      if (axis === 'y') geo.rotateX(-Math.PI / 2);
      return geo;
    });
    return mesh(g, color);
  }

  // Gear rack along X, teeth pointing +Y with their tips at y = 0.25; the back is at y = -0.5.
  const RACK_PITCH = Math.PI / 8;
  function rack(len, color) {
    const g = cached('rack' + len, () => {
      const s = new THREE.Shape();
      const n = Math.floor(len / RACK_PITCH);
      const x0 = -(n * RACK_PITCH) / 2;
      s.moveTo(-len / 2, -0.5);
      s.lineTo(len / 2, -0.5);
      s.lineTo(len / 2, 0);
      for (let i = n - 1; i >= 0; i--) {
        const x = x0 + i * RACK_PITCH;
        s.lineTo(x + 0.9 * RACK_PITCH, 0);
        s.lineTo(x + 0.68 * RACK_PITCH, 0.25);
        s.lineTo(x + 0.32 * RACK_PITCH, 0.25);
        s.lineTo(x + 0.1 * RACK_PITCH, 0);
      }
      s.lineTo(-len / 2, 0);
      s.closePath();
      return extrude(s, 0.5, 0, 4);
    });
    return mesh(g, color);
  }

  // Angular motor in the style of the SPIKE / Robot Inventor motors. The output points
  // along +X; the body lies behind the origin. userData.rotor is the turning part.
  function motor(o) {
    const g = new THREE.Group();
    const body = rbox(o.w, o.h, o.len, 0.55, 'white', 0.12);
    body.rotation.y = Math.PI / 2;
    body.position.x = -o.len / 2;
    g.add(body);
    const band = rbox(o.w + 0.06, o.h + 0.06, 0.7, 0.58, 'lightGrey', 0.05);
    band.rotation.y = Math.PI / 2;
    band.position.x = -o.len + 0.9;
    g.add(band);
    const r = Math.min(o.w, o.h) / 2;
    const collar = cyl(r * 0.88, 0.25, 'azure', 'x', 36);
    collar.position.x = 0.125;
    g.add(collar);
    const rotor = new THREE.Group();
    rotor.position.x = 0.25;
    const disc = cyl(r * 0.7, 0.2, 'azure', 'x', 36);
    disc.position.x = 0.1;
    rotor.add(disc);
    // Pin holes on the rotor, with one filled in so the rotation can be seen.
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const hole = cyl(0.26, 0.04, i === 0 ? 'white' : 'black', 'x', 14);
      hole.position.set(0.2, Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42);
      rotor.add(hole);
    }
    g.add(rotor);
    g.userData.rotor = rotor;
    return g;
  }

  // Programmable hub with a 5 x 5 light matrix. Faces +Z; userData.leds lists the LEDs
  // row by row from the top left.
  function hub() {
    const g = new THREE.Group();
    g.add(rbox(11, 7, 3.6, 0.9, 'yellow', 0.15));
    const face = rbox(10.2, 6.2, 0.3, 0.7, 'white', 0.08);
    face.position.z = 1.7;
    g.add(face);
    const screen = rbox(4.7, 4.7, 0.1, 0.35, 0x20242a, 0.02);
    screen.position.set(-1.6, 0, 1.87);
    g.add(screen);
    const leds = [];
    const ledGeometry = new THREE.PlaneGeometry(0.62, 0.62);
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < 5; c++) {
        const led = new THREE.Mesh(ledGeometry, new THREE.MeshBasicMaterial({ color: 0x3a4048 }));
        led.position.set(-1.6 + (c - 2) * 0.84, (2 - r) * 0.84, 1.93);
        g.add(led);
        leds.push(led);
      }
    const ring = cyl(1.0, 0.12, 'lightGrey', 'z', 36);
    ring.position.set(3.2, 0, 1.88);
    g.add(ring);
    const button = cyl(0.78, 0.2, 'white', 'z', 36);
    button.position.set(3.2, 0, 1.9);
    g.add(button);
    for (const y of [-1.9, 1.9]) {
      const b = rbox(1.5, 0.6, 0.16, 0.28, 'lightGrey', 0.04);
      b.position.set(3.2, y, 1.86);
      g.add(b);
    }
    g.userData.leds = leds;
    return g;
  }

  // Colour sensor looking down (-Y). userData.light is the material of its glowing window.
  function sensor() {
    const g = new THREE.Group();
    const body = rbox(2.4, 2.4, 1.2, 0.4, 'white', 0.08);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const bezel = cyl(0.8, 0.12, 'black', 'y', 30);
    bezel.position.y = -0.62;
    g.add(bezel);
    const light = new THREE.MeshBasicMaterial({ color: 0x2a2f36 });
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 30), light);
    lens.position.y = -0.7;
    g.add(lens);
    g.userData.light = light;
    return g;
  }

  // Small wheel with a rubber tyre, used as a grip pad. Axis along X.
  function wheel() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.8, 40).rotateZ(-Math.PI / 2), 'rubber', 0.92));
    g.add(cyl(0.66, 0.9, 'lightGrey', 'x', 30));
    const mark = cyl(0.16, 0.94, 'yellow', 'x', 12);
    mark.position.y = 0.38;
    g.add(mark);
    return g;
  }

  root.RC = root.RC || {};
  root.RC.lego = {
    COLORS, mat, mesh, basis, rbox, rboxGeometry, box, cyl, beam, axle, studs, block, plate,
    gear, rack, motor, hub, sensor, wheel, roundedRect,
  };
})(window);
