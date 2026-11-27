// A picture for each face of the cube: a pair of lovebirds (genus Agapornis) on a branch,
// each face a different variety with a different companion motif, drawn over the face's
// own colour so the cube still reads as a normal cube.
//
// The picture is three tiles by three, one tile per sticker. The solver puts every edge and
// corner piece back in its own place, but it does not control which way a centre piece ends
// up turned, so the middle tile only ever holds a motif that looks the same after any
// quarter turn. That way the picture always comes back whole.
//
// When the cube is completed the pair come together: they hop along the branch until their
// beaks touch in the middle and a heart pops up between them. By then the page has turned
// each middle sticker to line up with the rest of its face (see main.js).
(function (root) {
  'use strict';
  const THREE = root.THREE;
  const INK = '#1d1d1f';

  // Colourings follow real birds: Fischer's, the blue and violet forms of the masked
  // lovebird, the yellow (lutino) and turquoise forms of the rosy-faced, and the masked.
  const FACES = {
    U: { name: "Fischer's lovebird", motif: 'hearts', accent: '#e8324a', accent2: '#ff8fa3', leaf: '#3c9a45',
      bird: { body: '#4caf50', wing: '#2e7d32', tail: '#2e7d32', head: '#f4511e', collar: '#fdd835', chest: '#c0ca33', beak: '#e53935' } },
    D: { name: 'blue masked lovebird', motif: 'nest', accent: '#7b4a21', accent2: '#f7f3e8', leaf: '#3c9a45',
      bird: { body: '#1e88e5', wing: '#1565c0', tail: '#0d47a1', head: '#26262b', collar: '#fafafa', chest: '#e3f2fd', beak: '#f8bbd0' } },
    F: { name: 'lutino rosy-faced lovebird', motif: 'flowers', accent: '#ffffff', accent2: '#ff80ab', leaf: '#c5e86c',
      bird: { body: '#ffe14d', wing: '#fbc02d', tail: '#f9a825', head: '#ff5a36', chest: '#fff59d', beak: '#f3d9a4' } },
    B: { name: 'masked lovebird', motif: 'berries', accent: '#e53935', accent2: '#ffcdd2', leaf: '#8bd45a',
      bird: { body: '#66bb6a', wing: '#388e3c', tail: '#2e7d32', head: '#2b2118', collar: '#fdd835', chest: '#fdd835', beak: '#e53935' } },
    R: { name: 'turquoise rosy-faced lovebird', motif: 'stars', kiss: '#ffd6de', accent: '#ffe14d', accent2: '#fff8e1', leaf: '#9be07f',
      bird: { body: '#26c6da', wing: '#00838f', tail: '#006978', head: '#fff3e0', chest: '#b2ebf2', beak: '#f3d9a4' } },
    L: { name: 'violet masked lovebird', motif: 'notes', accent: '#1d1d1f', accent2: '#ffffff', leaf: '#2e7d32',
      bird: { body: '#7e57c2', wing: '#512da8', tail: '#311b92', head: '#26262b', collar: '#fafafa', chest: '#ede7f6', beak: '#ef9a9a' } },
  };

  // --- small drawing kit: everything is drawn in tile units -----------------------------------
  function paint(ctx, fill, width) {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = width === undefined ? 0.02 : width;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  function ellipse(ctx, x, y, rx, ry, turn, fill, width) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, turn || 0, 0, Math.PI * 2);
    paint(ctx, fill, width);
  }
  // Draw something of unit size at a place, size and turn.
  function put(ctx, x, y, size, turn, draw) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn || 0);
    ctx.scale(size, size);
    draw();
    ctx.restore();
  }
  // Draw the same thing four times, a quarter turn apart: the result is unchanged by a
  // quarter turn, which is what the middle tile needs.
  function fourfold(ctx, draw) {
    for (let k = 0; k < 4; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 2);
      draw();
      ctx.restore();
    }
  }

  // --- the companion motifs, each about one unit across ---------------------------------------
  const MOTIFS = {
    hearts: {
      one(ctx, f) {
        ctx.beginPath();
        ctx.moveTo(0, 0.42);
        ctx.bezierCurveTo(-0.62, -0.02, -0.36, -0.56, 0, -0.2);
        ctx.bezierCurveTo(0.36, -0.56, 0.62, -0.02, 0, 0.42);
        paint(ctx, f.accent, 0.06);
      },
      centre(ctx, f) {
        fourfold(ctx, () => put(ctx, 0, -0.2, 0.26, 0, () => MOTIFS.hearts.one(ctx, f)));
        ellipse(ctx, 0, 0, 0.05, 0.05, 0, f.accent2, 0.012);
      },
    },
    flowers: {
      one(ctx, f) {
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
          ellipse(ctx, Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.2, 0.2, 0, k % 2 ? f.accent : f.accent2, 0.05);
        }
        ellipse(ctx, 0, 0, 0.16, 0.16, 0, '#ffca28', 0.05);
      },
      centre(ctx, f) {
        ctx.save();
        ctx.rotate(Math.PI / 4);
        fourfold(ctx, () => ellipse(ctx, 0, -0.21, 0.085, 0.16, 0, f.accent2, 0.014));
        ctx.restore();
        fourfold(ctx, () => ellipse(ctx, 0, -0.22, 0.095, 0.17, 0, f.accent, 0.014));
        ellipse(ctx, 0, 0, 0.09, 0.09, 0, '#ffca28', 0.014);
      },
    },
    stars: {
      shape(ctx, points, inner) {
        ctx.beginPath();
        for (let k = 0; k < points * 2; k++) {
          const a = (k * Math.PI) / points - Math.PI / 2, r = k % 2 ? inner : 0.5;
          if (k) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
      },
      one(ctx, f) {
        MOTIFS.stars.shape(ctx, 5, 0.21);
        paint(ctx, f.accent, 0.06);
      },
      centre(ctx, f) {
        put(ctx, 0, 0, 0.62, Math.PI / 4, () => {
          MOTIFS.stars.shape(ctx, 4, 0.2);
          paint(ctx, f.accent2, 0.03);
        });
        put(ctx, 0, 0, 0.78, 0, () => {
          MOTIFS.stars.shape(ctx, 4, 0.17);
          paint(ctx, f.accent, 0.03);
        });
      },
    },
    berries: {
      berry(ctx, f, x, y, r) {
        ellipse(ctx, x, y, r, r, 0, f.accent, 0.05);
        ctx.beginPath();
        ctx.ellipse(x - r * 0.3, y - r * 0.3, r * 0.25, r * 0.18, -0.6, 0, Math.PI * 2);
        ctx.fillStyle = f.accent2;
        ctx.fill();
      },
      one(ctx, f) {
        ctx.beginPath();
        ctx.moveTo(-0.2, 0.12);
        ctx.quadraticCurveTo(-0.05, -0.25, 0.08, -0.42);
        ctx.quadraticCurveTo(0.2, -0.2, 0.22, 0.16);
        ctx.lineWidth = 0.05;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ellipse(ctx, 0.26, -0.4, 0.2, 0.09, -0.5, f.leaf, 0.04);
        MOTIFS.berries.berry(ctx, f, -0.2, 0.22, 0.2);
        MOTIFS.berries.berry(ctx, f, 0.22, 0.26, 0.2);
      },
      centre(ctx, f) {
        ctx.save();
        ctx.rotate(Math.PI / 4);
        fourfold(ctx, () => ellipse(ctx, 0, -0.24, 0.07, 0.14, 0, f.leaf, 0.014));
        ctx.restore();
        fourfold(ctx, () => MOTIFS.berries.berry(ctx, f, 0, -0.19, 0.105));
        ellipse(ctx, 0, 0, 0.05, 0.05, 0, f.leaf, 0.012);
      },
    },
    notes: {
      one(ctx, f) {
        ctx.beginPath();
        ctx.moveTo(0.03, 0.24);
        ctx.lineTo(0.03, -0.42);
        ctx.quadraticCurveTo(0.3, -0.36, 0.3, -0.08);
        ctx.lineWidth = 0.08;
        ctx.lineCap = 'round';
        ctx.strokeStyle = f.accent;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(-0.12, 0.27, 0.19, 0.14, -0.35, 0, Math.PI * 2);
        ctx.fillStyle = f.accent;
        ctx.fill();
      },
      centre(ctx, f) {
        fourfold(ctx, () => put(ctx, 0.04, -0.2, 0.3, 0, () => MOTIFS.notes.one(ctx, f)));
        ellipse(ctx, 0, 0, 0.045, 0.045, 0, f.accent2, 0.012);
      },
    },
    nest: {
      one(ctx, f) {
        ellipse(ctx, 0, 0, 0.26, 0.36, 0, f.accent2, 0.05);
        ctx.fillStyle = f.accent;
        for (const [x, y] of [[-0.08, -0.12], [0.1, 0.02], [-0.04, 0.16], [0.08, -0.2]]) {
          ctx.beginPath();
          ctx.arc(x, y, 0.035, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      centre(ctx, f) {
        ellipse(ctx, 0, 0, 0.38, 0.38, 0, f.accent, 0.014);
        ellipse(ctx, 0, 0, 0.28, 0.28, 0, '#5a3516', 0.014);
        ctx.strokeStyle = '#a9743a';
        ctx.lineWidth = 0.012;
        for (let k = 0; k < 12; k++) {
          const a = (k * Math.PI) / 6;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 0.29, Math.sin(a) * 0.29);
          ctx.lineTo(Math.cos(a + 0.25) * 0.37, Math.sin(a + 0.25) * 0.37);
          ctx.stroke();
        }
        fourfold(ctx, () => put(ctx, 0, -0.125, 0.3, 0, () => MOTIFS.nest.one(ctx, f)));
      },
    },
  };

  // --- one lovebird: sits in the left column facing right; mirrored for its partner ------------
  // `shift` moves it along the branch towards the middle, `hop` lifts it off the branch.
  function bird(ctx, b, shift, hop) {
    ctx.save();
    ctx.translate(-0.03 + shift, -hop);
    ctx.lineJoin = 'round';
    // tail
    ctx.beginPath();
    ctx.moveTo(0.36, 2.2);
    ctx.lineTo(0.11, 2.8);
    ctx.lineTo(0.31, 2.75);
    ctx.lineTo(0.52, 2.3);
    ctx.closePath();
    paint(ctx, b.tail);
    // legs, down to the branch
    ctx.strokeStyle = '#6b5a4a';
    ctx.lineWidth = 0.035;
    ctx.lineCap = 'round';
    for (const x of [0.5, 0.61]) {
      ctx.beginPath();
      ctx.moveTo(x, 2.3);
      ctx.lineTo(x + 0.01, 2.62);
      ctx.stroke();
    }
    ellipse(ctx, 0.5, 1.93, 0.29, 0.44, -0.22, b.body);
    // chest, without an outline so it reads as colouring
    ctx.beginPath();
    ctx.ellipse(0.63, 1.8, 0.14, 0.24, -0.2, 0, Math.PI * 2);
    ctx.fillStyle = b.chest;
    ctx.fill();
    ellipse(ctx, 0.39, 2.02, 0.16, 0.3, -0.42, b.wing);
    if (b.collar) ellipse(ctx, 0.6, 1.63, 0.25, 0.11, -0.25, b.collar);
    ellipse(ctx, 0.64, 1.42, 0.235, 0.235, 0, b.head);
    // hooked beak
    ctx.beginPath();
    ctx.moveTo(0.83, 1.33);
    ctx.quadraticCurveTo(0.955, 1.36, 0.915, 1.52);
    ctx.quadraticCurveTo(0.87, 1.5, 0.83, 1.5);
    ctx.closePath();
    paint(ctx, b.beak);
    // the white eye ring is a mark of the group
    ellipse(ctx, 0.7, 1.37, 0.066, 0.066, 0, '#ffffff', 0.014);
    ctx.beginPath();
    ctx.arc(0.705, 1.372, 0.036, 0, Math.PI * 2);
    ctx.fillStyle = '#111';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.716, 1.36, 0.011, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
  }

  // The whole 3 x 3 picture for one face, drawn on a context scaled so one tile is one unit.
  // `together` runs from 0 (the pair sit apart) to 1 (beak to beak in the middle).
  function drawFace(ctx, face, background, together) {
    const f = FACES[face], motif = MOTIFS[f.motif];
    const t = Math.max(0, Math.min(1, together || 0));
    const eased = t * t * (3 - 2 * t);
    const fade = 1 - Math.min(1, t * 1.7); // the things in the middle make way
    ctx.globalAlpha = 1;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 3, 3);

    // top row: the motif, large in the middle and small either side
    put(ctx, 1.5, 0.52, 0.56, 0, () => motif.one(ctx, f));
    put(ctx, 0.5, 0.58, 0.36, -0.25, () => motif.one(ctx, f));
    put(ctx, 2.5, 0.58, 0.36, 0.25, () => motif.one(ctx, f));

    // the branch, with leaves and one more motif above it
    ctx.beginPath();
    ctx.moveTo(0.06, 2.63);
    ctx.quadraticCurveTo(1.5, 2.76, 2.94, 2.63);
    ctx.lineWidth = 0.12;
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = 0.085;
    ctx.strokeStyle = '#7a4b22';
    ctx.stroke();
    ellipse(ctx, 1.3, 2.56, 0.15, 0.065, -0.5, f.leaf);
    ellipse(ctx, 1.72, 2.57, 0.15, 0.065, 0.5, f.leaf);

    // the middle tile, and one more motif above the branch
    ctx.globalAlpha = fade;
    put(ctx, 1.5, 2.26, 0.3, 0, () => motif.one(ctx, f));
    put(ctx, 1.5, 1.5, 1, 0, () => motif.centre(ctx, f));
    ctx.globalAlpha = 1;

    // the pair, facing each other: three hops bring them beak to beak
    const shift = eased * 0.575, hop = 0.07 * Math.abs(Math.sin(t * Math.PI * 3));
    bird(ctx, f.bird, shift, hop);
    ctx.save();
    ctx.translate(3, 0);
    ctx.scale(-1, 1);
    bird(ctx, f.bird, shift, hop);
    ctx.restore();

    // a heart pops up over their beaks as they meet
    if (t > 0.72) {
      const k = (t - 0.72) / 0.28;
      const pop = k < 0.7 ? (k / 0.7) * 1.25 : 1.25 - (0.25 * (k - 0.7)) / 0.3;
      put(ctx, 1.5, 1.19, 0.26 * pop, 0, () => MOTIFS.hearts.one(ctx, { accent: f.kiss || '#e8324a' }));
    }
  }

  // The picture as a texture. `background` is a CSS colour; `tile` is the size of one tile
  // in pixels.
  function canvasFor(face, background, tile, together) {
    const size = (tile || 192) * 3;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.scale(size / 3, size / 3);
    drawFace(ctx, face, background, together);
    return canvas;
  }
  // The picture as a texture, with draw(together) to redraw it as the pair move.
  function picture(face, background, renderer) {
    const canvas = canvasFor(face, background);
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.encoding = THREE.sRGBEncoding;
    if (renderer) texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return {
      texture,
      draw(together) {
        drawFace(ctx, face, background, together);
        texture.needsUpdate = true;
      },
    };
  }

  root.RC = root.RC || {};
  root.RC.lovebirds = { FACES, canvasFor, picture };
})(window);
