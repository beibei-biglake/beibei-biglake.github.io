// Context-aware single-button freestyle regression.
import assert from 'node:assert/strict';
import {readWorld} from './terrain/read-world.mjs';
import {SkiPhysics} from '../sim/js/physics.js';
import {makeFreestyleAction, makeFreestyleState, beginFreestyle} from '../sim/js/freestyle-motion.js';
import {SnowContact} from '../sim/js/snow-contact.js';
import {buildRider} from './test-rider.mjs';
import * as THREE from '../sim/vendor/three.module.min.js';

const world = readWorld();
const input = (patch = {}) => ({
  left: false, right: false, up: false, down: false, jump: false, grab: false, airSteer: true, ...patch,
});

function authoredAction({speed = 12, leanAngle = .2, steer = 0, brake = 0, sequence = 0} = {}) {
  const phys = {
    boardType: 'snowboard', speed, leanAngle, brakeAmount: brake,
    stanceTarget: 1, profile: {maxLeanRad: .64, maxSpeed: 24},
  };
  const state = makeFreestyleState();
  state.sequence = sequence;
  const action = makeFreestyleAction();
  beginFreestyle(phys, state, action, steer, brake);
  return action;
}

function run({board = 'snowboard', carve = false, brake = false} = {}) {
  const phys = new SkiPhysics(world);
  phys.setBoardType(board);
  let maxAir = 0, maxImpact = 0, maxTail = 0, maxRebound = 0, maxSignalStep = 0, style = '', landSeen = false;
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
    landSeen ||= phys.action.phase === 'land';
    if (i === 30) style = phys.freestyle.style;
  }
  return {phys, style, maxAir, maxImpact, maxTail, maxRebound, maxSignalStep, landSeen};
}

const calm = run();
assert.equal(calm.style, 'ollie');
assert.ok(calm.maxAir > .25, `Ollie never left the snow: ${calm.maxAir}`);

const edge = run({carve: true});
assert.ok(['edge-pop', 'carve-pop', 'spin-pop'].includes(edge.style), `Unexpected carved style ${edge.style}`);
assert.ok(edge.maxImpact > .2, `Landing pulse missing: ${edge.maxImpact}`);
assert.ok(edge.maxTail > .1, `Tail press missing: ${edge.maxTail}`);
assert.ok(edge.maxRebound > .1, `Landing rebound missing: ${edge.maxRebound}`);
assert.ok(edge.landSeen, 'Landing phase missing from action state');
assert.ok(edge.maxSignalStep < .2, `Pose signal stepped too hard: ${edge.maxSignalStep}`);
assert.ok(edge.phys.action.trickLabel.length > 0);

const butter = run({carve: true, brake: true});
assert.equal(butter.style, 'butter-pop');
assert.ok(/Butter/.test(butter.phys.action.trickLabel), 'Butter should expose a press variant');

const brakeTap = run({brake: true});
assert.ok(['butter-pop', 'nose-press', 'tail-press'].includes(brakeTap.style), 'A braking jump should choose a compact press cue');

const ski = run({board: 'ski', carve: true});
assert.ok(ski.style === 'edge-pop' || ski.style === 'carve-pop');
assert.equal(ski.phys.action.grab, 0, 'Ski jump should keep the pole-balanced pose');

const spinProbe = authoredAction({speed: 14, leanAngle: .68, steer: 1});
assert.equal(spinProbe.style, 'spin-pop');
assert.ok(Math.abs(spinProbe.spin) > .6 && Math.abs(spinProbe.spin) < 1.0, 'Carve twist should stay below a forced half-turn');

const airSteerProbe = new SkiPhysics(world);
airSteerProbe.vel.z = 12;
airSteerProbe.speed = 12;
airSteerProbe.step(1 / 60, input({jump: true}));
const headingBeforeAirSteer = airSteerProbe.heading;
const xBeforeAirSteer = airSteerProbe.vel.x;
airSteerProbe.step(1 / 60, input({left: true}));
assert.ok(airSteerProbe.heading > headingBeforeAirSteer, 'Air steering should nudge board heading');
assert.ok(airSteerProbe.vel.x > xBeforeAirSteer, 'Air steering should bend the landing line');
assert.ok(airSteerProbe.heading - headingBeforeAirSteer > .008, 'Air steering should remain readable on a short jump');
for (let i = 0; i < 10; i++) airSteerProbe.step(1 / 60, input({left: true}));
assert.ok(Math.abs(airSteerProbe.airSpinAngle) < .5, 'Ordinary air steering should not become a forced half-turn');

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

const nollieProbe = new SkiPhysics(world);
nollieProbe.vel.z = 16;
nollieProbe.speed = 16;
nollieProbe.freestyle.sequence = 2;
nollieProbe.step(1 / 60, input({jump: true}));
assert.equal(nollieProbe.freestyle.style, 'nollie');
assert.equal(nollieProbe.action.pressDirection, -1, 'Nollie should load the nose');

const revertProbe = new SkiPhysics(world);
revertProbe.vel.z = 8;
revertProbe.speed = 8;
revertProbe.freestyle.sequence = 2;
revertProbe.step(1 / 60, input({left: true, down: true, jump: true}));
assert.equal(revertProbe.freestyle.style, 'revert');
assert.equal(revertProbe.stanceTarget, 1, 'Revert waits for touchdown orientation before changing stance');

const autoStanceProbe = new SkiPhysics(world);
autoStanceProbe.setBoardType('snowboard');
autoStanceProbe.resetToSummit();
autoStanceProbe.grounded = false;
autoStanceProbe.airTime = .52;
autoStanceProbe.airSpinAngle = Math.PI;
autoStanceProbe.vel.set(0, -1, 8);
autoStanceProbe.speed = 8;
autoStanceProbe.freestyle.stanceAtTakeoff = 1;
autoStanceProbe.pos.y = world.getHeight(autoStanceProbe.pos.x, autoStanceProbe.pos.z) + .01;
autoStanceProbe.step(1 / 60, input());
assert.equal(autoStanceProbe.grounded, true, 'Auto stance probe should land');
assert.equal(autoStanceProbe.stanceTarget, -1, 'A backward-facing landing should select switch');
assert.equal(autoStanceProbe.action.stanceAuto, 1, 'Automatic stance cue should be exposed on touchdown');

const travelStanceProbe = new SkiPhysics(world);
travelStanceProbe.setBoardType('snowboard');
travelStanceProbe.resetToSummit();
travelStanceProbe.grounded = false;
travelStanceProbe.airTime = .52;
travelStanceProbe.airSpinAngle = .18;
travelStanceProbe.heading = 0;
travelStanceProbe.vel.set(0, -1, -8);
travelStanceProbe.speed = 8;
travelStanceProbe.freestyle.stanceAtTakeoff = 1;
travelStanceProbe.pos.y = world.getHeight(travelStanceProbe.pos.x, travelStanceProbe.pos.z) + .01;
travelStanceProbe.step(1 / 60, input());
assert.equal(travelStanceProbe.stanceTarget, -1, 'Travel direction should choose the forward foot on landing');

const shallowStanceProbe = new SkiPhysics(world);
shallowStanceProbe.setBoardType('snowboard');
shallowStanceProbe.resetToSummit();
shallowStanceProbe.grounded = false;
shallowStanceProbe.airTime = .52;
shallowStanceProbe.airSpinAngle = Math.PI * .52;
shallowStanceProbe.heading = 0;
shallowStanceProbe.vel.set(6, -1, 6);
shallowStanceProbe.speed = Math.hypot(shallowStanceProbe.vel.x, shallowStanceProbe.vel.z);
shallowStanceProbe.freestyle.stanceAtTakeoff = 1;
shallowStanceProbe.pos.y = world.getHeight(shallowStanceProbe.pos.x, shallowStanceProbe.pos.z) + .01;
shallowStanceProbe.step(1 / 60, input());
assert.equal(shallowStanceProbe.stanceTarget, 1, 'A shallow diagonal landing should keep the current stance');

const landingContact = new SnowContact();
const flatWorld = {snowHeight: () => 0, supportHeight: () => 0, getHeight: () => 0};
const landingBody = {
  pos: new THREE.Vector3(0, 0, 0), vel: new THREE.Vector3(0, 0, 8),
  boardType: 'snowboard', grounded: false, speed: 8, leanAngle: 0,
  brakeAmount: 0, airSpinAngle: Math.PI, crashTimer: 0, boxSlide: 0,
};
landingContact.update(landingBody, flatWorld, 1 / 60);
landingBody.grounded = true;
landingBody.airSpinAngle = 0;
landingContact.update(landingBody, flatWorld, 1 / 60);
assert.equal(landingContact.spin, 0, 'Landing should not replay a forced 180 rotation');

const softLandingContact = new SnowContact();
const softLandingBody = {
  pos: new THREE.Vector3(0, 0, 0), vel: new THREE.Vector3(0, 0, 8),
  boardType: 'snowboard', grounded: false, speed: 8, leanAngle: 0,
  brakeAmount: 0, airSpinAngle: .42, crashTimer: 0, boxSlide: 0,
};
softLandingContact.update(softLandingBody, flatWorld, 1 / 60);
softLandingBody.grounded = true;
softLandingContact.update(softLandingBody, flatWorld, 1 / 60);
assert.ok(softLandingContact.spin > .1 && softLandingContact.spin < .42, 'Small landing twist should settle instead of snapping');

const shiftyLabel = authoredAction({speed: 12, leanAngle: .2, steer: 1});
assert.match(shiftyLabel.trickLabel, /Shifty/, 'Shifty variation label missing');
const spinLabel = authoredAction({speed: 14, leanAngle: .7, steer: 1});
assert.match(spinLabel.trickLabel, /Carve Twist/, 'Carve twist variation label missing');
const ordinaryTurn = authoredAction({speed: 14, leanAngle: .42, steer: 1});
assert.notEqual(ordinaryTurn.style, 'spin-pop', 'A normal turn should not force a 180 cue');
const pressLabel = authoredAction({speed: 3, leanAngle: 0, brake: .9});
assert.match(pressLabel.trickLabel, /Press/, 'Press variation label missing');
const revertLabel = authoredAction({speed: 8, leanAngle: .1, steer: 1, brake: .8, sequence: 2});
assert.match(revertLabel.trickLabel, /Revert/, 'Revert variation label missing');
const euroCarveLabel = authoredAction({speed: 1, leanAngle: .2, steer: .3, sequence: 2});
assert.equal(euroCarveLabel.variation, 'Euro Carve', 'Euro Carve variation missing');
const railSaverLabel = authoredAction({speed: 1, leanAngle: .2, steer: .3, sequence: 1});
assert.equal(railSaverLabel.variation, 'Rail Saver', 'Rail Saver variation missing');

// The head must track the physical travel heading even while the board is
// carrying an airborne spin. This catches regressions where chest twist or
// the visual deck rotation leaks into the helmet direction.
const headRider = await buildRider('snowboard');
const headPhys = new SkiPhysics(world);
headPhys.setBoardType('snowboard');
headPhys.vel.z = 12;
headPhys.speed = 12;
headPhys.step(1 / 60, input({left: true, jump: true}));
for (let i = 0; i < 10; i++) {
  headPhys.step(1 / 60, input({left: true}));
  headRider.update(headPhys, world, 1 / 60);
  headRider.root.updateMatrixWorld(true);
}
const headBone = headRider.snowboardRig.bones.head;
const headForward = new THREE.Vector3(0, 0, 1)
  .applyQuaternion(headBone.getWorldQuaternion(new THREE.Quaternion()))
  .normalize();
const headTarget = new THREE.Vector3(headPhys.vel.x, 0, headPhys.vel.z).normalize();
headTarget.addScaledVector(headPhys.normal, -headTarget.dot(headPhys.normal)).normalize();
assert.ok(headForward.dot(headTarget) > .96, `Head drifted from travel heading: ${headForward.dot(headTarget)}`);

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
  nollie: nollieProbe.freestyle.style,
  revert: revertProbe.freestyle.style,
  autoStance: autoStanceProbe.stanceTarget,
});
