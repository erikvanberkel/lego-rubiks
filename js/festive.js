// The Christmas scene around the robot: a snowy baseplate, a tree with presents, Santa, an
// elf and a child watching, a snowman, fairy lights and a wreath on the portal, and falling
// snow. Where things stand comes from scenery.js; this file only builds and animates them.
(function (root) {
  'use strict';
  const THREE = root.THREE;
  const L = root.RC.lego;
  const Sc = root.RC.scenery;

  const LIGHTS = [0xff3b30, 0xffc21a, 0x34c759, 0x3a8dff];

  // w along X, h along Y, d along Z.
  const box = (w, h, d, color, r) => L.rbox(w, h, d, r === undefined ? 0.08 : r, color, 0.04);
  const at = (obj, x, y, z) => {
    obj.position.set(x, y, z);
    return obj;
  };
  function ball(r, color, roughness) {
    return L.mesh(new THREE.SphereGeometry(r, 20, 14), color, roughness);
  }
  function cone(rTop, rBottom, h, color, segments) {
    return L.mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments || 24), color);
  }
  // A small light: unlit, so it glows whatever the scene lighting does.
  function bulb(r, hex) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), new THREE.MeshBasicMaterial({ color: hex }));
    m.userData.glow = new THREE.Color(hex);
    return m;
  }

  // --- ground ------------------------------------------------------------------------------
  // White baseplate with a stud on every grid position; `top` is the height of the stud tops.
  function baseplate(top) {
    const g = new THREE.Group();
    const b = Sc.BASEPLATE;
    const w = b.max[0] - b.min[0], d = b.max[1] - b.min[1];
    const plate = L.mesh(new THREE.BoxGeometry(w, 0.2, d), 'snow', 0.55);
    plate.castShadow = false;
    g.add(at(plate, (b.min[0] + b.max[0]) / 2, top - 0.31, (b.min[1] + b.max[1]) / 2));
    const studs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.21, 10), L.mat('snow', 0.55), w * d);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < w; i++)
      for (let j = 0; j < d; j++) studs.setMatrixAt(i * d + j, m4.makeTranslation(b.min[0] + 0.5 + i, top - 0.105, b.min[1] + 0.5 + j));
    studs.receiveShadow = true;
    g.add(studs);
    return g;
  }

  // --- tree --------------------------------------------------------------------------------
  function star(r, color) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 + Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
      if (i === 0) s.moveTo(rr * Math.cos(a), rr * Math.sin(a));
      else s.lineTo(rr * Math.cos(a), rr * Math.sin(a));
    }
    s.closePath();
    return new THREE.Mesh(L.extrude(s, 0.3, 0.05, 4), new THREE.MeshBasicMaterial({ color }));
  }

  function tree(twinkles) {
    const g = new THREE.Group();
    g.add(at(L.cyl(0.95, 2.2, 'brown', 'y', 20), 0, 1.1, 0));
    // Three tiers, each a cone, with ornaments round its lower edge.
    const tiers = [[1.6, 4.2, 3.6, 2.0, 'green', 9], [1.1, 3.3, 3.3, 4.6, 'leaf', 7], [0.25, 2.4, 3.4, 7.2, 'green', 5]];
    tiers.forEach(([rTop, rBottom, h, y0, color, n], tier) => {
      g.add(at(cone(rTop, rBottom, h, color, 28), 0, y0 + h / 2, 0));
      const up = 0.55, r = rBottom + ((rTop - rBottom) * up) / h + 0.12;
      for (let i = 0; i < n; i++) {
        const a = ((i + tier * 0.5) / n) * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (i % 2) {
          const light = bulb(0.26, LIGHTS[(i + tier) % LIGHTS.length]);
          twinkles.push(light);
          g.add(at(light, x, y0 + up, z));
        } else g.add(at(ball(0.34, ['red', 'gold', 'white'][(i / 2 + tier) % 3 | 0], 0.2), x, y0 + up, z));
      }
    });
    const top = star(0.95, 0xffd23f);
    g.add(at(top, 0, 11.3, 0));
    return g;
  }

  // --- presents ------------------------------------------------------------------------------
  function present(p) {
    const [w, h, d] = p.size;
    const g = new THREE.Group();
    g.add(at(box(w, h, d, p.wrap, 0.1), 0, h / 2, 0));
    g.add(at(box(0.34, h + 0.06, d + 0.06, p.ribbon, 0.03), 0, h / 2, 0));
    g.add(at(box(w + 0.06, h + 0.06, 0.34, p.ribbon, 0.03), 0, h / 2, 0));
    for (const s of [-1, 1]) {
      const loop = ball(0.3, p.ribbon, 0.3);
      loop.scale.set(1, 0.55, 0.6);
      loop.rotation.z = s * 0.5;
      g.add(at(loop, s * 0.3, h + 0.18, 0));
    }
    g.add(at(ball(0.16, p.ribbon, 0.3), 0, h + 0.14, 0));
    g.rotation.y = p.turn || 0;
    return g;
  }

  // --- minifigures -----------------------------------------------------------------------------
  // About five studs tall, standing on y = 0 and facing +z. Arms hang from groups at the
  // shoulders so they can be raised: userData.arms is [the one on +x, the one on -x].
  function minifig(look) {
    const g = new THREE.Group();
    for (const s of [-1, 1]) {
      g.add(at(box(0.92, 1.5, 0.98, look.legs), s * 0.5, 0.75, 0));
      g.add(at(box(0.92, 0.5, 0.36, look.legs), s * 0.5, 0.25, 0.62)); // toe
    }
    g.add(at(box(1.96, 0.46, 0.98, look.hips), 0, 1.72, 0));
    const chest = new THREE.Shape();
    chest.moveTo(-0.98, 0);
    chest.lineTo(0.98, 0);
    chest.lineTo(0.74, 1.6);
    chest.lineTo(-0.74, 1.6);
    chest.closePath();
    g.add(at(L.mesh(L.extrude(chest, 0.98, 0.04, 4), look.torso), 0, 1.95, 0));
    if (look.trim) g.add(at(box(0.3, 1.5, 0.06, look.trim, 0.02), 0, 2.72, 0.5));
    if (look.buckle) g.add(at(box(0.46, 0.34, 0.06, look.buckle, 0.02), 0, 1.74, 0.5));

    const arms = [1, -1].map((s) => {
      const arm = new THREE.Group();
      const upper = L.mesh(new THREE.CylinderGeometry(0.25, 0.27, 1.25, 12), look.arms);
      upper.rotation.z = s * 0.16;
      arm.add(at(upper, s * 0.13, -0.55, 0.06));
      arm.add(at(L.cyl(0.26, 0.38, look.hands || 'skin', 'y', 12), s * 0.22, -1.3, 0.1));
      g.add(at(arm, s * 0.92, 3.36, 0));
      return arm;
    });

    // Head: a rounded cylinder with a stud on top, eyes and a smile.
    const profile = [[0, 0], [0.5, 0], [0.62, 0.12], [0.62, 0.93], [0.5, 1.05], [0, 1.05]].map(([x, y]) => new THREE.Vector2(x, y));
    const head = new THREE.Group();
    head.add(L.cyl(0.36, 0.14, 'skin', 'y', 16));
    head.add(at(L.mesh(new THREE.LatheGeometry(profile, 28), 'skin'), 0, 0.07, 0));
    head.add(at(L.cyl(0.3, 0.2, 'skin', 'y', 14), 0, 1.2, 0));
    const ink = new THREE.MeshBasicMaterial({ color: 0x15161a });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), ink);
      eye.scale.z = 0.4;
      head.add(at(eye, s * 0.21, 0.72, 0.6));
    }
    if (!look.beard) {
      const smile = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.028, 6, 14, Math.PI * 0.7), ink);
      smile.rotation.z = Math.PI + Math.PI * 0.15;
      head.add(at(smile, 0, 0.56, 0.605));
    } else {
      const beard = ball(0.6, 'white', 0.8);
      beard.scale.set(1, 0.72, 0.5);
      head.add(at(beard, 0, 0.3, 0.42));
      const tash = ball(0.3, 'white', 0.8);
      tash.scale.set(1.3, 0.4, 0.5);
      head.add(at(tash, 0, 0.52, 0.6));
    }

    // Headgear.
    if (look.hat === 'santa' || look.hat === 'elf') {
      const colour = look.hat === 'santa' ? 'red' : 'green';
      const brim = L.mesh(new THREE.TorusGeometry(0.6, 0.17, 10, 24), look.hat === 'santa' ? 'white' : 'red', 0.8);
      brim.rotation.x = Math.PI / 2;
      head.add(at(brim, 0, 1.08, 0));
      const tip = cone(0.06, 0.6, 1.25, colour, 20);
      tip.rotation.z = -0.3;
      head.add(at(tip, 0.16, 1.7, 0));
      head.add(at(ball(0.2, look.hat === 'santa' ? 'white' : 'gold', 0.6), 0.36, 2.28, 0));
    } else if (look.hat === 'beanie') {
      const cap = L.mesh(new THREE.SphereGeometry(0.66, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), look.hatColor);
      head.add(at(cap, 0, 0.88, 0));
      const band = L.mesh(new THREE.TorusGeometry(0.63, 0.1, 8, 24), 'white', 0.8);
      band.rotation.x = Math.PI / 2;
      head.add(at(band, 0, 0.9, 0));
      head.add(at(ball(0.2, 'white', 0.8), 0, 1.6, 0));
    }
    if (look.scarf) {
      const scarf = L.mesh(new THREE.TorusGeometry(0.5, 0.15, 8, 20), look.scarf, 0.8);
      scarf.rotation.x = Math.PI / 2;
      head.add(at(scarf, 0, 0.0, 0));
      g.add(at(box(0.3, 0.8, 0.1, look.scarf, 0.04), 0.3, 3.1, 0.52));
    }
    g.add(at(head, 0, 3.56, 0));
    g.userData = { arms, head };
    return g;
  }

  const LOOKS = {
    santa: { legs: 'red', hips: 'black', torso: 'red', arms: 'red', hands: 'white', trim: 'white', buckle: 'gold', hat: 'santa', beard: true },
    elf: { legs: 'green', hips: 'red', torso: 'green', arms: 'green', buckle: 'gold', hat: 'elf' },
    child: { legs: 'darkGrey', hips: 'darkGrey', torso: 'blue', arms: 'blue', hat: 'beanie', hatColor: 'red', scarf: 'red' },
  };

  // --- snowman ---------------------------------------------------------------------------------
  function snowman() {
    const g = new THREE.Group();
    g.add(at(ball(1.55, 'snow', 0.9), 0, 1.3, 0));
    g.add(at(ball(1.15, 'snow', 0.9), 0, 3.3, 0));
    g.add(at(ball(0.85, 'snow', 0.9), 0, 4.85, 0));
    const ink = new THREE.MeshBasicMaterial({ color: 0x15161a });
    for (const s of [-1, 1]) g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), ink), s * 0.3, 5.05, 0.76));
    for (const y of [2.9, 3.4, 3.9]) g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), ink), 0, y, Math.sqrt(1.15 * 1.15 - (y - 3.3) * (y - 3.3)) + 0.02));
    const nose = cone(0.02, 0.15, 0.7, 'orange', 12);
    nose.rotation.x = Math.PI / 2;
    g.add(at(nose, 0, 4.82, 1.15));
    g.add(at(L.cyl(0.95, 0.12, 'black', 'y', 24), 0, 5.55, 0));
    g.add(at(L.cyl(0.62, 0.95, 'black', 'y', 24), 0, 6.05, 0));
    g.add(at(L.cyl(0.64, 0.2, 'red', 'y', 24), 0, 5.72, 0));
    const scarf = L.mesh(new THREE.TorusGeometry(0.72, 0.19, 8, 22), 'red', 0.8);
    scarf.rotation.x = Math.PI / 2;
    g.add(at(scarf, 0, 4.18, 0));
    g.add(at(box(0.36, 1.1, 0.14, 'red', 0.05), 0.5, 3.6, 0.95));
    for (const s of [-1, 1]) {
      const twig = L.mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.9, 6), 'brown');
      twig.rotation.z = s * -1.0;
      g.add(at(twig, s * 1.75, 3.9, 0));
    }
    return g;
  }

  // --- decorations on the robot ------------------------------------------------------------------
  // A string of lights hung in swags under the front of the portal's top beam, and a wreath
  // in the middle. All of it stays above the highest point the bridge reaches.
  function garland(twinkles) {
    const g = new THREE.Group();
    const y0 = 20.1, z = 0.66, sag = 1.15;
    const anchors = [-11, -5.5, 0, 5.5, 11];
    const points = [];
    for (let i = 0; i < anchors.length - 1; i++) {
      const steps = 12;
      for (let k = i ? 1 : 0; k <= steps; k++) {
        const t = k / steps;
        const x = anchors[i] + (anchors[i + 1] - anchors[i]) * t;
        const y = y0 - sag * 4 * t * (1 - t);
        points.push(new THREE.Vector3(x, y, z));
        if (k % 3 === 2 && k < steps) {
          const light = bulb(0.27, LIGHTS[(i * 4 + k) % LIGHTS.length]);
          twinkles.push(light);
          g.add(at(light, x, y - 0.3, z));
        }
      }
    }
    const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 96, 0.05, 6), L.mat('wire', 0.7));
    g.add(wire);

    const wreath = new THREE.Group();
    wreath.add(L.mesh(new THREE.TorusGeometry(1.35, 0.4, 10, 28), 'green', 0.8));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      wreath.add(at(ball(0.17, 'red', 0.25), Math.cos(a) * 1.35, Math.sin(a) * 1.35, 0.36));
    }
    for (const s of [-1, 1]) {
      const loop = ball(0.42, 'red', 0.4);
      loop.scale.set(1, 0.6, 0.45);
      loop.rotation.z = s * 0.45;
      wreath.add(at(loop, s * 0.42, -1.3, 0.42));
    }
    wreath.add(at(ball(0.2, 'gold', 0.3), 0, -1.32, 0.52));
    g.add(at(wreath, 0, 20.6, 0.82));
    return g;
  }

  // --- snow ------------------------------------------------------------------------------------
  function snowfall(floor) {
    const N = 700, span = 60, height = 46;
    const pos = new Float32Array(N * 3), drift = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * span * 2;
      pos[i * 3 + 1] = floor + Math.random() * height;
      pos[i * 3 + 2] = (Math.random() - 0.5) * span * 2;
      drift[i * 2] = 2 + Math.random() * 2.5;       // fall speed, studs per second
      drift[i * 2 + 1] = Math.random() * Math.PI * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // A soft round flake drawn once onto a small canvas.
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.7)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    const material = new THREE.PointsMaterial({
      size: 0.75, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.9, fog: false,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    function update(dt, t) {
      for (let i = 0; i < N; i++) {
        pos[i * 3 + 1] -= drift[i * 2] * dt;
        pos[i * 3] += Math.sin(t * 0.8 + drift[i * 2 + 1]) * 0.6 * dt;
        if (pos[i * 3 + 1] < floor) pos[i * 3 + 1] += height;
      }
      geometry.attributes.position.needsUpdate = true;
    }
    return { points, update };
  }

  // --- putting it together -----------------------------------------------------------------------
  // `ground` is the height the robot's feet stand at.
  function build(ground) {
    const group = new THREE.Group();
    const twinkles = [];
    const floor = ground - 0.21; // the baseplate's surface, between the studs
    group.add(baseplate(ground));

    const heights = {};
    const figures = [];
    for (const p of Sc.PROPS) {
      let obj, y = floor;
      if (p.kind === 'tree') obj = tree(twinkles);
      else if (p.kind === 'snowman') obj = snowman();
      else if (p.kind === 'present') {
        obj = present(p);
        if (p.on) y += heights[p.on];
        heights[p.id] = p.size[1];
      } else if (p.kind === 'minifig') {
        obj = minifig(LOOKS[p.who]);
        figures.push({ who: p.who, obj, y, phase: figures.length * 1.7 });
      }
      obj.position.set(p.at[0], y, p.at[1]);
      if (p.facing !== undefined) obj.rotation.y = p.facing;
      group.add(obj);
    }
    // The child is carrying a present.
    const child = figures.find((f) => f.who === 'child');
    child.obj.add(at(present({ size: [1.9, 0.9, 0.9], wrap: 'gold', ribbon: 'red' }), 0, 2.45, 1.25));

    group.add(garland(twinkles));
    const snow = snowfall(floor);
    group.add(snow.points);

    let cheerUntil = -1;
    const dim = new THREE.Color();
    function update(dt, t) {
      snow.update(dt, t);
      twinkles.forEach((light, i) => {
        const on = 0.55 + 0.45 * Math.sin(t * 3.1 + i * 2.4);
        light.material.color.copy(dim.copy(light.userData.glow).multiplyScalar(0.35 + 0.65 * on));
      });
      const cheering = t < cheerUntil;
      for (const f of figures) {
        const [right, left] = f.obj.userData.arms;
        const s = Math.sin(t * 5 + f.phase);
        if (cheering) {
          // Arms up, and jump.
          f.obj.position.y = f.y + Math.abs(Math.sin(t * 7 + f.phase)) * 0.9;
          right.rotation.set(0, 0, 2.6 + s * 0.15);
          left.rotation.set(0, 0, -2.6 - s * 0.15);
        } else {
          f.obj.position.y = f.y;
          if (f.who === 'santa') {
            right.rotation.set(0, 0, 2.3 + s * 0.3); // waving
            left.rotation.set(0, 0, 0);
          } else if (f.who === 'elf') {
            right.rotation.set(-0.9 + s * 0.12, 0, 0); // busy hands
            left.rotation.set(-0.9 - s * 0.12, 0, 0);
          } else {
            right.rotation.set(-1.15, 0, -0.12); // holding the present
            left.rotation.set(-1.15, 0, 0.12);
          }
        }
        f.obj.userData.head.rotation.y = Math.sin(t * 0.7 + f.phase) * 0.18;
      }
    }

    // Everyone celebrates for a few seconds.
    let now = 0;
    return {
      group,
      update(dt, t) {
        now = t;
        update(dt, t);
      },
      cheer(seconds) {
        cheerUntil = now + (seconds || 3.5);
      },
    };
  }

  root.RC.festive = { build };
})(window);
