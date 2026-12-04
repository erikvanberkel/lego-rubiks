const test = require('node:test');
const assert = require('node:assert/strict');
const Cam = require('../js/camera.js');

test('a glance starts from nothing, reaches full, and comes all the way back', () => {
  assert.equal(Cam.glanceAmount(0), 0);
  assert.equal(Cam.glanceAmount(1), 0);
  assert.equal(Cam.glanceAmount(0.4), 1);
  for (let t = 0; t <= 1.0001; t += 0.01) {
    const a = Cam.glanceAmount(t);
    assert.ok(a >= 0 && a <= 1, t + ': ' + a);
  }
});

test('it turns out quickly, lingers, and returns more slowly', () => {
  let rising = 0, falling = 0, held = 0;
  for (let i = 1; i <= 1000; i++) {
    const a = Cam.glanceAmount(i / 1000), b = Cam.glanceAmount((i - 1) / 1000);
    if (a > b + 1e-12) rising++;
    else if (a < b - 1e-12) falling++;
    else held++;
  }
  assert.ok(rising < falling, 'out in ' + rising + ', back in ' + falling);
  assert.ok(held > 150, 'held for ' + held);
  // out, hold, back: it never goes out twice
  let turns = 0, last = 0;
  for (let i = 1; i <= 1000; i++) {
    const d = Math.sign(Cam.glanceAmount(i / 1000) - Cam.glanceAmount((i - 1) / 1000));
    if (d && d !== last) turns++;
    if (d) last = d;
  }
  assert.equal(turns, 2);
});

test('outside its own duration a glance is nothing', () => {
  for (const t of [-0.5, 1.2, NaN, undefined]) assert.equal(Cam.glanceAmount(t), 0);
});

test('the glance is towards the train, level, and small: a set fraction of the viewing distance', () => {
  const camera = [0, 30, 100], target = [0, 5, 0], train = [40, -9, 0];
  const off = Cam.glanceOffset(camera, target, train, 0.08);
  const viewing = Math.hypot(0, 25, 100);
  assert.ok(Math.abs(Math.hypot(...off) - 0.08 * viewing) < 1e-9);
  assert.equal(off[1], 0, 'the view does not dip to the ground');
  assert.ok(off[0] > 0 && Math.abs(off[2]) < 1e-9, 'it moves along the line to the train');
});

test('from closer in, the glance is proportionally smaller, so it looks the same on screen', () => {
  const far = Cam.glanceOffset([0, 30, 100], [0, 5, 0], [40, -9, 10], 0.08);
  const near = Cam.glanceOffset([0, 15, 50], [0, 2.5, 0], [40, -9, 10], 0.08);
  assert.ok(Math.abs(Math.hypot(...near) / Math.hypot(...far) - 0.5) < 1e-9);
});

test('a train straight above or below what is being looked at gives no glance at all', () => {
  assert.deepEqual(Cam.glanceOffset([0, 30, 100], [0, 5, 0], [0, -9, 0], 0.08), [0, 0, 0]);
});

test('the glance is brief', () => {
  assert.ok(Cam.GLANCE.seconds >= 1 && Cam.GLANCE.seconds <= 3);
});

// --- following the train all the time ----------------------------------------------------------

const deg = (d) => (d * Math.PI) / 180;

test('from far away the view leans towards the train by the full amount asked for', () => {
  assert.equal(Cam.followFraction({ distance: 400, halfFov: deg(17), radius: 6.3, want: 0.11 }), 0.11);
});

test('the cube never leaves the picture: the lean is cut back as the view closes in', () => {
  for (const halfFov of [deg(17), deg(12), deg(25)])
    for (const distance of [15, 23, 30, 45, 70, 108, 190]) {
      const fraction = Cam.followFraction({ distance, halfFov, radius: 6.3, want: 0.2 });
      assert.ok(fraction >= 0 && fraction <= 0.2);
      // The view turns by at most atan(fraction); the cube spans asin(radius / distance)
      // either side of where it sits. Together they must stay inside the picture.
      const cube = distance > 6.3 ? Math.asin(6.3 / distance) : Math.PI / 2;
      if (fraction > 0) assert.ok(Math.atan(fraction) + cube < halfFov, 'at ' + distance + ' with ' + halfFov);
    }
});

test('close in on the cube there is no lean at all', () => {
  assert.equal(Cam.followFraction({ distance: 23, halfFov: deg(17), radius: 6.3, want: 0.11 }), 0);
  assert.equal(Cam.followFraction({ distance: 5, halfFov: deg(17), radius: 6.3, want: 0.11 }), 0);
});

test('the lean grows steadily as the view pulls back, with no jumps', () => {
  let last = 0;
  for (let d = 10; d <= 200; d += 0.5) {
    const f = Cam.followFraction({ distance: d, halfFov: deg(17), radius: 6.3, want: 0.11 });
    assert.ok(f >= last - 1e-12, 'dropped at ' + d);
    assert.ok(f - last < 0.02, 'jumped at ' + d);
    last = f;
  }
});

test('the view eases towards where it should be: it never jumps and never overshoots', () => {
  const next = Cam.approach([0, 0, 0], [10, 0, -4], 1 / 60, Cam.FOLLOW.ease);
  assert.ok(next[0] > 0 && next[0] < 1, 'one frame is a small step: ' + next[0]);
  assert.ok(next[2] < 0 && next[2] > -0.4);
  assert.equal(next[1], 0);
  const settled = Cam.approach([0, 0, 0], [10, 0, -4], 60, Cam.FOLLOW.ease);
  assert.ok(Math.abs(settled[0] - 10) < 1e-6 && Math.abs(settled[2] + 4) < 1e-6);
});

test('easing is the same at any frame rate, and stands still when no time passes', () => {
  const once = Cam.approach([1, 2, 3], [7, 2, -5], 0.1, 0.6);
  const half = Cam.approach(Cam.approach([1, 2, 3], [7, 2, -5], 0.05, 0.6), [7, 2, -5], 0.05, 0.6);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(once[i] - half[i]) < 1e-12);
  assert.deepEqual(Cam.approach([1, 2, 3], [7, 2, -5], 0, 0.6), [1, 2, 3]);
});

test('following is gentle: a modest lean, a little more at a whistle, eased over about half a second', () => {
  assert.ok(Cam.FOLLOW.fraction >= 0.06 && Cam.FOLLOW.fraction <= 0.15);
  assert.ok(Cam.FOLLOW.whistle > 0 && Cam.FOLLOW.whistle <= 1);
  assert.ok(Cam.FOLLOW.ease >= 0.3 && Cam.FOLLOW.ease <= 1.2);
});

// --- only following what can be seen -------------------------------------------------------------

test('a train in the picture is followed fully; one well outside it is not followed at all', () => {
  assert.equal(Cam.inView(0, 0, true), 1);
  assert.equal(Cam.inView(0.6, -0.5, true), 1);
  assert.equal(Cam.inView(1.6, 0, true), 0);
  assert.equal(Cam.inView(0, -1.4, true), 0);
  assert.equal(Cam.inView(-2, 3, true), 0);
});

test('a train behind the camera is not followed, wherever it would fall on screen', () => {
  assert.equal(Cam.inView(0, 0, false), 0);
  assert.equal(Cam.inView(0.3, 0.2, false), 0);
});

test('following fades out across the edge of the picture: no sudden letting go', () => {
  let last = 1;
  for (let x = 0; x <= 2; x += 0.005) {
    const w = Cam.inView(x, 0, true);
    assert.ok(w <= last + 1e-12, 'rose at ' + x);
    assert.ok(last - w < 0.06, 'jumped at ' + x);
    assert.ok(w >= 0 && w <= 1);
    last = w;
  }
  assert.ok(Cam.inView(1.0, 0, true) > 0 && Cam.inView(1.0, 0, true) < 1, 'right on the edge it is part way');
});

test('it is the same for every edge of the picture', () => {
  for (const d of [0.5, 0.95, 1.0, 1.05, 1.3]) {
    const w = Cam.inView(d, 0, true);
    assert.equal(Cam.inView(-d, 0, true), w);
    assert.equal(Cam.inView(0, d, true), w);
    assert.equal(Cam.inView(0, -d, true), w);
    assert.equal(Cam.inView(d, 0.2, true), w, 'whichever edge is nearer decides');
  }
});

// --- framing the robot ----------------------------------------------------------------------

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => a.map((v, i) => v - b[i]);
const unit = (a) => a.map((v) => v / Math.hypot(...a));
// Where a point lands in the picture (-1..1 across and up) for a camera with the sky up.
function onScreen(view, point, fov, aspect) {
  const f = unit(sub(view.target, view.position));
  const right = unit([-f[2], 0, f[0]]);
  const up = [right[1] * f[2] - right[2] * f[1], right[2] * f[0] - right[0] * f[2], right[0] * f[1] - right[1] * f[0]];
  const rel = sub(point, view.position), depth = dot(rel, f), t = Math.tan(fov / 2);
  return { x: dot(rel, right) / (depth * t * aspect), y: dot(rel, up) / (depth * t) };
}
const FOV = (34 * Math.PI) / 180;
const FROM = unit([0.4, 0.35, 0.85]);
const BALL = { centre: [1.5, 6, 1.5], radius: 20 };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= (tol || 1e-9), a + ' vs ' + b);

test('with nothing in the way, the camera looks straight at the robot from the given side', () => {
  const v = Cam.frame(Object.assign({ from: FROM, fov: FOV, aspect: 1.5 }, BALL));
  v.target.forEach((t, i) => near(t, BALL.centre[i]));
  const back = unit(sub(v.position, v.target));
  back.forEach((b, i) => near(b, FROM[i]));
  // Landscape: the height is the tight way, and the ball just touches the top and bottom.
  near(v.distance, BALL.radius / Math.sin(FOV / 2));
});

test('on a tall, narrow screen it stands further back, so the robot still fits across', () => {
  const wide = Cam.frame(Object.assign({ from: FROM, fov: FOV, aspect: 1.5 }, BALL));
  const tall = Cam.frame(Object.assign({ from: FROM, fov: FOV, aspect: 0.6 }, BALL));
  assert.ok(tall.distance > wide.distance * 1.4);
});

test('with the panel down the left, the robot sits in the middle of what is left, and fits', () => {
  const free = { left: -0.62, right: 1, bottom: -1, top: 1 }, aspect = 1.3;
  const v = Cam.frame(Object.assign({ from: FROM, fov: FOV, aspect, free }, BALL));
  const p = onScreen(v, BALL.centre, FOV, aspect);
  near(p.x, (free.left + free.right) / 2, 1e-9);
  near(p.y, 0, 1e-9);
  // Its edges stay inside the free part.
  const room = Math.min(Math.tan(FOV / 2) * aspect * (free.right - free.left) / 2, Math.tan(FOV / 2));
  assert.ok(Math.asin(BALL.radius / Math.hypot(...sub(BALL.centre, v.position))) <= Math.atan(room) + 1e-9);
  // And it is still seen from the same side.
  assert.ok(dot(unit(sub(v.position, BALL.centre)), FROM) > 0.98);
});

test('with the panel along the bottom, the robot sits in the middle of the top part', () => {
  const free = { left: -1, right: 1, bottom: 0.08, top: 1 }, aspect = 0.5;
  const v = Cam.frame(Object.assign({ from: FROM, fov: FOV, aspect, free }, BALL));
  const p = onScreen(v, BALL.centre, FOV, aspect);
  near(p.x, 0, 1e-9);
  near(p.y, (free.bottom + free.top) / 2, 1e-9);
});
