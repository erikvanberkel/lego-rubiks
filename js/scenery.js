// Where the Christmas scene stands around the robot. Plain data, so a test can check that
// nothing is placed in the robot's way; festive.js builds the 3D models from it.
//
// Positions are [x, z] in studs on the floor, with the robot's turntable at the origin and
// +z towards the viewer. `r` is the room each thing takes up, and `facing` is the direction
// it looks in, as an angle from +z turning towards +x.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).scenery = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The robot's colours for the season: yellow parts turn red, blue parts green.
  const PALETTE = { yellow: 'red', blue: 'green' };

  // A 64 x 48 stud baseplate of snow.
  const BASEPLATE = { min: [-30.5, -24.5], max: [33.5, 23.5] };

  const deg = (d) => (d * Math.PI) / 180;
  const PROPS = [
    // The tree stands to the right of the robot at the back, where the usual view shows it.
    { kind: 'tree', at: [26, -12], r: 4.6 },
    { kind: 'snowman', at: [25, 5], r: 2.0, facing: deg(18) },

    // The minifigures are grouped front left, all looking towards the robot.
    { kind: 'minifig', who: 'santa', at: [-21, 6], r: 1.4, facing: deg(82) },
    { kind: 'minifig', who: 'elf', at: [-10, 18], r: 1.3, facing: deg(132) },
    { kind: 'minifig', who: 'child', at: [-22, 15], r: 1.3, facing: deg(118) },

    // Presents: size is [width, height, depth], then the wrapping and ribbon colours.
    { kind: 'present', id: 'p1', at: [20, -16], r: 1.6, size: [2.4, 1.8, 2.4], wrap: 'red', ribbon: 'white', turn: deg(20) },
    { kind: 'present', id: 'p2', at: [30.5, -5.5], r: 1.5, size: [2.6, 1.2, 1.8], wrap: 'green', ribbon: 'gold', turn: deg(-15) },
    { kind: 'present', id: 'p3', at: [21.5, -6.5], r: 1.3, size: [1.6, 1.6, 1.6], wrap: 'blue', ribbon: 'white', turn: deg(35) },
    { kind: 'present', id: 'p4', on: 'p2', at: [30.5, -5.5], r: 1.0, size: [1.4, 1.0, 1.2], wrap: 'white', ribbon: 'red', turn: deg(25) },
    { kind: 'present', id: 'p5', at: [29, 10.5], r: 1.5, size: [2.2, 1.6, 2.2], wrap: 'green', ribbon: 'red', turn: deg(-25) },
    { kind: 'present', id: 'p6', at: [-26, 2], r: 1.2, size: [1.6, 1.2, 1.6], wrap: 'red', ribbon: 'gold', turn: deg(10) },
  ];

  return { PALETTE, BASEPLATE, PROPS };
});
