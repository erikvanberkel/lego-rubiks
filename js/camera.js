// Keeping an eye on the train without ever losing sight of the cube.
//
// The view leans towards the train all the time: the point the camera looks at is moved a
// little way from where it would be, along the ground, towards wherever the train is. As
// the train goes round, the view sways with it. The lean is limited by how much room there
// is around the cube at the current zoom, so the cube always stays in the picture, and
// close in there is no lean at all. A whistle adds a little extra lean for a moment, like
// a glance. A train that is out of the picture is not followed. Everything is eased, so
// nothing jumps.
//
// Plain maths on [x, y, z] arrays, so it can be tested without a browser.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).camera = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FOLLOW = {
    fraction: 0.11, // how far the look-at point moves, as a share of the viewing distance (about 6 degrees)
    whistle: 0.5,   // how much more, as a share of that, at the height of a whistle
    ease: 0.6,      // seconds: how quickly the view settles towards where it should be
    margin: (2 * Math.PI) / 180, // room kept between the cube and the edge of the picture
  };
  const GLANCE = { seconds: 1.8 }; // how long a whistle's extra lean lasts

  const smooth = (x) => x * x * (3 - 2 * x);

  // The shape of a glance, 0 to 1 and back, for t running from 0 to 1: a quick turn out,
  // a moment's look, and a slower return.
  function glanceAmount(t) {
    if (!(t > 0) || t >= 1) return 0;
    if (t < 0.22) return smooth(t / 0.22);
    if (t < 0.5) return 1;
    return 1 - smooth((t - 0.5) / 0.5);
  }

  // Which way and how far to move the point being looked at: level, along the line from
  // that point towards the thing being followed.
  function glanceOffset(camera, target, towards, fraction) {
    const dx = towards[0] - target[0], dz = towards[2] - target[2];
    const along = Math.hypot(dx, dz);
    if (along < 1e-9) return [0, 0, 0];
    const viewing = Math.hypot(camera[0] - target[0], camera[1] - target[1], camera[2] - target[2]);
    const k = (fraction * viewing) / along;
    return [dx * k, 0, dz * k];
  }

  // How much lean is allowed. Moving the look-at point by `fraction` of the viewing
  // distance turns the view by at most atan(fraction). Something of the given radius, seen
  // from that distance, reaches asin(radius / distance) either side of where it sits. The
  // two together, plus a margin, must fit inside half the field of view (the narrower of
  // across and up-and-down). Returns `want` if there is room, less if not, 0 if none.
  function followFraction(o) {
    if (o.radius >= o.distance) return 0;
    const room = o.halfFov - Math.asin(o.radius / o.distance) - (o.margin === undefined ? FOLLOW.margin : o.margin);
    if (room <= 0) return 0;
    return Math.min(o.want, Math.tan(room));
  }

  // How much to follow something, from where it falls in the picture. x and y run from -1
  // to 1 across and up the picture; `inFront` is false if it is behind the camera. Inside
  // the picture the answer is 1, well outside it 0, and it fades from one to the other
  // across the edge, so the view lets go gradually as the thing leaves and picks it up
  // gradually as it comes back.
  const EDGE = { inside: 0.9, outside: 1.15 };
  function inView(x, y, inFront) {
    if (!inFront) return 0;
    const out = (Math.max(Math.abs(x), Math.abs(y)) - EDGE.inside) / (EDGE.outside - EDGE.inside);
    return 1 - smooth(Math.max(0, Math.min(1, out)));
  }

  // Move `current` towards `desired`, covering the same share of what is left in the same
  // time whatever the frame rate. `ease` is the time to cover about 63% of the way.
  function approach(current, desired, dt, ease) {
    const k = dt > 0 ? 1 - Math.exp(-dt / ease) : 0;
    return current.map((v, i) => v + (desired[i] - v) * k);
  }

  // A view that fills the free part of the picture with a ball (the robot, roughly), seen
  // from a given direction. The free part is where nothing is drawn over the scene, as
  // left/right/bottom/top from -1 to 1 across and up the picture: with the control panel
  // down the left side, say, it starts some way in from the left. The ball is centred in
  // that part, at the distance where it just fits, the narrower way.
  //   centre, radius   the ball
  //   from             unit vector from the centre towards the camera
  //   fov, aspect      the camera's vertical field of view (radians) and width / height
  // Returns { position, target, distance }. Plain arrays, so it can be tested without three.
  const FULL = { left: -1, right: 1, bottom: -1, top: 1 };
  function frame(o) {
    const free = o.free || FULL;
    const tanUp = Math.tan(o.fov / 2), tanAcross = tanUp * o.aspect;
    const room = Math.min((tanAcross * (free.right - free.left)) / 2, (tanUp * (free.top - free.bottom)) / 2);
    const distance = o.radius / Math.sin(Math.atan(room));
    // The camera's own right (forward x sky) and up (right x forward).
    const f = o.from.map((v) => -v);
    const level = Math.hypot(f[0], f[2]) || 1;
    const right = [-f[2] / level, 0, f[0] / level];
    const up = [right[1] * f[2] - right[2] * f[1], right[2] * f[0] - right[0] * f[2], right[0] * f[1] - right[1] * f[0]];
    // Look a little beside the ball, so that it lands in the middle of the free part.
    const across = ((free.left + free.right) / 2) * tanAcross * distance;
    const upward = ((free.bottom + free.top) / 2) * tanUp * distance;
    const target = o.centre.map((c, i) => c - right[i] * across - up[i] * upward);
    const position = target.map((t, i) => t + o.from[i] * distance);
    return { position, target, distance };
  }

  return { FOLLOW, GLANCE, glanceAmount, glanceOffset, followFraction, inView, approach, frame };
});
