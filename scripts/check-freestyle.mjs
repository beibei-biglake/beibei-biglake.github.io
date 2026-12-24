// Context-aware single-button freestyle regression.
import assert from 'node:assert/strict';
import {readWorld} from './terrain/read-world.mjs';
import {SkiPhysics} from '../sim/js/physics.js';

const world = readWorld();
const input = (patch = {}) => ({
  left: false, right: false, up: false, down: false, jump: false, grab: false, ...patch,
});

function run({board = 'snowboard', carve = false, brake = false} = {}) {
  const phys = new SkiPhysics(world);
  phys.setBoardType(board);
  let maxAir = 0, maxImpact = 0, maxTail = 0, maxRebound = 0, maxSignalStep = 0, style = '';
  let previousSignal = 0;
  for (let i = 0; i < 150; i++) {
    const turning = carve && i <= 33;
    phys.step(1 / 60, input({
      left: turning,
      down: brake && i >= 25 && i <= 33,
      jump: i === 30,
    }));
    maxAir = Math.max(maxAir, phys.airTime);
    maxImpact = Math.max(maxImpact, phys.action.impact || 0);
    maxTail = Math.max(maxTail, phys.action.tailPress || 0);
    maxRebound = Math.max(maxRebound, phys.action.rebound || 0);
    maxSignalStep = Math.max(maxSignalStep, Math.abs((phys.action.reach || 0) - previousSignal));
    previousSignal = phys.action.reach || 0;
    if (i === 30) style = phys.freestyle.style;
  }
  return {phys, style, maxAir, maxImpact, maxTail, maxRebound, maxSignalStep};
}

const calm = run();
assert.equal(calm.style, 'ollie');
assert.ok(calm.maxAir > .25, `Ollie never left the snow: ${calm.maxAir}`);

const edge = run({carve: true});
assert.ok(['edge-pop', 'carve-pop', 'spin-pop'].includes(edge.style), `Unexpected carved style ${edge.style}`);
assert.ok(edge.maxImpact > .2, `Landing pulse missing: ${edge.maxImpact}`);
assert.ok(edge.maxTail > .1, `Tail press missing: ${edge.maxTail}`);
assert.ok(edge.maxRebound > .1, `Landing rebound missing: ${edge.maxRebound}`);
assert.ok(edge.maxSignalStep < .2, `Pose signal stepped too hard: ${edge.maxSignalStep}`);
assert.ok(edge.phys.action.trickLabel.length > 0);

const butter = run({carve: true, brake: true});
assert.equal(butter.style, 'butter-pop');

const brakeTap = run({brake: true});
assert.ok(['butter-pop', 'nose-press'].includes(brakeTap.style), 'A braking jump should choose a compact press cue');

const ski = run({board: 'ski', carve: true});
assert.ok(ski.style === 'edge-pop' || ski.style === 'carve-pop');
assert.equal(ski.phys.action.grab, 0, 'Ski jump should keep the pole-balanced pose');

const spinProbe = new SkiPhysics(world);
spinProbe.vel.z = 12;
spinProbe.speed = 12;
spinProbe.step(1 / 60, input({left: true, jump: true}));
assert.equal(spinProbe.freestyle.style, 'spin-pop');
assert.ok(Math.abs(spinProbe.airSpinAngle) > 1, 'Spin cue did not seed the air rotation');

const shiftyProbe = new SkiPhysics(world);
shiftyProbe.vel.z = 12;
shiftyProbe.speed = 12;
for (let i = 0; i < 3; i++) shiftyProbe.step(1 / 60, input({left: true}));
shiftyProbe.step(1 / 60, input({left: true, jump: true}));
assert.equal(shiftyProbe.freestyle.style, 'shifty');
assert.ok(Math.abs(shiftyProbe.airSpinAngle) > .4, 'Shifty cue did not seed the air rotation');

const methodProbe = new SkiPhysics(world);
methodProbe.vel.z = 18;
methodProbe.speed = 18;
methodProbe.leanAngle = -.5;
methodProbe.step(1 / 60, input({jump: true}));
assert.equal(methodProbe.freestyle.style, 'method');
assert.ok(methodProbe.action.grab > .7, 'Method cue did not seed the grab reach');

calm.phys.resetToSummit();
assert.equal(calm.phys.action.trick, 'ollie');
assert.equal(calm.phys.action.freestyle, 0);
console.log('Freestyle OK', {
  calm: calm.style,
  edge: edge.style,
  butter: butter.style,
  ski: ski.style,
  shifty: shiftyProbe.freestyle.style,
  method: methodProbe.freestyle.style,
});
