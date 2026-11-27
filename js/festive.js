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
    m.userData.on = 1; // how brightly it is lit just now, 0 to 1
    return m;
  }

  // A halo round a light: a soft disc of its colour that always faces the viewer and adds
  // to whatever is behind it, bright in the middle and fading to nothing at the edge.
  // `size` is how far across it is, in studs. It is drawn a little nearer the viewer than
  // the light itself (`HALO_NEARER`), so that the surface the light is fixed to does not
  // cut it in half.
  const HALO_NEARER = 1.2;
  let haloPicture = null;
  function haloTexture() {
    if (haloPicture) return haloPicture;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(255,255,255,1)');
    fade.addColorStop(0.12, 'rgba(255,255,255,0.75)');
    fade.addColorStop(0.3, 'rgba(255,255,255,0.3)');
    fade.addColorStop(0.6, 'rgba(255,255,255,0.08)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
    haloPicture = new THREE.CanvasTexture(c);
    return haloPicture;
  }
  function nearer(shader) {
    shader.vertexShader = shader.vertexShader.replace(
      'gl_Position = projectionMatrix * mvPosition;',
      'mvPosition.xyz *= max( 0.5, 1.0 - ' + HALO_NEARER.toFixed(2) + ' / length( mvPosition.xyz ) );\n\tgl_Position = projectionMatrix * mvPosition;'
    );
  }
  function halo(light, size, strength) {
    const material = new THREE.SpriteMaterial({
      map: haloTexture(), color: light.userData.glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    material.onBeforeCompile = nearer;
    const sprite = new THREE.Sprite(material);
    sprite.scale.setScalar(size);
    light.add(sprite);
    light.userData.halo = sprite;
    light.userData.haloStrength = strength === undefined ? 1 : strength;
    material.color.multiplyScalar(light.userData.haloStrength);
    return light;
  }

  // --- lights ------------------------------------------------------------------------------
  // The scene has no overall light. Everything is lit from where a light would really be,
  // and mostly by the little ones: the fairy lights on the portal, the tree and the houses
  // colour what is round them. The lamps round the robot and the train's own lights are
  // kept low, and there is a trace of moonlight so the mountains can be made out.
  //
  // The light a group of fairy lights gives off. Rather than a light for every bulb there
  // is one for the group, and its colour is the mix of their colours as they twinkle, so
  // the light on the snow shifts as the bulbs come and go. `vivid` is how much the bulbs
  // that are brightest at the moment set the colour: at 1 it is the plain mix, which stays
  // close to a warm white; higher, and the light wanders from one bulb's colour to the next.
  // (One light for each bulb would be truer, but every light in the scene has to be worked
  // out for every dot of the picture, and that many would slow it down.)
  function fairyLight(emitters, bulbs, strength, reach, vivid) {
    const light = glow(0xffffff, strength, reach);
    emitters.push({ light, bulbs, vivid: vivid || 1 });
    return light;
  }
  //
  // A point of light. `reach` is how far it carries; it falls away smoothly inside that.
  const WARM = 0xffd9a0;
  function glow(hex, strength, reach) {
    return new THREE.PointLight(hex, strength, reach, 1.6);
  }
  // A beam from `from` aimed at `to`, both in the parent's own coordinates.
  function beam(parent, from, to, hex, strength, reach, spread) {
    const light = new THREE.SpotLight(hex, strength, reach, spread, 0.6, 1.2);
    const aim = new THREE.Object3D();
    aim.position.set(to[0], to[1], to[2]);
    light.position.set(from[0], from[1], from[2]);
    light.target = aim;
    parent.add(light, aim);
    return light;
  }
  // Have a beam throw shadows. `size` is how finely they are drawn.
  function castShadows(light, size) {
    light.castShadow = true;
    light.shadow.mapSize.set(size, size);
    light.shadow.camera.near = 3;
    light.shadow.camera.far = 60;
    light.shadow.bias = -0.0006;
    light.shadow.normalBias = 0.03;
    return light;
  }
  // The casing of a lamp: a short black can with a glowing face, pointing from `from` to `to`.
  function lampHead(parent, from, to) {
    const head = new THREE.Group();
    head.add(L.cyl(0.55, 0.9, 'black', 'z', 16));
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.44, 16), new THREE.MeshBasicMaterial({ color: 0xfff1dc }));
    face.position.z = 0.46;
    head.add(face);
    head.position.set(from[0], from[1], from[2]);
    head.lookAt(to[0], to[1], to[2]);
    parent.add(head);
  }

  // Lamp post: a black post with a glowing lantern on top.
  function lampPost() {
    const g = new THREE.Group();
    g.add(at(L.cyl(0.5, 0.3, 'black', 'y', 14), 0, 0.15, 0));
    g.add(at(L.cyl(0.17, 6.2, 'black', 'y', 10), 0, 3.3, 0));
    g.add(at(box(1.0, 0.2, 1.0, 'black', 0.05), 0, 6.5, 0));
    g.add(at(bulb(0.44, WARM), 0, 7.0, 0));
    g.add(at(cone(0.05, 0.62, 0.5, 'black', 12), 0, 7.6, 0));
    g.add(at(glow(WARM, 0.75, 24), 0, 7.0, 0));
    return g;
  }

  // Floodlight on the ground, aimed at the cube. `to` is in the floodlight's own coordinates.
  function floodlight(to) {
    const g = new THREE.Group();
    g.add(at(box(1.2, 0.3, 1.2, 'black', 0.05), 0, 0.15, 0));
    lampHead(g, [0, 0.9, 0], to);
    beam(g, [0, 0.9, 0], to, 0xfff1dc, 0.3, 60, 0.42); // gentle: two of these face each side of the cube
    return g;
  }

  // Work lamps on the four top corners of the portal, aimed down at the cube.
  function workLamps() {
    const g = new THREE.Group();
    const cube = [0, 3.6, 0];
    for (const x of [-10.2, 10.2])
      for (const z of [-2.9, 2.9]) {
        const from = [x, 19.2, z];
        lampHead(g, from, cube);
        beam(g, from, cube, 0xfff1dc, 0.6, 75, 0.4);
      }
    return g;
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
    const knobs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.21, 8), L.mat('snow', 0.55), w * d);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < w; i++)
      for (let j = 0; j < d; j++) knobs.setMatrixAt(i * d + j, m4.makeTranslation(b.min[0] + 0.5 + i, top - 0.105, b.min[1] + 0.5 + j));
    knobs.receiveShadow = true;
    g.add(knobs);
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

  function tree(twinkles, emitters) {
    const g = new THREE.Group();
    const lit = [];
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
          const light = halo(bulb(0.26, LIGHTS[(i + tier) % LIGHTS.length]), 3.4);
          twinkles.push(light);
          lit.push(light);
          g.add(at(light, x, y0 + up, z));
        } else g.add(at(ball(0.34, ['red', 'gold', 'white'][(i / 2 + tier) % 3 | 0], 0.2), x, y0 + up, z));
      }
    });
    const top = star(0.95, 0xffd23f);
    top.userData.glow = new THREE.Color(0xffd23f);
    halo(top, 7.5, 0.8);
    g.add(at(top, 0, 11.3, 0));
    // The tree's lights colour the snow and whatever stands round it.
    g.add(at(fairyLight(emitters, lit, 4.5, 30, 3), 0, 5, 4.8));
    return g;
  }

  // --- fir trees -----------------------------------------------------------------------------
  // Four tiers of green with snow lying on the upper part of each. Nine studs tall at size 1.
  function fir(size) {
    const g = new THREE.Group();
    g.add(at(L.cyl(0.5, 1.6, 'brown', 'y', 12), 0, 0.8, 0));
    const tiers = [[0.5, 2.4, 3.0, 1.4], [0.4, 1.9, 2.8, 3.4], [0.25, 1.4, 2.6, 5.2], [0.02, 0.9, 2.4, 6.9]];
    tiers.forEach(([rTop, rBottom, h, y0], i) => {
      g.add(at(cone(rTop, rBottom, h, i % 2 ? 'green' : 'pine', 18), 0, y0 + h / 2, 0));
      // snow: a thin white shell over the top 45% of the tier
      const k = 0.45, rMid = rTop + (rBottom - rTop) * k;
      g.add(at(cone(rTop + 0.05, rMid + 0.05, h * k, 'snow', 18), 0, y0 + h - (h * k) / 2 + 0.03, 0));
    });
    g.scale.setScalar(size);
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
  // What a figure looks like comes from scenery.js.
  function minifig(look) {
    const g = new THREE.Group();
    const skin = look.skin || 'skin';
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
      arm.add(at(L.cyl(0.26, 0.38, look.hands || skin, 'y', 12), s * 0.22, -1.3, 0.1));
      g.add(at(arm, s * 0.92, 3.36, 0));
      return arm;
    });

    // Head: a rounded cylinder with a stud on top, eyes and a smile.
    const profile = [[0, 0], [0.5, 0], [0.62, 0.12], [0.62, 0.93], [0.5, 1.05], [0, 1.05]].map(([x, y]) => new THREE.Vector2(x, y));
    const head = new THREE.Group();
    head.add(L.cyl(0.36, 0.14, skin, 'y', 16));
    head.add(at(L.mesh(new THREE.LatheGeometry(profile, 28), skin), 0, 0.07, 0));
    head.add(at(L.cyl(0.3, 0.2, skin, 'y', 14), 0, 1.2, 0));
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
    } else if (look.hair) {
      // Hair: a cap over the top of the head, and a band round the back and sides that
      // leaves the face clear. A bob comes down to the shoulders.
      const top = 0.82;
      const cap = L.mesh(new THREE.SphereGeometry(0.72, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), look.hair, 0.7);
      cap.scale.y = 0.9;
      head.add(at(cap, 0, top, 0));
      const bob = look.hairStyle === 'bob';
      const low = bob ? -0.08 : 0.45;  // how far down it comes
      const face = bob ? 1.05 : 1.25;  // the gap left for the face: this angle either side of straight ahead
      const band = [[0.6, low], [0.72, low], [0.72, top], [0.6, top]].map(([x, y]) => new THREE.Vector2(x, y));
      head.add(L.mesh(new THREE.LatheGeometry(band, 22, face, Math.PI * 2 - 2 * face), look.hair, 0.7));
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
  function garland(twinkles, emitters) {
    const g = new THREE.Group();
    const y0 = 20.1, z = 0.66, sag = 1.15;
    const anchors = [-11, -5.5, 0, 5.5, 11];
    const points = [];
    const halves = [[], []];
    for (let i = 0; i < anchors.length - 1; i++) {
      const steps = 12;
      for (let k = i ? 1 : 0; k <= steps; k++) {
        const t = k / steps;
        const x = anchors[i] + (anchors[i + 1] - anchors[i]) * t;
        const y = y0 - sag * 4 * t * (1 - t);
        points.push(new THREE.Vector3(x, y, z));
        if (k % 3 === 2 && k < steps) {
          const light = halo(bulb(0.27, LIGHTS[(i * 4 + k) % LIGHTS.length]), 3.4);
          twinkles.push(light);
          halves[i < 2 ? 0 : 1].push(light);
          g.add(at(light, x, y - 0.3, z));
        }
      }
    }
    // Each half of the garland shines on the robot, the cube and the baseplate round them.
    // These two are the main light on the robot, so they are the ones that give it its
    // shadow on the baseplate. Each is one wide beam, since a beam can throw shadows cheaply
    // and a light that shines all ways cannot; it starts a little above and in front of the
    // garland, so that the top of the portal, which the garland hangs on, is lit by it too.
    // The plain mix of the bulbs' colours, so the cube's pictures keep theirs.
    halves.forEach((half, k) => {
      const x = k ? 5.5 : -5.5;
      const light = castShadows(beam(g, [x, y0 + 3.5, z + 7.5], [x * 0.4, y0 - 30, 0], 0xffffff, 2.5, 66, 1.2), 2048);
      light.penumbra = 0.3;
      emitters.push({ light, bulbs: half, vivid: 1 });
    });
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

  // --- studs ---------------------------------------------------------------------------------
  // A block of n x m studs sitting on y = 0, centred on its origin. One draw call.
  let studGeometry = null;
  function studs(n, m, color) {
    studGeometry = studGeometry || new THREE.CylinderGeometry(0.3, 0.3, 0.21, 8).translate(0, 0.105, 0);
    const mesh = new THREE.InstancedMesh(studGeometry, L.mat(color), n * m);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++)
      for (let k = 0; k < m; k++) mesh.setMatrixAt(i * m + k, m4.makeTranslation(i - (n - 1) / 2, 0, k - (m - 1) / 2));
    mesh.receiveShadow = true;
    return mesh;
  }

  // --- houses --------------------------------------------------------------------------------
  // Brick walls, a door with a wreath, lit windows, and a snow-covered roof that rises in
  // steps of plates the way a LEGO roof does. The front faces +z.
  const WINDOW_GLOW = 0xffcc66;
  function house(p, twinkles, emitters) {
    const [w, h, d] = p.size;
    const g = new THREE.Group();
    g.add(at(box(w, h, d, p.wall, 0.06), 0, h / 2, 0));

    const doorX = -w / 2 + 1.7;
    g.add(at(box(2.6, 0.4, 1.0, 'lightGrey', 0.04), doorX, 0.2, d / 2 + 0.5));
    g.add(at(box(1.9, 3.8, 0.24, 'brown', 0.04), doorX, 2.3, d / 2 + 0.06));
    g.add(at(ball(0.13, 'gold', 0.3), doorX + 0.6, 2.2, d / 2 + 0.24));
    const wreath = L.mesh(new THREE.TorusGeometry(0.42, 0.14, 8, 18), 'green', 0.8);
    g.add(at(wreath, doorX, 3.3, d / 2 + 0.26));
    g.add(at(ball(0.11, 'red', 0.3), doorX, 2.9, d / 2 + 0.36));

    const glass = new THREE.MeshBasicMaterial({ color: WINDOW_GLOW });
    const windowAt = (x, y, z, turn) => {
      const win = new THREE.Group();
      win.add(box(2.0, 2.0, 0.2, 'white', 0.04));
      win.add(at(new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), glass), 0, 0, 0.112));
      win.add(at(box(0.14, 1.6, 0.06, 'white', 0.02), 0, 0, 0.14));
      win.add(at(box(1.6, 0.14, 0.06, 'white', 0.02), 0, 0, 0.14));
      win.add(at(box(2.3, 0.22, 0.5, 'snow', 0.05), 0, -1.1, 0.2)); // snow on the sill
      win.rotation.y = turn;
      g.add(at(win, x, y, z));
    };
    for (let x = doorX + 2.7; x <= w / 2 - 1.4; x += 2.7) windowAt(x, 3.2, d / 2 + 0.02, 0);
    windowAt(w / 2 + 0.02, 3.2, 0, Math.PI / 2);
    windowAt(-w / 2 - 0.02, 3.2, 0, -Math.PI / 2);

    // Roof: each step is a course of wall topped by a slab of snow one stud wider all round.
    let y = h, depth = d + 2;
    for (; depth > 1.2; depth -= 2, y += 0.8) {
      g.add(at(box(w, 0.8, Math.max(depth - 0.5, 0.6), p.wall, 0.04), 0, y + 0.4, 0));
      g.add(at(box(w + 1.2, 0.3, depth, 'snow', 0.08), 0, y + 0.95, 0));
      for (const s of depth > 2.5 ? [-1, 1] : [0]) g.add(at(studs(Math.round(w + 1), 1, 'snow'), 0, y + 1.1, s * (depth / 2 - 0.5)));
    }
    // Chimney, with a cap of snow.
    g.add(at(box(1.4, y - h + 1.6, 1.4, 'brick', 0.05), w / 2 - 1.7, h + (y - h + 1.6) / 2, -d / 4));
    g.add(at(box(1.8, 0.3, 1.8, 'snow', 0.08), w / 2 - 1.7, y + 1.75, -d / 4));
    // A lantern by the door lights the front of the house and the snow before it.
    g.add(at(box(0.5, 0.7, 0.5, 'black', 0.05), doorX + 1.35, 4.3, d / 2 + 0.3));
    const lantern = bulb(0.24, WARM);
    g.add(at(lantern, doorX + 1.35, 3.85, d / 2 + 0.3));
    // A string of lights along the front eave. With the lantern it lights the front of the
    // house and colours the snow before it.
    const eave = [lantern];
    for (let x = -w / 2; x <= w / 2 + 0.01; x += 1.4) {
      const light = halo(bulb(0.2, LIGHTS[Math.round(x / 1.4 + 20) % LIGHTS.length]), 2.8);
      twinkles.push(light);
      eave.push(light);
      g.add(at(light, x, h + 0.35, d / 2 + 1.05));
    }
    g.add(at(fairyLight(emitters, eave, 3.8, 28, 3), doorX / 2, h - 1.2, d / 2 + 3.2));
    return g;
  }

  // --- railway -------------------------------------------------------------------------------
  // A circle of track on the baseplate: sleepers lying on the studs, two rails on top.
  const RAIL_TOP = 0.72; // above the stud tops
  function railway(top) {
    const g = new THREE.Group();
    const [cx, cz] = Sc.TRACK.centre, R = Sc.TRACK.radius;
    const n = 96;
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(Sc.TRACK.width, 0.34, 1.3), L.mat('brown', 0.75), n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      sleepers.setMatrixAt(i, m4.makeRotationY(-a).setPosition(cx + R * Math.cos(a), top + 0.17, cz + R * Math.sin(a)));
    }
    sleepers.castShadow = true;
    sleepers.receiveShadow = true;
    g.add(sleepers);
    for (const r of [R - Sc.TRACK.gauge / 2, R + Sc.TRACK.gauge / 2]) {
      const rail = L.mesh(new THREE.TorusGeometry(r, 0.19, 5, 200).rotateX(Math.PI / 2), 'rail', 0.45);
      g.add(at(rail, cx, top + 0.34 + 0.19, cz));
    }
    return g;
  }

  // --- train ---------------------------------------------------------------------------------
  // Each car is built facing along +x with y = 0 at the top of the rails. userData.wheels
  // lists its wheels (with their radius) so they can be turned as it rolls.
  function wheelsOn(g, xs, r) {
    g.userData.wheels = g.userData.wheels || [];
    for (const x of xs)
      for (const s of [-1, 1]) {
        const wheel = new THREE.Group();
        wheel.add(L.cyl(r, 0.5, 'red', 'z', 20));
        wheel.add(at(L.cyl(r * 0.28, 0.56, 'black', 'z', 10), r * 0.55, 0, 0)); // so the turning shows
        g.add(at(wheel, x, r, s * 2.5));
        g.userData.wheels.push({ wheel, r });
      }
  }
  function litWindows(g, xs, y, halfWidth, size) {
    const glass = new THREE.MeshBasicMaterial({ color: WINDOW_GLOW });
    for (const x of xs)
      for (const s of [-1, 1]) {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), glass);
        pane.rotation.y = s > 0 ? 0 : Math.PI;
        g.add(at(pane, x, y, s * (halfWidth + 0.012)));
      }
  }
  const CARS = {
    engine() {
      const g = new THREE.Group();
      g.add(at(box(11, 0.8, 5.2, 'black', 0.06), 0, 2.2, 0));
      g.add(at(L.cyl(2.0, 6.4, 'green', 'x', 26), 1.7, 4.6, 0));        // boiler
      g.add(at(L.cyl(2.08, 0.5, 'black', 'x', 26), 4.9, 4.6, 0));       // smokebox
      g.add(at(L.cyl(2.06, 0.35, 'gold', 'x', 26), 0.2, 4.6, 0));
      g.add(at(L.cyl(0.62, 2.0, 'black', 'y', 16), 3.7, 7.3, 0));       // chimney
      g.add(at(L.cyl(0.86, 0.4, 'black', 'y', 16), 3.7, 8.3, 0));
      g.add(at(ball(0.75, 'gold', 0.3), 1.3, 6.7, 0));                   // dome
      g.add(at(box(3.6, 5.2, 5.6, 'red', 0.08), -3.6, 5.2, 0));         // cab
      litWindows(g, [-3.6], 6.3, 2.8, [1.7, 1.5]);
      g.add(at(box(4.4, 0.4, 6.2, 'snow', 0.1), -3.6, 8.0, 0));         // snow on the cab roof
      g.add(at(studs(4, 6, 'snow'), -3.6, 8.2, 0));
      g.add(at(L.cyl(0.22, 0.7, 'gold', 'y', 10), -2.6, 8.5, 1.2));     // whistle
      const plough = box(1.7, 1.3, 5.0, 'red', 0.06);                    // cowcatcher
      plough.rotation.z = 0.5;
      g.add(at(plough, 6.0, 1.5, 0));
      g.add(at(L.cyl(0.5, 0.5, 'black', 'x', 14), 5.0, 6.9, 0));
      g.add(at(bulb(0.42, 0xfff2b0), 5.3, 6.9, 0));                      // headlamp
      beam(g, [5.6, 6.9, 0], [32, 0, 0], 0xfff0c0, 1.3, 60, 0.5);        // its beam down the track
      g.add(at(glow(0xff9340, 0.9, 16), -3.6, 5.8, 0));                  // the firebox glowing in the cab
      wheelsOn(g, [2.7, 0, -2.7], Sc.TRAIN.driverRadius);
      g.userData.chimney = new THREE.Vector3(3.7, 8.7, 0);
      return g;
    },
    tender() {
      const g = new THREE.Group();
      g.add(at(box(7, 0.8, 5.2, 'black', 0.06), 0, 2.2, 0));
      g.add(at(box(6.4, 2.8, 5.4, 'green', 0.08), 0, 4.0, 0));
      for (let i = 0; i < 9; i++) g.add(at(ball(0.62, 'black', 0.6), (i % 3) * 1.7 - 1.7, 5.45 + (i % 2) * 0.12, ((i / 3) | 0) * 1.5 - 1.5));
      wheelsOn(g, [1.9, -1.9], 0.95);
      return g;
    },
    gifts() {
      const g = new THREE.Group();
      g.add(at(box(9, 0.8, 5.2, 'black', 0.06), 0, 2.2, 0));
      for (const s of [-1, 1]) g.add(at(box(9, 0.9, 0.4, 'red', 0.05), 0, 3.05, s * 2.4));
      for (const s of [-1, 1]) g.add(at(box(0.4, 0.9, 5.2, 'red', 0.05), s * 4.3, 3.05, 0));
      const cargo = [[-2.7, 'green', 'gold', 2.2], [0.1, 'blue', 'white', 1.6], [2.7, 'white', 'red', 2.0]];
      for (const [x, wrap, ribbon, size] of cargo) g.add(at(present({ size: [size, size * 0.8, size], wrap, ribbon, turn: x }), x, 2.6, 0));
      wheelsOn(g, [2.8, -2.8], 0.95);
      return g;
    },
    coach() {
      const g = new THREE.Group();
      g.add(at(box(11, 0.8, 5.2, 'black', 0.06), 0, 2.2, 0));
      g.add(at(box(10.4, 4.6, 5.6, 'red', 0.1), 0, 4.9, 0));
      g.add(at(box(10.45, 0.5, 5.65, 'gold', 0.05), 0, 3.5, 0));
      litWindows(g, [-3.6, -1.2, 1.2, 3.6], 5.6, 2.8, [1.5, 1.7]);
      g.add(at(glow(WARM, 0.7, 20), 0, 5.6, 0));                         // the lights inside
      g.add(at(box(11, 0.5, 6.1, 'snow', 0.2), 0, 7.45, 0));
      g.add(at(studs(10, 4, 'snow'), 0, 7.7, 0));
      wheelsOn(g, [3.4, -3.4], 0.95);
      return g;
    },
  };

  // The train runs round the loop; returns the group and a function to move it on.
  function train(top) {
    const g = new THREE.Group();
    const [cx, cz] = Sc.TRACK.centre, R = Sc.TRACK.radius;
    let behind = 0;
    const cars = Sc.TRAIN.cars.map((spec, i, all) => {
      if (i) behind += all[i - 1].length / 2 + Sc.TRAIN.gap + spec.length / 2;
      const car = CARS[spec.kind]();
      g.add(car);
      return { car, behind };
    });
    const engine = cars[0].car;

    // Smoke: a pool of puffs that rise from the chimney, swell and fade.
    const puffs = [];
    const puffGeometry = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(puffGeometry, new THREE.MeshBasicMaterial({ color: 0xf2f5f8, transparent: true, opacity: 0, depthWrite: false }));
      mesh.visible = false;
      g.add(mesh);
      puffs.push({ mesh, age: Infinity, vx: 0, vz: 0 });
    }
    let travelled = 0, sincePuff = 0, nextPuff = 0;
    const spot = new THREE.Vector3();
    // Let a puff go from a point on the engine; `spread` is how far it drifts sideways.
    function emit(from, spread) {
      const p = puffs[nextPuff++ % puffs.length];
      engine.updateMatrix();
      p.mesh.position.copy(spot.copy(from).applyMatrix4(engine.matrix));
      p.age = 0;
      p.vx = (Math.random() - 0.5) * spread;
      p.vz = (Math.random() - 0.5) * spread;
      p.mesh.visible = true;
    }
    // The whistle sits on the cab roof; when it blows, steam comes out in a burst.
    const whistleAt = new THREE.Vector3(-2.6, 8.6, 1.2);
    function whistle() {
      for (let i = 0; i < 4; i++) emit(whistleAt, 3.2);
    }

    function update(dt) {
      travelled += Sc.TRAIN.speed * dt;
      for (const { car, behind } of cars) {
        const a = (travelled - behind) / R;
        car.position.set(cx + R * Math.cos(a), top + RAIL_TOP, cz + R * Math.sin(a));
        car.rotation.y = -(a + Math.PI / 2);
        for (const { wheel, r } of car.userData.wheels) wheel.rotation.z = -travelled / r;
      }
      sincePuff += dt;
      if (sincePuff > 0.32) {
        sincePuff = 0;
        emit(engine.userData.chimney, 0.8);
      }
      for (const p of puffs) {
        if (p.age > 2.6) {
          p.mesh.visible = false;
          continue;
        }
        p.age += dt;
        const k = p.age / 2.6;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += (3.4 - 1.8 * k) * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.scale.setScalar(0.55 + 1.5 * k);
        p.mesh.material.opacity = 0.75 * (1 - k) * (1 - k);
      }
    }
    update(0);
    return {
      group: g, update, whistle,
      get travelled() { return travelled; },
      // Where the engine is, in the scene.
      position: (target) => target.copy(engine.position),
    };
  }

  // --- mountains -----------------------------------------------------------------------------
  // Every column is one tall box; the nearer ones get their studs. All in two draw calls.
  function mountainRange(floor) {
    const g = new THREE.Group();
    const range = Sc.mountains();
    const [cx, cz] = Sc.TRACK.centre;
    const material = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMapIntensity: L.SHEEN });
    const rock = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, range.columns.length);
    const near = range.columns.filter((c) => Math.hypot(c.x - cx, c.z - cz) < 100);
    const perColumn = range.column * range.column;
    studGeometry = studGeometry || new THREE.CylinderGeometry(0.3, 0.3, 0.21, 8).translate(0, 0.105, 0);
    const knobs = new THREE.InstancedMesh(studGeometry, material, near.length * perColumn);
    const m4 = new THREE.Matrix4(), colour = new THREE.Color();
    const tint = (c) => colour.setHex(c.snow ? 0xf1f5f9 : c.shade > 0.5 ? 0x7d858c : 0x676e75);
    range.columns.forEach((c, i) => {
      rock.setMatrixAt(i, m4.makeScale(range.column, c.h, range.column).setPosition(c.x, floor + c.h / 2, c.z));
      rock.setColorAt(i, tint(c));
    });
    near.forEach((c, i) => {
      tint(c);
      for (let k = 0; k < perColumn; k++) {
        const x = c.x - range.column / 2 + 0.5 + (k % range.column), z = c.z - range.column / 2 + 0.5 + ((k / range.column) | 0);
        knobs.setMatrixAt(i * perColumn + k, m4.makeTranslation(x, floor + c.h, z));
        knobs.setColorAt(i * perColumn + k, colour);
      }
    });
    g.add(rock, knobs);
    return g;
  }

  // --- sky -----------------------------------------------------------------------------------
  function sky() {
    const g = new THREE.Group();
    const moon = new THREE.Mesh(new THREE.SphereGeometry(11, 28, 20), new THREE.MeshBasicMaterial({ color: 0xfff4cf, fog: false }));
    g.add(at(moon, -96, 84, -200));
    // Moonlight: faint and blue, from where the moon is.
    const moonlight = new THREE.DirectionalLight(0x9fb4e6, 0.12);
    g.add(at(moonlight, -96, 84, -200));
    const N = 420, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      // a point on the upper part of a big dome, the same every time
      const u = (Math.sin(i * 12.9898) * 43758.5453) % 1, v = (Math.sin(i * 78.233) * 12543.123) % 1;
      const a = Math.abs(u) * Math.PI * 2, up = 0.12 + 0.88 * Math.abs(v);
      const flat = Math.sqrt(1 - up * up);
      pos[i * 3] = 285 * flat * Math.cos(a);
      pos[i * 3 + 1] = 285 * up;
      pos[i * 3 + 2] = 285 * flat * Math.sin(a);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
    stars.frustumCulled = false;
    g.add(stars);
    return g;
  }

  // --- putting it together -----------------------------------------------------------------------
  // `ground` is the height the robot's feet stand at.
  function build(ground) {
    const group = new THREE.Group();
    const twinkles = [], emitters = [];
    const floor = ground - 0.21; // the baseplate's surface, between the studs
    group.add(baseplate(ground));
    group.add(railway(ground));
    const locomotive = train(ground);
    group.add(locomotive.group);
    group.add(mountainRange(ground - 0.42));
    group.add(sky());

    const heights = {};
    const figures = [];
    const plate = Sc.BASEPLATE;
    for (const p of Sc.PROPS) {
      // Things beyond the edge of the baseplate stand on the snow, a little lower.
      const onPlate = p.at[0] > plate.min[0] && p.at[0] < plate.max[0] && p.at[1] > plate.min[1] && p.at[1] < plate.max[1];
      let obj, y = onPlate ? floor : ground - 0.42;
      if (p.kind === 'tree') obj = tree(twinkles, emitters);
      else if (p.kind === 'snowman') obj = snowman();
      else if (p.kind === 'house') obj = house(p, twinkles, emitters);
      else if (p.kind === 'fir') obj = fir(p.size);
      else if (p.kind === 'lamp') obj = lampPost();
      else if (p.kind === 'flood') obj = floodlight([-p.at[0], 3.6 - floor, -p.at[1]]);
      else if (p.kind === 'present') {
        obj = present(p);
        if (p.on) y += heights[p.on];
        heights[p.id] = p.size[1];
      } else if (p.kind === 'minifig') {
        obj = minifig(Sc.LOOKS[p.who]);
        figures.push({ who: p.who, pose: Sc.LOOKS[p.who].pose, at: p.at, facing: p.facing, holds: p.holds, obj, y, phase: figures.length * 1.7 });
      }
      obj.position.set(p.at[0], y, p.at[1]);
      if (p.facing !== undefined) obj.rotation.y = p.facing;
      group.add(obj);
    }
    // The child is carrying a present.
    const child = figures.find((f) => f.who === 'child');
    child.obj.add(at(present({ size: [1.9, 0.9, 0.9], wrap: 'gold', ribbon: 'red' }), 0, 2.45, 1.25));
    // Those who hold hands each reach out the arm on the other's side (`hand` is which of
    // the two arms that is), and they move together.
    for (const f of figures.filter((g) => g.holds)) {
      const other = figures.find((g) => g.who === f.holds);
      const across = (other.at[0] - f.at[0]) * Math.cos(f.facing) - (other.at[1] - f.at[1]) * Math.sin(f.facing);
      f.hand = across > 0 ? 0 : 1;
      other.hand = 1 - f.hand;
      other.phase = f.phase;
    }

    group.add(garland(twinkles, emitters));
    group.add(workLamps());
    const snow = snowfall(floor);
    group.add(snow.points);

    const HOLD = 0.5; // how far out a held hand is: at this angle two hands meet 3.2 studs apart
    let cheerUntil = -1;
    const dim = new THREE.Color(), mix = new THREE.Color();
    function update(dt, t) {
      snow.update(dt, t);
      locomotive.update(dt);
      twinkles.forEach((light, i) => {
        const on = 0.55 + 0.45 * Math.sin(t * 3.1 + i * 2.4);
        light.userData.on = on;
        light.material.color.copy(dim.copy(light.userData.glow).multiplyScalar(0.35 + 0.65 * on));
        // the halo comes and goes more than the bulb itself does
        light.userData.halo.material.color.copy(dim.copy(light.userData.glow).multiplyScalar(light.userData.haloStrength * (0.2 + 0.8 * on)));
      });
      for (const e of emitters) {
        let weights = 0, level = 0;
        mix.setRGB(0, 0, 0);
        for (const b of e.bulbs) {
          const w = Math.pow(b.userData.on, e.vivid);
          mix.add(dim.copy(b.userData.glow).multiplyScalar(w));
          weights += w;
          level += b.userData.on / e.bulbs.length;
        }
        e.light.color.copy(mix.multiplyScalar(level / weights));
      }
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
          } else if (f.who === 'child') {
            right.rotation.set(-1.15, 0, -0.12); // holding the present
            left.rotation.set(-1.15, 0, 0.12);
          } else if (f.pose === 'point') {
            right.rotation.set(-1.35 + s * 0.05, 0, 0); // pointing at the robot
            left.rotation.set(0, 0, 0);
          } else if (f.pose === 'clap') {
            const apart = 0.12 + 0.2 * (0.5 + 0.5 * s);
            right.rotation.set(-1.1, 0, -apart);
            left.rotation.set(-1.1, 0, apart);
          } else {
            right.rotation.set(s * 0.06, 0, 0); // arms at their sides
            left.rotation.set(-s * 0.06, 0, 0);
          }
        }
        // a hand that is being held stays where it is, whatever the other arm is doing
        if (f.hand !== undefined) f.obj.userData.arms[f.hand].rotation.set(0, 0, f.hand ? -HOLD : HOLD);
        f.obj.userData.head.rotation.y = Math.sin(t * 0.7 + f.phase) * 0.18;
      }
    }

    // Everyone celebrates for a few seconds.
    let now = 0;
    return {
      group,
      train: locomotive,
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
