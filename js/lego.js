// LEGO Technic style parts built from Three.js primitives.
// One unit is one stud (8 mm). Every part is centred on its own origin unless noted, and is
// sized to fill the grid cells that build.js says it occupies.
(function (root) {
  'use strict';
  const THREE = root.THREE;
  // Treat hex colours as sRGB (the r147 default would wash them out).
  THREE.ColorManagement.legacyMode = false;

  const COLORS = {
    black: 0x1c1e22, darkGrey: 0x5a6168, lightGrey: 0xa7adb1, white: 0xf1f2f0,
    yellow: 0xf5c400, red: 0xc5281c, blue: 0x0c6bb0, azure: 0x38b4d6, rubber: 0x121214,
    pin: 0x17181b, longPin: 0x1f63b5, hole: 0x2a2d31,
    // For the Christmas scene.
    green: 0x237841, leaf: 0x3f8f3a, brown: 0x5c3a21, skin: 0xf5cd2f, snow: 0xf1f5f9,
    lightNougat: 0xf6d7b3, nougat: 0xdfa87a, mediumBrown: 0x7a4a2c, // skin colours, besides the classic yellow
    gold: 0xd9a521, orange: 0xf57d20, wire: 0x163d24, tan: 0xd9bb7b, brick: 0x8a3324, rail: 0x4a4f55, pine: 0x1d5c33,
  };
  const AXIS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const v3 = (a) => new THREE.Vector3(...(AXIS[a] || a));

  // How much every surface picks up from the surroundings whatever the lamps are doing: the
  // sheen on the plastic, and in effect the scene's overall light. Kept very low, so that
  // the scene is lit by the lights that are in it.
  const SHEEN = 0.025;

  const materials = {};
  function mat(color, roughness) {
    const hex = typeof color === 'string' ? COLORS[color] : color;
    const r = roughness === undefined ? 0.36 : roughness;
    const k = hex + '|' + r;
    if (!materials[k])
      materials[k] = new THREE.MeshStandardMaterial({ color: hex, roughness: r, metalness: 0, envMapIntensity: SHEEN });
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
    const a = v3(ex), b = v3(ey);
    obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, new THREE.Vector3().crossVectors(a, b)));
    return obj;
  }
  // Any unit vector at right angles to the given axis-aligned one.
  const perpendicular = (a) => (Math.abs(v3(a).x) > 0.5 ? [0, 1, 0] : [1, 0, 0]);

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

  function cyl(r, h, color, axis, segments) {
    const g = cached('cyl' + r + '|' + h + '|' + axis + '|' + segments, () => {
      const geo = new THREE.CylinderGeometry(r, r, h, segments || 28);
      if (axis === 'x') geo.rotateZ(-Math.PI / 2);
      if (axis === 'z') geo.rotateX(Math.PI / 2);
      return geo;
    });
    return mesh(g, color);
  }

  // Technic beam (liftarm) 1 x n running along `length`, with pin holes along `hole`.
  // `only` lists the cells that have a hole, for parts that are not drilled all the way along.
  function beam(n, color, length, hole, only) {
    const geometry = cached('beam' + n + '|' + (only || ''), () => {
      const half = (n - 1) / 2, r = 0.49;
      const s = new THREE.Shape();
      s.moveTo(-half, -r);
      s.lineTo(half, -r);
      s.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2, false);
      s.lineTo(-half, r);
      s.absarc(-half, 0, r, Math.PI / 2, Math.PI * 1.5, false);
      for (let i = 0; i < n; i++) {
        if (only && !only.includes(i)) continue;
        const h = new THREE.Path();
        h.absarc(-half + i, 0, 0.3, 0, Math.PI * 2, true);
        s.holes.push(h);
      }
      return extrude(s, 0.94, 0.035, 9);
    });
    const m = mesh(geometry, color);
    const ex = v3(length || 'x'), ez = v3(hole || 'z');
    return basis(m, ex.toArray(), new THREE.Vector3().crossVectors(ez, ex).toArray());
  }

  const axle = (len, axis, color) => cyl(0.24, len, color || 'black', axis || 'x', 10);

  // Friction pin filling `n` holes in a row along `axis`: black for two, blue for three.
  // It stops just short of the surface so it reads as a pin sitting in a hole.
  function pin(n, axis) {
    return cyl(0.3, n - 0.16, n === 3 ? 'longPin' : 'pin', axis, 12);
  }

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
    // Lightening holes on the big gears make their rotation easy to see.
    if (n >= 24)
      for (let i = 0; i < 4; i++) {
        const h = new THREE.Path();
        h.absarc(Math.cos((i * Math.PI) / 2) * rp * 0.58, Math.sin((i * Math.PI) / 2) * rp * 0.58, 0.3, 0, Math.PI * 2, true);
        s.holes.push(h);
      }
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

  // Gear rack filling n cells along local X. Teeth point along local +Y and their pitch line
  // is the cell's face, so a gear whose axle is a whole number of studs away meshes with it.
  // Pin holes run along local Z.
  function rack(n, color) {
    const g = cached('rack' + n, () => {
      const pitch = Math.PI / 8;
      const half = n / 2 - 0.02;
      const count = Math.floor((2 * half) / pitch);
      const x0 = -(count * pitch) / 2;
      const s = new THREE.Shape();
      s.moveTo(-half, -0.49);
      s.lineTo(half, -0.49);
      s.lineTo(half, 0.36);
      for (let i = count - 1; i >= 0; i--) {
        const x = x0 + i * pitch;
        s.lineTo(x + 0.9 * pitch, 0.36);
        s.lineTo(x + 0.68 * pitch, 0.6);
        s.lineTo(x + 0.32 * pitch, 0.6);
        s.lineTo(x + 0.1 * pitch, 0.36);
      }
      s.lineTo(-half, 0.36);
      s.closePath();
      for (let i = 0; i < n; i++) {
        const h = new THREE.Path();
        h.absarc(-(n - 1) / 2 + i, 0, 0.3, 0, Math.PI * 2, true);
        s.holes.push(h);
      }
      return extrude(s, 0.94, 0.02, 6);
    });
    return mesh(g, color);
  }

  // A row of dark dots: pin holes on the face of a housing.
  function holeDots(points, normal) {
    const g = new THREE.Group();
    const geo = cached('dot', () => new THREE.CircleGeometry(0.3, 16));
    const n = v3(normal);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    for (const p of points) {
      const dot = new THREE.Mesh(geo, mat('hole', 0.8));
      // Far enough off the face to clear the motor's coloured end cap, which itself stands
      // a hundredth of a stud proud of the housing.
      dot.position.set(p[0], p[1], p[2]).addScaledVector(n, 0.022);
      dot.quaternion.copy(q);
      g.add(dot);
    }
    return g;
  }

  // Angular motor housing, 6 long (local X) x 3 thick (local Y, the output axis) x 3 wide.
  // Its origin is the centre of the housing. The disc end is at -X.
  function motorBody() {
    const g = new THREE.Group();
    const body = rbox(6, 3, 2.96, 0.5, 'white', 0.1);
    g.add(body);
    // The disc end is a different colour, as on the real motors.
    const cap = rbox(3.02, 3.02, 2.98, 0.5, 'azure', 0.1);
    cap.position.x = -1.5;
    g.add(cap);
    // Mounting holes: by the disc and at the far end on both broad faces, and through the sides.
    const face = [];
    for (const x of [-2.5, -0.5, 0.5, 2.5]) for (const z of [-1, 1]) face.push([x, 0, z]);
    for (const s of [1, -1]) {
      const dots = holeDots(face.map((p) => [p[0], 1.5 * s, p[2]]), [0, s, 0]);
      g.add(dots);
      g.add(holeDots([[0.5, 0, 1.48 * s], [2.5, 0, 1.48 * s]], [0, 0, s]));
    }
    return g;
  }

  // The turning disc of a motor: sits on the face, axis along local Y, with its four pin
  // holes and the cross hole in the middle. Also the shaft end on the back face.
  function motorDisc() {
    const g = new THREE.Group();
    const disc = cyl(1.42, 0.1, 'azure', 'y', 40);
    disc.position.y = 0.05;
    g.add(disc);
    g.add(holeDots([[1, 0.1, 0], [-1, 0.1, 0], [0, 0.1, 1], [0, 0.1, -1]], [0, 1, 0]));
    for (const r of [0, Math.PI / 2]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.17), mat('hole', 0.8));
      bar.rotation.set(-Math.PI / 2, 0, r);
      bar.position.y = 0.113;
      g.add(bar);
    }
    const back = cyl(0.62, 0.08, 'azure', 'y', 28);
    back.position.y = -3.04;
    g.add(back);
    return g;
  }

  // Programmable hub with a 5 x 5 light matrix, 11 x 7 x 4. Lies flat with the display up;
  // userData.leds lists the LEDs row by row from the top left as seen from the front.
  function hub() {
    const g = new THREE.Group();
    const body = rbox(10.96, 6.96, 3.96, 0.9, 'yellow', 0.15);
    body.rotation.x = -Math.PI / 2;
    g.add(body);
    const face = rbox(10.2, 6.2, 0.3, 0.7, 'white', 0.08);
    face.rotation.x = -Math.PI / 2;
    face.position.y = 1.88;
    g.add(face);
    const screen = rbox(4.7, 4.7, 0.1, 0.35, 0x20242a, 0.02);
    screen.rotation.x = -Math.PI / 2;
    screen.position.set(-1.6, 2.05, 0);
    g.add(screen);
    const leds = [];
    const ledGeometry = new THREE.PlaneGeometry(0.62, 0.62);
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < 5; c++) {
        const led = new THREE.Mesh(ledGeometry, new THREE.MeshBasicMaterial({ color: 0x3a4048 }));
        led.rotation.x = -Math.PI / 2;
        led.position.set(-1.6 + (c - 2) * 0.84, 2.11, (r - 2) * 0.84);
        g.add(led);
        leds.push(led);
      }
    const ring = cyl(1.0, 0.12, 'lightGrey', 'y', 36);
    ring.position.set(3.2, 2.06, 0);
    g.add(ring);
    const button = cyl(0.78, 0.2, 'white', 'y', 36);
    button.position.set(3.2, 2.08, 0);
    g.add(button);
    for (const z of [-1.9, 1.9]) {
      const b = rbox(1.5, 0.6, 0.16, 0.28, 'lightGrey', 0.04);
      b.rotation.x = -Math.PI / 2;
      b.position.set(3.2, 2.04, z);
      g.add(b);
    }
    g.userData.leds = leds;
    return g;
  }

  // Colour sensor, 3 x 2 x 3, looking down. userData.light is the material of its window.
  function sensor() {
    const g = new THREE.Group();
    const body = rbox(2.94, 2.94, 1.96, 0.45, 'white', 0.08);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const bezel = cyl(0.9, 0.1, 'black', 'y', 30);
    bezel.position.y = -1.0;
    g.add(bezel);
    const light = new THREE.MeshBasicMaterial({ color: 0x2a2f36 });
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.04, 30), light);
    lens.position.y = -1.07;
    g.add(lens);
    g.add(holeDots([[-1, 0.98, 0], [0, 0.98, 0], [1, 0.98, 0]], [0, 1, 0]));
    g.userData.light = light;
    return g;
  }

  // Small wheel with a rubber tyre, used as a grip pad. Axis along X.
  function wheel() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.9, 40).rotateZ(-Math.PI / 2), 'rubber', 0.92));
    g.add(cyl(0.66, 0.96, 'lightGrey', 'x', 30));
    const mark = cyl(0.16, 0.985, 'yellow', 'x', 12);
    mark.position.y = 0.38;
    g.add(mark);
    return g;
  }

  // Bush: a collar that keeps things from sliding along an axle.
  function bush(axis) {
    const g = new THREE.Group();
    g.add(cyl(0.4, 0.9, 'lightGrey', axis, 20));
    g.add(cyl(0.47, 0.22, 'lightGrey', axis, 20));
    return g;
  }

  root.RC = root.RC || {};
  root.RC.lego = {
    COLORS, SHEEN, mat, mesh, basis, perpendicular, extrude, rbox, rboxGeometry, cyl, beam, axle, pin, gear, rack,
    motorBody, motorDisc, hub, sensor, wheel, bush, roundedRect,
  };
})(window);
