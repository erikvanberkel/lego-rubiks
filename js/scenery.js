// Where the Christmas scene stands around the robot. Plain data, so a test can check that
// nothing is placed in the robot's way; festive.js builds the 3D models from it.
//
// Positions are [x, z] in studs on the floor, with the robot's turntable at the origin and
// +z towards the viewer. `r` is the room each thing takes up, and `facing` is the direction
// it looks in, as an angle from +z turning towards +x.
//
// From the middle outwards: the robot, with the figures, tree and presents around it; a
// railway running in a loop round all of that; a village of houses and fir trees outside
// the loop, round the back and sides; and beyond them a range of mountains.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).scenery = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The robot's colours for the season: yellow parts turn red, blue parts green.
  const PALETTE = { yellow: 'red', blue: 'green' };

  // A 96 x 96 stud baseplate of snow, big enough for the railway.
  const BASEPLATE = { min: [-46.5, -48.5], max: [49.5, 47.5] };

  // The railway: a full circle of standard curved track (radius 40 studs to the middle of
  // the track), centred on the baseplate. `gauge` is the distance between the rails and
  // `width` the length of a sleeper.
  const TRACK = { centre: [1.5, -0.5], radius: 40, gauge: 5, width: 8 };

  // The train, engine first. Lengths are in studs; `gap` is the coupling between cars and
  // `speed` is in studs per second.
  const TRAIN = {
    speed: 9, gap: 1.2,
    driverRadius: 1.25, // the engine's driving wheels: the chuffs keep time with these
    cars: [{ kind: 'engine', length: 11 }, { kind: 'tender', length: 7 }, { kind: 'gifts', length: 9 }, { kind: 'coach', length: 11 }],
  };

  // What each minifigure looks like: the colours of its parts, and what it wears on its
  // head. Santa, the elf and the child are classic yellow minifigures. The guests have skin
  // colours (`skin`) and hair (`hair` is its colour; none means bald, with the stud on top
  // of the head showing). `pose` is what a guest does with its arms while watching.
  const LOOKS = {
    santa: { legs: 'red', hips: 'black', torso: 'red', arms: 'red', hands: 'white', trim: 'white', buckle: 'gold', hat: 'santa', beard: true },
    elf: { legs: 'green', hips: 'red', torso: 'green', arms: 'green', buckle: 'gold', hat: 'elf' },
    child: { legs: 'darkGrey', hips: 'darkGrey', torso: 'blue', arms: 'blue', hat: 'beanie', hatColor: 'red', scarf: 'red' },
    guest1: { skin: 'nougat', hair: 'black', hairStyle: 'bob', legs: 'tan', hips: 'tan', torso: 'azure', arms: 'azure', trim: 'white' },
    guest2: { skin: 'mediumBrown', hair: 'black', legs: 'blue', hips: 'blue', torso: 'orange', arms: 'orange', pose: 'clap' },
    guest3: { skin: 'lightNougat', legs: 'brown', hips: 'brown', torso: 'pine', arms: 'pine', scarf: 'red' },
    guest4: { skin: 'lightNougat', legs: 'black', hips: 'black', torso: 'brick', arms: 'brick', trim: 'lightGrey' },
    guest5: { skin: 'lightNougat', hair: 'brown', legs: 'darkGrey', hips: 'darkGrey', torso: 'yellow', arms: 'yellow', pose: 'point' },
  };

  const deg = (d) => (d * Math.PI) / 180;

  // Where two figures stand to hold hands: side by side round a point, both looking at the
  // robot from there. `apart` is the distance between them at which their hands meet.
  function handInHand(middle, apart) {
    const facing = Math.atan2(-middle[0], -middle[1]);
    const across = [Math.cos(facing), -Math.sin(facing)]; // towards a figure's own +x side
    const at = [-1, 1].map((s) => [middle[0] + (s * across[0] * apart) / 2, middle[1] + (s * across[1] * apart) / 2]);
    return { facing, at };
  }
  const COUPLE = handInHand([12.5, 23], 3.2);

  const PROPS = [
    // The tree stands to the right of the robot at the back, where the usual view shows it.
    { kind: 'tree', at: [26, -12], r: 4.6 },
    { kind: 'snowman', at: [25, 5], r: 2.0, facing: deg(18) },

    // The minifigures are grouped front left, all looking towards the robot.
    { kind: 'minifig', who: 'santa', at: [-21, 6], r: 1.4, facing: deg(82) },
    { kind: 'minifig', who: 'elf', at: [-10, 18], r: 1.3, facing: deg(132) },
    { kind: 'minifig', who: 'child', at: [-22, 15], r: 1.3, facing: deg(118) },
    // The guests stand along the front and to the right, also watching. Two of them are
    // hand in hand.
    { kind: 'minifig', who: 'guest1', at: COUPLE.at[0], r: 1.3, facing: COUPLE.facing, holds: 'guest4' },
    { kind: 'minifig', who: 'guest2', at: [22, 14], r: 1.3, facing: deg(-120) },
    { kind: 'minifig', who: 'guest3', at: [-3, 24], r: 1.3, facing: deg(172) },
    { kind: 'minifig', who: 'guest4', at: COUPLE.at[1], r: 1.3, facing: COUPLE.facing },
    { kind: 'minifig', who: 'guest5', at: [28, -1], r: 1.3, facing: deg(-90) },

    // The village stands outside the railway, in an arc round the back and sides, so the
    // train runs between the houses and the robot. Size is [width, wall height, depth];
    // `r` covers the footprint with the roof's overhang. The two at the back corners are on
    // the baseplate; the rest stand on the snow beyond it.
    { kind: 'house', id: 'h1', at: [-38, -40], r: 6.1, size: [7, 6, 7], wall: 'red', facing: deg(40) },
    { kind: 'house', id: 'h2', at: [-13, -56], r: 6.4, size: [8, 6.4, 7], wall: 'tan', facing: deg(12) },
    { kind: 'house', id: 'h3', at: [15, -57], r: 6.8, size: [9, 7.2, 7], wall: 'blue', facing: deg(-10) },
    { kind: 'house', id: 'h4', at: [42, -39], r: 5.7, size: [7, 6, 6], wall: 'leaf', facing: deg(-42) },
    { kind: 'house', id: 'h5', at: [-56, -8], r: 6.4, size: [8, 6, 7], wall: 'gold', facing: deg(80) },
    { kind: 'house', id: 'h6', at: [59, -14], r: 6.1, size: [7, 6.4, 7], wall: 'brick', facing: deg(-75) },

    // Fir trees: most stand out among the houses, three small ones inside the loop at the
    // back. `size` scales a tree nine studs tall.
    { kind: 'fir', at: [-26, -50], r: 2.9, size: 1.2 },
    { kind: 'fir', at: [-47, -25], r: 2.4, size: 1.0 },
    { kind: 'fir', at: [1, -60], r: 3.1, size: 1.3 },
    { kind: 'fir', at: [29, -50], r: 2.7, size: 1.1 },
    { kind: 'fir', at: [52, -27], r: 2.4, size: 1.0 },
    { kind: 'fir', at: [-50, -18], r: 2.2, size: 0.9 },
    { kind: 'fir', at: [-58, 6], r: 2.2, size: 0.9 },
    { kind: 'fir', at: [62, 2], r: 2.4, size: 1.0 },
    { kind: 'fir', at: [-40, -52], r: 2.7, size: 1.1 },
    { kind: 'fir', at: [44, -49], r: 2.4, size: 1.0 },
    { kind: 'fir', at: [-22, -22], r: 2.2, size: 0.9 },
    { kind: 'fir', at: [-6, -30], r: 2.4, size: 1.0 },
    { kind: 'fir', at: [12, -27], r: 2.2, size: 0.9 },

    // Lamp posts round the robot, one towards each corner.
    { kind: 'lamp', at: [-17, 22], r: 0.9 },
    { kind: 'lamp', at: [19, 20], r: 0.9 },
    { kind: 'lamp', at: [-20, -13], r: 0.9 },
    { kind: 'lamp', at: [20, -19], r: 0.9 },
    // Floodlights on the ground, aimed up at the cube from in front and behind.
    { kind: 'flood', at: [-6, 16], r: 0.8 },
    { kind: 'flood', at: [6, 16], r: 0.8 },
    { kind: 'flood', at: [-6, -15], r: 0.8 },
    { kind: 'flood', at: [6, -15], r: 0.8 },

    // Presents: size is [width, height, depth], then the wrapping and ribbon colours.
    { kind: 'present', id: 'p1', at: [17, -15.5], r: 1.6, size: [2.4, 1.8, 2.4], wrap: 'red', ribbon: 'white', turn: deg(20) },
    { kind: 'present', id: 'p2', at: [30.5, -5.5], r: 1.5, size: [2.6, 1.2, 1.8], wrap: 'green', ribbon: 'gold', turn: deg(-15) },
    { kind: 'present', id: 'p3', at: [21.5, -6.5], r: 1.3, size: [1.6, 1.6, 1.6], wrap: 'blue', ribbon: 'white', turn: deg(35) },
    { kind: 'present', id: 'p4', on: 'p2', at: [30.5, -5.5], r: 1.0, size: [1.4, 1.0, 1.2], wrap: 'white', ribbon: 'red', turn: deg(25) },
    { kind: 'present', id: 'p5', at: [29, 10.5], r: 1.5, size: [2.2, 1.6, 2.2], wrap: 'green', ribbon: 'red', turn: deg(-25) },
    { kind: 'present', id: 'p6', at: [-26, 2], r: 1.2, size: [1.6, 1.2, 1.6], wrap: 'red', ribbon: 'gold', turn: deg(10) },
  ];

  // --- mountains -----------------------------------------------------------------------------
  // Brick-built, so they rise in steps: the ground is divided into square columns, and each
  // column is a stack of bricks. The shape is a handful of peaks behind and to the sides of
  // the scene, roughened a little so the slopes are not perfect cones. Nothing here is
  // random at run time: the same columns come out every time.
  const PEAKS = [
    // x, z, height, how far the slopes reach
    [-110, -7, 36, 30], [-89, -60, 52, 34], [-48, -98, 46, 30], [0, -110, 62, 38],
    [50, -96, 48, 30], [91, -62, 56, 34], [113, -10, 38, 30],
    // a further row behind, to fill the gaps on the skyline
    [-134, -84, 40, 36], [134, -86, 44, 36], [-72, -137, 50, 40], [74, -137, 54, 40],
  ];
  const FOOTHILLS = 30; // the mountains leave this much room outside the railway for the village
  const COLUMN = 4;     // each column is 4 x 4 studs
  const STEP = 2.4;     // and rises two bricks at a time
  const SNOW_LINE = 26; // above this height everything is white

  // A repeatable number from 0 to 1 for a grid position.
  function roughness(x, z, salt) {
    const s = Math.sin(x * 12.9898 + z * 78.233 + (salt || 0) * 37.719) * 43758.5453;
    return s - Math.floor(s);
  }

  function mountains() {
    const columns = [];
    for (let x = -176; x <= 176; x += COLUMN)
      for (let z = -180; z <= 44; z += COLUMN) {
        if (Math.hypot(x - TRACK.centre[0], z - TRACK.centre[1]) < TRACK.radius + FOOTHILLS) continue;
        let h = 0;
        for (const [px, pz, ph, reach] of PEAKS) {
          const d = Math.hypot(x - px, z - pz);
          if (d < reach) h = Math.max(h, ph * Math.pow(1 - d / reach, 1.2));
        }
        h = Math.floor((h * (0.85 + 0.3 * roughness(x, z))) / STEP) * STEP;
        if (h < STEP) continue;
        // Snow on the heights, and in patches a little way below the snow line.
        const snow = h >= SNOW_LINE || (h >= SNOW_LINE - 7 && roughness(x, z, 1) > 0.55);
        columns.push({ x, z, h: Math.round(h * 10) / 10, snow, shade: roughness(x, z, 2) });
      }
    return { column: COLUMN, step: STEP, columns };
  }

  return { PALETTE, BASEPLATE, TRACK, TRAIN, LOOKS, PROPS, mountains };
});
