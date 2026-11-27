// The robot as a state machine: a cube, which way it is facing, and whether the claw is
// closed. The 3D scene animates each action and then applies it here, so this file is the
// single source of truth for what the robot has done.
//
// The robot can do four things to the cube:
//   spin q   claw open: the turntable carries the whole cube round the vertical axis
//   flip q   claw closed: lift the cube, roll it about the claw's axis (left-right), lower it
//   turn q   claw closed and cube resting: the turntable twists only the bottom layer
//   grip     open or close the claw
// q counts right-handed quarter turns (about +Y for spin and turn, about +X for flip).
(function (root, factory) {
  const cube = typeof module === 'object' && module.exports ? require('./cube.js') : root.RC.cube;
  const api = factory(cube);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RC.sim = api;
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  const X = [1, 0, 0], Y = [0, 1, 0], DOWN = [0, -1, 0];

  // Where a whole-cube move leaves the orientation matrix (cube frame -> world frame).
  function reorient(O, op) {
    if (op.type === 'spin') return C.mul(C.rot(Y, op.q), O);
    if (op.type === 'flip') return C.mul(C.rot(X, op.q), O);
    return O;
  }

  class Machine {
    constructor() {
      this.cube = new C.PhysCube();
      this.O = C.IDENTITY.slice();
      this.grip = false;
    }

    localOf(v) {
      return C.mulVec(C.transpose(this.O), v);
    }

    // Which face of the cube points along a world direction.
    faceAt(worldDir) {
      return C.faceOfNormal(this.localOf(worldDir));
    }

    // The sticker at a world grid position, seen from a world direction.
    readAt(worldPos, worldNormal) {
      return this.cube.faceletAt(this.localOf(worldPos), this.localOf(worldNormal));
    }

    apply(op) {
      switch (op.type) {
        case 'grip':
          this.grip = op.closed;
          break;
        case 'spin':
        case 'scan':
          if (this.grip) throw new Error('The claw must be open to ' + op.type);
          this.O = reorient(this.O, op);
          break;
        case 'flip':
          if (!this.grip) throw new Error('The claw must be closed to flip');
          this.O = reorient(this.O, op);
          break;
        case 'turn':
          if (!this.grip) throw new Error('The claw must be closed to turn');
          // +q about world up is -q about the bottom face's outward normal: q clockwise turns.
          this.cube.turnLayer(this.localOf(DOWN), -op.q);
          break;
        default:
          throw new Error('Unknown op: ' + op.type);
      }
      return this;
    }
  }

  return { Machine, reorient };
});
