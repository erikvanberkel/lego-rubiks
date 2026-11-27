// The robot as a kit of parts on a one-stud grid, and the rules that make it buildable.
//
// Every part is described by the grid cells it fills and which way the hole in each cell
// points. From that, validate() works out where pins go and checks what a builder would:
//   - no two parts fill the same cell, and nothing collides as the robot moves
//   - a pin only ever sits in two (or three) holes that are lined up and side by side
//   - every part is attached to the rest by pins or axles; nothing floats
//   - axles run through holes and free space, never through solid plastic
//   - beams and axles only come in the lengths LEGO makes
// The 3D view (robot.js) draws exactly this data, so what is on screen is what was checked.
//
// Parts used, with the LEGO design they stand for:
//   beam        Technic liftarm 1 x n, a pin hole in every cell
//   ell         Technic liftarm 3 x 5 L-shape (32526)
//   connector   Technic pin connector perpendicular 3L with 4 pins (48989): pins on both
//               sides at the two ends, a pin hole at right angles through the middle
//   hubPin      Technic pin connector hub with 1 pin (15100): a pin with a hole across it
//   pins        friction pin 2L (2780, black) and 3L (6558, blue); a 3L pin standing in a
//               hole with two studs showing is used as a guide post
//   axle, bush, gear (8 and 24 tooth), wheel
//
// ASSUMED, because I could not find published drawings: the size of the angular motors
// (modelled as 3 x 3 x 6) and where their mounting holes are, the hole positions on the gear
// racks, hub and colour sensor. The construction rules above do not depend on those, but the
// exact spot where each of them is pinned on might need to move on a real build.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).build = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DIRS = {
    '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1],
    x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1],
  };
  const vec = (d) => (typeof d === 'string' ? DIRS[d] : d);
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const axisOf = (v) => (v[0] ? 'x' : v[1] ? 'y' : 'z');
  const AX = { x: 0, y: 1, z: 2 };
  const key = (p) => p[0] + ',' + p[1] + ',' + p[2];

  const BEAM_LENGTHS = [2, 3, 4, 5, 7, 9, 11, 13, 15];
  const AXLE_LENGTHS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 16, 32];

  // --- describing a model -----------------------------------------------------------------
  class Model {
    constructor() {
      this.asms = {};
      this.parts = [];
      this.axles = [];
      this.posts = [];
      this.slides = [];
    }

    // An assembly is a group of parts that move as one rigid body.
    //   origin  where its grid sits in the world when the robot is at rest
    //   parent  the assembly it is carried by
    //   move    pose => extra offset, for assemblies that slide
    //   pivot, axis   for assemblies that turn
    asm(name, def) {
      this.asms[name] = Object.assign({ name, origin: [0, 0, 0], parent: null }, def);
      return this;
    }

    _part(kind, asm, color, cells, meta, shapes) {
      const part = { id: kind + this.parts.length, kind, asm, color, cells, meta: meta || {}, shapes: shapes || [] };
      this.parts.push(part);
      return part;
    }

    beam(asm, n, at, dir, hole, color) {
      const d = vec(dir);
      const cells = [];
      for (let i = 0; i < n; i++) cells.push({ p: add(at, scale(d, i)), hole, htype: 'pin' });
      return this._part('beam', asm, color || 'lightGrey', cells, { n, at, dir: d, hole });
    }

    // 3 x 5 L: five cells from the corner along `long`, two more along `short`.
    ell(asm, corner, long, short, hole, color) {
      const l = vec(long), s = vec(short);
      const cells = [];
      for (let i = 0; i < 5; i++) cells.push({ p: add(corner, scale(l, i)), hole, htype: 'pin' });
      for (let i = 1; i < 3; i++) cells.push({ p: add(corner, scale(s, i)), hole, htype: 'pin' });
      return this._part('ell', asm, color || 'lightGrey', cells, { corner, long: l, short: s, hole });
    }

    // Three cells along `len`. Pins stick out both ways along `pin` from the two end cells;
    // the middle cell has a hole at right angles to both.
    connector(asm, at, len, pin, color) {
      const l = vec(len), p = vec(pin);
      const hole = axisOf(cross(l, p));
      const cells = [0, 1, 2].map((i) => ({ p: add(at, scale(l, i)), hole: i === 1 ? hole : null, htype: 'pin' }));
      const pins = [];
      for (const i of [0, 2]) for (const s of [1, -1]) pins.push({ from: cells[i].p, to: add(cells[i].p, scale(p, s)), axis: axisOf(p) });
      return this._part('connector', asm, color || 'darkGrey', cells, { at, len: l, pin: p, hole, pins });
    }

    // One cell with a hole along `hole`, and a pin sticking out along `pin`.
    hubPin(asm, at, pin, hole) {
      const p = vec(pin);
      const pins = [{ from: at, to: add(at, p), axis: axisOf(p) }];
      return this._part('hubPin', asm, 'black', [{ p: at, hole, htype: 'pin' }], { at, pin: p, hole, pins });
    }

    // Gear rack: a beam with teeth on one side.
    rack(asm, n, at, dir, hole, teeth) {
      const d = vec(dir);
      const cells = [];
      for (let i = 0; i < n; i++) cells.push({ p: add(at, scale(d, i)), hole, htype: 'pin' });
      return this._part('rack', asm, 'darkGrey', cells, { n, at, dir: d, hole, teeth: vec(teeth) });
    }

    // A solid box of cells (hub, sensor) with pin holes where listed.
    block(asm, kind, min, max, holes, color) {
      const at = {};
      for (const h of holes) at[key(h.p)] = h.axis;
      const cells = [];
      for (let x = min[0]; x <= max[0]; x++)
        for (let y = min[1]; y <= max[1]; y++)
          for (let z = min[2]; z <= max[2]; z++) cells.push({ p: [x, y, z], hole: at[key([x, y, z])] || null, htype: 'pin' });
      return this._part(kind, asm, color, cells, { min, max });
    }

    // Angular motor, 3 thick x 3 wide x 6 long. `face` is the cell at the centre of the
    // turning disc, `axis` points out of that face, `len` points from the disc end towards
    // the far end. The housing goes in `asm`; the turning part (disc and through-shaft) goes
    // in `rotorAsm`. See the note on assumed hole positions at the top of this file.
    motor(name, asm, rotorAsm, face, axis, len) {
      const a = vec(axis), l = vec(len), w = cross(a, l);
      const along = axisOf(a), across = axisOf(w);
      const stator = [], rotor = [];
      for (let t = 0; t < 3; t++)
        for (let li = 0; li < 6; li++)
          for (let wi = -1; wi <= 1; wi++) {
            const p = add(add(add(face, scale(a, -t)), scale(l, li - 1)), scale(w, wi));
            const onAxis = li === 1 && wi === 0;
            const onDisc = t === 0 && ((wi === 0 && (li === 0 || li === 2)) || (li === 1 && wi !== 0));
            if (onAxis) rotor.push({ p, hole: along, htype: 'axle' });
            else if (onDisc) rotor.push({ p, hole: along, htype: 'pin' });
            else {
              let hole = null;
              if (t === 1 && (li === 3 || li === 5)) hole = across;              // through the sides
              else if (wi !== 0 && (li === 0 || li === 2)) hole = along;          // corners by the disc
              else if (wi !== 0 && (li === 3 || li === 5) && t !== 1) hole = along; // far end, both faces
              stator.push({ p, hole, htype: 'pin' });
            }
          }
      const meta = { name, face, axis: a, len: l, wid: w };
      this._part('motor', asm, 'white', stator, meta);
      this._part('rotor', rotorAsm, 'azure', rotor, meta);
      return this;
    }

    axle(asm, at, dir, len) {
      const d = vec(dir);
      const cells = [];
      for (let i = 0; i < len; i++) cells.push(add(at, scale(d, i)));
      const part = this._part('axle', asm, 'black', [], { at, dir: d, len, axis: axisOf(d), cells });
      this.axles.push(part);
      return part;
    }

    _onAxle(kind, asm, at, axis, r, color, meta) {
      const shape = { type: 'cyl', c: at, axis, r, half: 0.47 };
      return this._part(kind, asm, color, [], Object.assign({ at, axis }, meta), [shape]);
    }
    gear(asm, at, axis, teeth) {
      return this._onAxle('gear', asm, at, axis, teeth / 16, teeth === 8 ? 'black' : 'darkGrey', { teeth });
    }
    bush(asm, at, axis) {
      return this._onAxle('bush', asm, at, axis, 0.42, 'lightGrey');
    }
    wheel(asm, at, axis) {
      return this._onAxle('wheel', asm, at, axis, 1.1, 'rubber');
    }

    // A 3L pin standing in a hole: one stud in, two showing.
    post(asm, at, dir) {
      const d = vec(dir);
      const out = [add(at, d), add(at, scale(d, 2))];
      const shape = { type: 'cyl', c: add(at, scale(d, 1.5)), axis: axisOf(d), r: 0.3, half: 1 };
      const part = this._part('post', asm, 'blue', [], { at, dir: d, axis: axisOf(d), out }, [shape]);
      this.posts.push(part);
      return part;
    }

    // Declare that `child` slides along `parent` (checked: they must actually touch).
    slide(child, parent) {
      this.slides.push({ child, parent });
      return this;
    }
  }

  // --- geometry helpers for the checks --------------------------------------------------------
  const EPS = 0.03; // parts may touch; they overlap only if they intrude by more than this

  function offsetOf(model, asmName, pose) {
    const asm = model.asms[asmName];
    const move = asm.move ? asm.move(pose) : [0, 0, 0];
    const base = asm.parent ? offsetOf(model, asm.parent, pose) : [0, 0, 0];
    // A child's origin is given in world terms at rest, so only the moves accumulate.
    return add(move, asm.parent ? sub(base, model.asms[asm.parent].origin) : [0, 0, 0]).map((v, i) => v + asm.origin[i]);
  }
  function sub(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  // Each part as a list of boxes and cylinders in world coordinates.
  function solidsOf(part, off) {
    const out = part.cells.map((c) => ({
      type: 'box', min: [0, 1, 2].map((i) => c.p[i] + off[i] - 0.5), max: [0, 1, 2].map((i) => c.p[i] + off[i] + 0.5),
    }));
    for (const s of part.shapes) out.push({ type: 'cyl', c: add(s.c, off), axis: s.axis, r: s.r, half: s.half });
    return out;
  }
  const boundsOf = (s) => {
    if (s.type === 'box') return s;
    const min = [], max = [];
    for (let i = 0; i < 3; i++) {
      const e = i === AX[s.axis] ? s.half : s.r;
      min.push(s.c[i] - e);
      max.push(s.c[i] + e);
    }
    return { min, max };
  };
  function boxesOverlap(a, b) {
    for (let i = 0; i < 3; i++) if (a.max[i] - EPS <= b.min[i] || b.max[i] - EPS <= a.min[i]) return false;
    return true;
  }
  function overlap(a, b) {
    if (!boxesOverlap(boundsOf(a), boundsOf(b))) return false;
    if (a.type === 'box' && b.type === 'box') return true;
    if (a.type === 'cyl' && b.type === 'cyl') {
      if (a.axis !== b.axis) {
        // Crossed cylinders: treat the thinner one as its box, which is close enough for a
        // pin or post against something much bigger.
        const thin = a.r < b.r ? a : b, fat = a.r < b.r ? b : a;
        return overlap(Object.assign({ type: 'box' }, boundsOf(thin)), fat);
      }
      const [u, v] = [0, 1, 2].filter((i) => i !== AX[a.axis]);
      return Math.hypot(a.c[u] - b.c[u], a.c[v] - b.c[v]) < a.r + b.r - EPS;
    }
    const cyl = a.type === 'cyl' ? a : b, box = a.type === 'cyl' ? b : a;
    const [u, v] = [0, 1, 2].filter((i) => i !== AX[cyl.axis]);
    const du = Math.max(box.min[u] - cyl.c[u], 0, cyl.c[u] - box.max[u]);
    const dv = Math.max(box.min[v] - cyl.c[v], 0, cyl.c[v] - box.max[v]);
    return Math.hypot(du, dv) < cyl.r - EPS;
  }
  // Two boxes resting face to face: a hair's gap along one axis, a real overlap in the others.
  function touching(a, b) {
    let gaps = 0;
    for (let i = 0; i < 3; i++) {
      const gap = Math.max(a.min[i] - b.max[i], b.min[i] - a.max[i]);
      if (gap > 0.11) return false;
      if (gap > -EPS) gaps++;
      else if (Math.min(a.max[i], b.max[i]) - Math.max(a.min[i], b.min[i]) < 0.4) return false;
    }
    return gaps === 1;
  }

  // --- the checks -------------------------------------------------------------------------------
  const REST = { name: 'rest', lift: 0, open: 0 };

  function validate(model, opts) {
    const errors = [], stubs = [], pins = [];
    const poses = (opts && opts.poses) || [REST];
    const latticeOf = (asm) => model.asms[asm].origin.join(',');
    const where = (asm, p) => asm + ' [' + p.join(', ') + ']';

    // 1. Sizes.
    for (const part of model.parts) {
      if (part.kind === 'beam' && !BEAM_LENGTHS.includes(part.meta.n)) errors.push('There is no 1 x ' + part.meta.n + ' beam (' + where(part.asm, part.meta.at) + ')');
      if (part.kind === 'axle' && !AXLE_LENGTHS.includes(part.meta.len)) errors.push('There is no axle of length ' + part.meta.len + ' (' + where(part.asm, part.meta.at) + ')');
    }

    // 2. Who fills which cell. Assemblies whose grids coincide at rest share one map.
    const grids = {};
    for (const part of model.parts) {
      const grid = grids[latticeOf(part.asm)] || (grids[latticeOf(part.asm)] = new Map());
      for (const cell of part.cells) {
        const k = key(cell.p);
        if (grid.has(k)) errors.push(part.id + ' and ' + grid.get(k).part.id + ' fill the same space at ' + where(part.asm, cell.p));
        else grid.set(k, { part, cell });
      }
    }
    const at = (asm, p) => grids[latticeOf(asm)] && grids[latticeOf(asm)].get(key(p));

    // Things that ride on an axle, by cell.
    const riders = new Map();
    for (const part of model.parts)
      if (part.kind === 'gear' || part.kind === 'bush' || part.kind === 'wheel') riders.set(latticeOf(part.asm) + '|' + key(part.meta.at), part);

    // Union-find over parts, for "is everything attached".
    const parent = new Map(model.parts.map((p) => [p.id, p.id]));
    const find = (id) => {
      while (parent.get(id) !== id) id = parent.get(id);
      return id;
    };
    const join = (a, b) => parent.set(find(a.id), find(b.id));
    const links = []; // assembly-to-assembly joints
    const used = new Set(); // holes that already hold something
    const pinCount = new Map();
    const count = (part) => pinCount.set(part.id, (pinCount.get(part.id) || 0) + 1);

    // 3. Axles.
    for (const axle of model.axles) {
      let mounted = 0;
      for (const p of axle.meta.cells) {
        const hit = at(axle.asm, p);
        const rider = riders.get(latticeOf(axle.asm) + '|' + key(p));
        if (rider && rider.meta.axis === axle.meta.axis && rider.asm === axle.asm) {
          join(axle, rider);
          rider.onAxle = true;
          mounted++;
        }
        if (!hit) continue;
        if (hit.cell.hole !== axle.meta.axis) {
          errors.push('The axle at ' + where(axle.asm, axle.meta.at) + ' passes through solid plastic (no hole along ' + axle.meta.axis + ') at [' + p.join(', ') + ']');
          continue;
        }
        used.add(latticeOf(axle.asm) + '|' + key(p));
        count(hit.part);
        if (hit.part.asm === axle.asm) {
          join(axle, hit.part);
          mounted++;
        } else links.push([axle.asm, hit.part.asm]);
      }
      if (!mounted) errors.push('The axle at ' + where(axle.asm, axle.meta.at) + ' carries nothing');
    }
    for (const part of model.parts)
      if ((part.kind === 'gear' || part.kind === 'bush' || part.kind === 'wheel') && !part.onAxle)
        errors.push('The ' + part.kind + ' at ' + where(part.asm, part.meta.at) + ' is not on an axle');

    // 4. Pins that are part of a connector.
    for (const part of model.parts)
      for (const pin of part.meta.pins || []) {
        const hit = at(part.asm, pin.to);
        if (!hit) {
          stubs.push({ asm: part.asm, part: part.id, at: pin.to });
          continue;
        }
        if (hit.cell.hole !== pin.axis || hit.cell.htype !== 'pin' || hit.part.asm !== part.asm) {
          errors.push('A connector pin from ' + where(part.asm, pin.from) + ' has no hole along ' + pin.axis + ' to go into at [' + pin.to.join(', ') + ']');
          continue;
        }
        used.add(latticeOf(part.asm) + '|' + key(pin.to));
        join(part, hit.part);
        count(hit.part);
        count(part);
      }

    // 5. Guide posts.
    for (const post of model.posts) {
      const hit = at(post.asm, post.meta.at);
      if (!hit || hit.cell.hole !== post.meta.axis || hit.part.asm !== post.asm) {
        errors.push('The post at ' + where(post.asm, post.meta.at) + ' has no hole to stand in');
        continue;
      }
      used.add(latticeOf(post.asm) + '|' + key(post.meta.at));
      join(post, hit.part);
      for (const p of post.meta.out) if (at(post.asm, p)) errors.push('The post at ' + where(post.asm, post.meta.at) + ' runs into ' + at(post.asm, p).part.id);
    }

    // 6. Pins. Wherever cells of different parts of one assembly sit in a row with their
    // holes pointing along the row, put a pin across each boundary: a 3L pin through three
    // parts in a row, otherwise a 2L pin.
    for (const lattice of Object.keys(grids)) {
      const grid = grids[lattice];
      for (const axis of ['x', 'y', 'z']) {
        const step = DIRS[axis];
        const free = (e) => e && e.cell.hole === axis && e.cell.htype === 'pin' && !used.has(lattice + '|' + key(e.cell.p));
        for (const start of grid.values()) {
          if (!free(start) || free(grid.get(key(add(start.cell.p, scale(step, -1)))))) continue; // not the start of a row
          const row = [];
          for (let e = start; free(e); e = grid.get(key(add(e.cell.p, step)))) row.push(e);
          const joins = (i) => i + 1 < row.length && row[i].part !== row[i + 1].part && row[i].part.asm === row[i + 1].part.asm;
          for (let i = 0; i < row.length - 1; ) {
            if (!joins(i)) {
              i++;
              continue;
            }
            const n = joins(i + 1) ? 3 : 2;
            const group = row.slice(i, i + n);
            pins.push({ asm: group[0].part.asm, axis, cells: group.map((e) => e.cell.p) });
            for (const e of group) {
              used.add(lattice + '|' + key(e.cell.p));
              count(e.part);
              join(group[0].part, e.part);
            }
            i += n;
          }
        }
      }
    }

    // 7. Motors and slides join assemblies.
    const motors = model.parts.filter((p) => p.kind === 'motor');
    for (const m of motors) {
      const rotor = model.parts.find((p) => p.kind === 'rotor' && p.meta.name === m.meta.name);
      links.push([m.asm, rotor.asm]);
    }
    const rest = poses[0];
    const worldBoxes = (asmName, pose) => {
      const out = [];
      for (const part of model.parts) if (part.asm === asmName) for (const s of solidsOf(part, offsetOf(model, part.asm, pose))) if (s.type === 'box') out.push(s);
      return out;
    };
    for (const s of model.slides) {
      const a = worldBoxes(s.child, rest), b = worldBoxes(s.parent, rest);
      let contacts = 0;
      for (const x of a) for (const y of b) if (touching(x, y)) contacts++;
      if (contacts < 2) errors.push(s.child + ' is meant to slide on ' + s.parent + ' but they touch in only ' + contacts + ' place(s)');
      else links.push([s.child, s.parent]);
    }

    // 8. Is everything attached? Within each assembly, then assembly to assembly.
    const byAsm = {};
    for (const part of model.parts) (byAsm[part.asm] = byAsm[part.asm] || []).push(part);
    for (const [asm, parts] of Object.entries(byAsm)) {
      const groups = new Map();
      for (const p of parts) groups.set(find(p.id), (groups.get(find(p.id)) || []).concat(p));
      if (groups.size > 1) {
        const sorted = Array.from(groups.values()).sort((a, b) => b.length - a.length);
        for (const loose of sorted.slice(1))
          errors.push('In ' + asm + ', ' + loose.map((p) => p.id).join(' + ') + ' is not connected to the rest (at [' + (loose[0].meta.at || loose[0].meta.corner || loose[0].cells[0].p).join(', ') + '])');
      }
    }
    const names = Object.keys(byAsm);
    const root = names.includes('chassis') ? 'chassis' : names[0];
    const reached = new Set([root]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const [a, b] of links)
        for (const [from, to] of [[a, b], [b, a]])
          if (reached.has(from) && !reached.has(to)) {
            reached.add(to);
            grew = true;
          }
    }
    for (const name of names) if (!reached.has(name)) errors.push('The ' + name + ' assembly is not connected to the ' + root + ' by a motor, a bearing or a slide');

    // 9. Collisions, in each pose. Pins and axles are inside holes, so they are skipped;
    // posts count, since most of a post is in the open.
    for (const pose of poses) {
      const bodies = [];
      for (const part of model.parts) {
        if (part.kind === 'axle') continue;
        const solids = solidsOf(part, offsetOf(model, part.asm, pose));
        if (!solids.length) continue;
        const b = solids.map(boundsOf);
        const bounds = { min: [0, 1, 2].map((i) => Math.min(...b.map((x) => x.min[i]))), max: [0, 1, 2].map((i) => Math.max(...b.map((x) => x.max[i]))) };
        bodies.push({ part, solids, bounds });
      }
      const hit = (A, B) => boxesOverlap(A.bounds, B.bounds) && A.solids.some((x) => B.solids.some((y) => overlap(x, y)));
      for (let i = 0; i < bodies.length; i++)
        for (let j = i + 1; j < bodies.length; j++) {
          const A = bodies[i], B = bodies[j];
          if (A.part.asm === B.part.asm && !A.part.shapes.length && !B.part.shapes.length) continue; // covered by the cell map
          if (hit(A, B)) errors.push('In the "' + pose.name + '" pose, ' + A.part.id + ' (' + A.part.asm + ') collides with ' + B.part.id + ' (' + B.part.asm + ')');
        }
      // Space that must stay clear in this pose (the cube, and what it sweeps as it moves).
      for (const zone of pose.keepClear || []) {
        const Z = { solids: [zone.solid], bounds: boundsOf(zone.solid) };
        for (const A of bodies)
          if (!(zone.except || []).includes(A.part.asm) && hit(A, Z))
            errors.push('In the "' + pose.name + '" pose, ' + A.part.id + ' (' + A.part.asm + ') collides with ' + zone.name);
      }
    }

    // Beams held by a single pin can swivel; listed so they can be reviewed.
    const loose = model.parts.filter((p) => ['beam', 'ell', 'rack'].includes(p.kind) && (pinCount.get(p.id) || 0) < 2).map((p) => p.id);

    const held = {};
    for (const p of model.parts) held[p.id] = pinCount.get(p.id) || 0;

    return { errors, pins, stubs, loose, held };
  }

  // --- the robot ---------------------------------------------------------------------------------
  // Grid coordinates are [x, row, z]. Three grids are in play: the chassis grid, whose row 0
  // is the cradle floor beam (its top face is where the cube rests); the bridge grid, whose
  // row 0 is the wrist axis, level with the cube's centre when the bridge is down; and one
  // grid per jaw, nudged a tenth of a stud so the rubber pad meets the cube face.
  const CUBE_HALF = 3.6;
  const LIFT = 2.2, OPEN = 2.0;
  const PIVOT = [12, -8];   // sensor arm pivot, x and z
  const SENSOR_ARM = 14;    // pivot to the middle of the sensor

  function robot() {
    const m = new Model();
    const C = [0, -0.5, 0], Br = [0, CUBE_HALF, 0];
    m.asm('chassis', { origin: C });
    m.asm('table', { origin: C, parent: 'chassis', pivot: [0, 0, 0], axis: 'y' });
    m.asm('arm', { origin: C, parent: 'chassis', pivot: [PIVOT[0], 0, PIVOT[1]], axis: 'y' });
    m.asm('bridge', { origin: Br, move: (pose) => [0, pose.lift, 0] });
    m.asm('liftShaft', { origin: Br, parent: 'bridge', pivot: [0, 11, 4], axis: 'x' });
    m.asm('gripShaft', { origin: Br, parent: 'bridge', pivot: [0, 9, 0], axis: 'z' });
    m.asm('jawL', { origin: [-0.1, CUBE_HALF, 0], parent: 'bridge', move: (pose) => [-pose.open, 0, 0] });
    m.asm('jawR', { origin: [0.1, CUBE_HALF, 0], parent: 'bridge', move: (pose) => [pose.open, 0, 0] });
    m.asm('padL', { origin: [-0.1, CUBE_HALF, 0], parent: 'jawL', pivot: [0, 0, 0], axis: 'x' });
    m.asm('padR', { origin: [0.1, CUBE_HALF, 0], parent: 'jawR', pivot: [0, 0, 0], axis: 'x' });

    // ---- chassis: two side frames, joined across by rails that carry the turntable motor ----
    for (const s of [-1, 1]) {
      for (const z of [-2, 2]) {
        m.beam('chassis', 15, [12 * s, -9, z], '+y', 'x', 'yellow');   // column, lower half
        m.beam('chassis', 15, [12 * s, 6, z], '+y', 'x', 'yellow');    // column, upper half
        // The two halves are spliced by a beam alongside. The right rear one is longer
        // because the sensor motor hangs off it.
        if (s === 1 && z === -2) m.beam('chassis', 7, [13, 3, -2], '+y', 'x', 'yellow');
        else m.beam('chassis', 5, [13 * s, 4, z], '+y', 'x', 'yellow');
      }
      m.beam('chassis', 15, [13 * s, -7, -7], '+z', 'x', 'black');                      // foot rail
      m.ell('chassis', [11 * s, -7, 2], '+z', '+y', 'x', 'black');                      // corner braces
      m.ell('chassis', [11 * s, -7, -2], '-z', '+y', 'x', 'black');
      m.connector('chassis', [12 * s, -7, 3], '+z', '+x');                              // turn the corner
      m.connector('chassis', [12 * s, -7, -5], '+z', '+x');
      m.beam('chassis', 5, [13 * s, 20, -2], '+z', 'x', 'yellow');                      // top of the column pair
      m.beam('chassis', 5, [11 * s, 20, -2], '+z', 'x', 'yellow');
      m.connector('chassis', [12 * s, 20, -1], '+z', '+x');
      m.rack('chassis', 7, [13 * s, 13, 2], '+y', 'x', '+z');                           // lift rack
    }
    for (const z of [-4, 4]) {
      // Cross rails, each spliced from three beams with two more on top.
      m.beam('chassis', 9, [-12, -6, z], '+x', 'y', 'darkGrey');
      m.beam('chassis', 7, [-3, -6, z], '+x', 'y', 'darkGrey');
      m.beam('chassis', 9, [4, -6, z], '+x', 'y', 'darkGrey');
      m.beam('chassis', 5, [-6, -5, z], '+x', 'y', 'darkGrey');
      m.beam('chassis', 5, [2, -5, z], '+x', 'y', 'darkGrey');
    }
    for (const x of [-1, 1]) m.beam('chassis', 9, [x, -5, -4], '+z', 'y', 'lightGrey'); // joists under the motor
    m.motor('T', 'chassis', 'table', [0, -2, 0], '+y', '+x');
    // Portal top: one long beam, spliced like the cross rails.
    m.beam('chassis', 9, [-12, 21, 0], '+x', 'y', 'yellow');
    m.beam('chassis', 7, [-3, 21, 0], '+x', 'y', 'yellow');
    m.beam('chassis', 9, [4, 21, 0], '+x', 'y', 'yellow');
    m.beam('chassis', 5, [-6, 22, 0], '+x', 'y', 'yellow');
    m.beam('chassis', 5, [2, 22, 0], '+x', 'y', 'yellow');
    // Hub, lying on two joists at the front with its display facing up.
    for (const x of [-3, 3]) m.beam('chassis', 9, [x, -7, 3], '+z', 'y', 'darkGrey');
    m.block('chassis', 'hub', [-5, -6, 6], [5, -3, 12],
      [[-3, 7], [3, 7], [-3, 11], [3, 11]].map(([x, z]) => ({ p: [x, -6, z], axis: 'y' })), 'yellow');
    // Sensor motor, hung behind the right rear column between two L-shaped beams.
    m.beam('chassis', 3, [11, 6, -2], '+y', 'x', 'lightGrey');
    m.ell('chassis', [10, 8, -2], '-z', '-y', 'x', 'lightGrey');
    m.ell('chassis', [14, 8, -2], '-z', '-y', 'x', 'lightGrey');
    m.motor('S', 'chassis', 'arm', [12, 9, -8], '+y', '+z');

    // ---- turntable: a cradle pinned straight onto the motor's disc ------------------------------
    for (const z of [-4, -3, 3, 4]) m.beam('table', 9, [-4, 0, z], '+x', 'y', 'lightGrey');  // floor
    for (const x of [-2, 0, 2]) m.beam('table', 9, [x, -1, -4], '+z', 'y', 'darkGrey');      // underneath
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        m.post('table', [4 * s, 0, 3 * t], '+y');   // eight posts hold the cube's bottom layer
        m.post('table', [3 * s, 0, 4 * t], '+y');
      }

    // ---- sensor arm: pinned onto its motor's disc, drawn here in its parked position -------------
    m.beam('arm', 13, [13, 10, -8], '-x', 'y', 'lightGrey');
    m.beam('arm', 7, [3, 11, -8], '-x', 'y', 'lightGrey');
    m.block('arm', 'sensor', [-3, 9, -9], [-1, 10, -7], [-3, -2, -1].map((x) => ({ p: [x, 10, -8], axis: 'y' })), 'white');

    // ---- bridge: two rails between the carriages, with the claw drive in the middle --------------
    for (const z of [-1, 1]) {
      m.beam('bridge', 7, [-11, 9, z], '+x', 'z', 'blue');
      m.beam('bridge', 9, [-4, 9, z], '+x', 'z', 'blue');
      m.beam('bridge', 7, [5, 9, z], '+x', 'z', 'blue');
      m.beam('bridge', 3, [-5, 9, 2 * z], '+x', 'z', 'blue');   // rail splices
      m.beam('bridge', 3, [3, 9, 2 * z], '+x', 'z', 'blue');
    }
    m.motor('G', 'bridge', 'gripShaft', [0, 9, -2], '+z', '+y');
    m.beam('bridge', 5, [-2, 8, -1], '+x', 'z', 'lightGrey');     // the motor is pinned to these two...
    m.beam('bridge', 5, [-2, 10, -1], '+x', 'z', 'lightGrey');
    for (const x of [-2, 2]) m.beam('bridge', 3, [x, 8, -2], '+y', 'z', 'lightGrey'); // ...and these tie them to the rail
    m.axle('gripShaft', [0, 9, -4], '+z', 7);
    m.gear('gripShaft', [0, 9, 0], 'z', 8);
    m.bush('gripShaft', [0, 9, 2], 'z');

    for (const s of [-1, 1]) {
      // Carriage: three uprights that run between the two columns, clamped front and back
      // by cross pieces that ride on the columns' inner and outer faces.
      m.connector('bridge', [11 * s, 8, 0], '+y', '+x');
      for (const z of [-1, 0, 1]) m.beam('bridge', 7, [12 * s, 6, z], '+y', 'x', 'blue');
      m.beam('bridge', 5, [11 * s, 7, -2], '+z', 'x', 'lightGrey');
      m.beam('bridge', 4, [13 * s, 7, -2], '+z', 'x', 'lightGrey');
      m.beam('bridge', 7, [11 * s, 11, -2], '+z', 'x', 'lightGrey');   // also carries the lift axle
      if (s === 1) {
        m.beam('bridge', 2, [13, 11, -2], '+z', 'x', 'lightGrey');
        m.beam('bridge', 3, [13, 10, 0], '+y', 'x', 'lightGrey');      // spacer the lift motor pins through
      } else m.beam('bridge', 4, [-13, 11, -2], '+z', 'x', 'lightGrey');
      m.gear('liftShaft', [13 * s, 11, 4], 'x', 24);
      m.bush('liftShaft', [12 * s, 11, 4], 'x');
    }
    m.axle('liftShaft', [-14, 11, 4], '+x', 32);
    m.bush('liftShaft', [-14, 11, 4], 'x');
    m.motor('L', 'bridge', 'liftShaft', [14, 11, 4], '-x', '-z');

    // ---- jaws: each hangs on the rails and carries one of the two racks ----------------------------
    // Left jaw: the wrist motor sits between its two arms and drives the pad directly.
    for (const z of [-2, 2]) m.beam('jawL', 9, [-6, 2, z], '+y', 'z', 'white');
    for (const z of [-1, 1]) {
      m.beam('jawL', 3, [-6, 10, z], '+x', 'z', 'yellow');   // rides on top of the rail
      m.beam('jawL', 3, [-6, 8, z], '+x', 'z', 'yellow');    // and underneath it
    }
    m.rack('jawL', 13, [-6, 10, 0], '+x', 'z', '-y');
    m.motor('W', 'jawL', 'padL', [-5, 0, 0], '+x', '+y');
    m.axle('padL', [-7, 0, 0], '+x', 4);
    m.wheel('padL', [-4, 0, 0], 'x');
    // Right jaw: a free-turning pad on an axle through a bearing beam.
    for (const z of [-2, 2]) m.beam('jawR', 11, [6, 0, z], '+y', 'z', 'white');
    for (const z of [-1, 1]) {
      m.beam('jawR', 3, [4, 10, z], '+x', 'z', 'yellow');
      m.beam('jawR', 3, [4, 8, z], '+x', 'z', 'yellow');
    }
    m.rack('jawR', 13, [6, 8, 0], '-x', 'z', '+y');
    m.hubPin('jawR', [6, 0, 1], '+z', 'x');
    m.hubPin('jawR', [6, 0, -1], '-z', 'x');
    m.beam('jawR', 3, [5, 0, -1], '+z', 'x', 'white');
    m.axle('padR', [4, 0, 0], '+x', 3);
    m.wheel('padR', [4, 0, 0], 'x');
    m.bush('padR', [6, 0, 0], 'x');

    m.slide('bridge', 'chassis');
    m.slide('jawL', 'bridge');
    m.slide('jawR', 'bridge');

    // ---- the poses to check, and the space the cube needs in each ---------------------------------
    const cube = { name: 'the cube', except: ['padL', 'padR', 'table'],
      solid: { type: 'box', min: [-CUBE_HALF, 0, -CUBE_HALF], max: [CUBE_HALF, 2 * CUBE_HALF, CUBE_HALF] } };
    const corner = CUBE_HALF * Math.SQRT2;
    const rolling = { name: 'the cube as it rolls', except: ['padL', 'padR'],
      solid: { type: 'cyl', c: [0, CUBE_HALF + LIFT, 0], axis: 'x', r: corner, half: CUBE_HALF } };
    const spinning = [
      { name: 'the cube as it spins', except: ['table'], solid: { type: 'cyl', c: [0, CUBE_HALF, 0], axis: 'y', r: corner, half: CUBE_HALF } },
      { name: 'the posts as the table turns', except: ['table'], solid: { type: 'cyl', c: [0, 1, 0], axis: 'y', r: Math.hypot(4.3, 3.3), half: 1 } },
      { name: 'the cradle as the table turns', except: ['table'], solid: { type: 'cyl', c: [0, -1, 0], axis: 'y', r: Math.hypot(4.5, 4.5), half: 1 } },
    ];
    const poses = [
      { name: 'claw closed', lift: 0, open: 0, keepClear: [cube] },
      { name: 'claw open', lift: 0, open: OPEN, keepClear: [cube].concat(spinning) },
      { name: 'lifted', lift: LIFT, open: 0, keepClear: [rolling] },
    ];

    // How close the sensor's lens passes to the cube's axis as the arm swings.
    const reach = Math.hypot(PIVOT[0], PIVOT[1]);
    const dims = {
      cubeHalf: CUBE_HALF, lift: LIFT, open: OPEN,
      wristY: Br[1],
      padFace: 4 + 0.1 - 0.5,
      ground: C[1] - 9 - 0.5,
      pivot: PIVOT, sensorArm: SENSOR_ARM,
      sensorY: C[1] + 9 - 0.5,
      sensorClearance: C[1] + 9 - 0.5 - 2 * CUBE_HALF,
      sensorReach: { min: Math.abs(reach - SENSOR_ARM), max: reach + SENSOR_ARM },
      park: Math.atan2(-PIVOT[1], PIVOT[0]),
      liftPinion: 24 / 16, gripPinion: 8 / 16,
    };
    return { model: m, poses, dims };
  }

  return { Model, validate, robot, BEAM_LENGTHS, AXLE_LENGTHS, DIRS };
});
