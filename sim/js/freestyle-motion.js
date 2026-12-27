// Context-aware single-button freestyle cues for the player rider.
// The physics jump remains authoritative. This module only supplies a
// continuous pose signal so the rider can ease into and out of each trick.

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (v, lo, hi) => {
  if (hi <= lo) return v >= hi ? 1 : 0;
  return clamp((v - lo) / (hi - lo));
};
const signOr = (v, fallback = 1) => Math.abs(v) > 0.001 ? Math.sign(v) : fallback;

export function makeFreestyleAction() {
  return {
    novice: 0, expert: 0, park: 1,
    aim: 0, reach: 0, rise: 0, load: 0, bank: 0, glance: 0, slip: 0, wave: 0,
    impact: 0, preload: 0, landingReach: 0, grab: 0, anticipation: 0, fold: 0, flight: 0,
    wind: 0, lastLean: 0,
    // Player-only cues consumed by the articulated rider rig.
    style: 'ollie', trick: 'ollie', trickLabel: 'Ollie', side: 1,
    pop: 0, butter: 0, freestyle: 0, tailPress: 0, rebound: 0,
    press: 0, pressDirection: 1, flatRotation: 0, spin: 0, nollie: 0, revert: 0, flatland: 0,
    stance: 1, stanceBlend: 0, stanceAuto: 0, switch: 0, variation: '', phase: 'ready',
  };
}

export function makeFreestyleState() {
  return {
    active: false,
    age: 99,
    lastGrounded: true,
    landingAge: 99,
    side: 1,
    style: 'ollie',
    intensity: 0,
    autoGrab: 0,
    spinKick: 0,
    sequence: 0,
    butterTurn: 0,
    spinRate: 0,
    pressDirection: 1,
    stance: 1,
    stanceAtTakeoff: 1,
    stanceChanged: false,
    variation: '',
  };
}

export function resetFreestyle(action, state) {
  Object.assign(action, makeFreestyleAction());
  Object.assign(state, makeFreestyleState());
}

// Pick a readable action from the current board state. A calm run gets the
// cleanest upward Ollie. Edge pressure and steering add a directional pop,
// while a held brake becomes a compact butter-pop instead of a stiff jump.
export function beginFreestyle(phys, state, action, steer = 0, brakeOverride = null) {
  const profile = phys.profile || { maxLeanRad: .64, maxSpeed: 24 };
  const lean = clamp(Math.abs(phys.leanAngle || 0) / Math.max(.01, profile.maxLeanRad));
  const steering = clamp(Math.abs(steer));
  const brake = clamp(brakeOverride == null ? (phys.brakeAmount || 0) : brakeOverride);
  const score = clamp(lean * .72 + steering * .42 + brake * .22);
  const board = phys.boardType === 'snowboard';
  const stanceBefore = board ? (phys.stanceTarget || 1) : 1;
  state.stanceAtTakeoff = stanceBefore;
  state.sequence = (state.sequence || 0) + 1;
  const lowSpeedPress = board && brake > .82 && (phys.speed || 0) < 5.2 && steering < .25;
  // Keep the first neutral jump readable. Nollie and Revert are authored
  // accents that appear only in their stronger context instead of stealing
  // every Space press from the basic Ollie / Shifty vocabulary.
  const nollieCue = board && (phys.speed || 0) > 14 && lean < .18 && steering < .35 && brake < .3 && state.sequence % 3 === 0;
  const revertCue = board && brake > .68 && steering > .82 && (phys.speed || 0) < 10 && lean < .42 && state.sequence % 3 === 0;
  const pressDirection = lowSpeedPress
    ? ((state.sequence + (stanceBefore < 0 ? 1 : 0)) % 2 ? -1 : 1)
    : nollieCue ? -1 : 1;
  const trick = lowSpeedPress
    ? (pressDirection < 0 ? 'nose-press' : 'tail-press')
    : nollieCue
    ? 'nollie'
    : revertCue
    ? 'revert'
    : brake > .48 && score > .18
    ? 'butter-pop'
    : phys.boardType === 'snowboard' && steering > .78 && lean < .55 && (phys.speed || 0) > 6 && brake < .25
    ? 'shifty'
    : phys.boardType === 'snowboard' && lean > .56 && steering < .75 && (phys.speed || 0) > 11 && brake < .3
    ? 'method'
    // Reserve the full 180 cue for a genuinely deep carve. A regular fast
    // turn should stay in the readable edge-pop / grab vocabulary instead of
    // forcing a rotation the player did not ask for.
    : phys.boardType === 'snowboard' && steering > .93 && lean > .82 && (phys.speed || 0) > 10
    ? 'spin-pop'
    : score > .59
    ? 'carve-pop'
    : score > .22
    ? 'edge-pop'
    : 'ollie';
  const labels = {
    ollie: 'Ollie',
    'edge-pop': '换刃平花',
    'carve-pop': '弧线平花',
    'butter-pop': 'Butter',
    'tail-press': 'Tail Press',
    'nose-press': 'Nose Press',
    nollie: 'Nollie',
    revert: 'Revert 180',
    shifty: 'Shifty',
    method: 'Method',
    'spin-pop': '小转平花',
  };
  state.active = true;
  state.age = 0;
  state.landingAge = 99;
  state.style = trick;
  state.side = signOr(phys.leanAngle || steer, state.side || 1);
  state.pressDirection = pressDirection;
  state.butterTurn = trick === 'butter-pop'
    ? [0, Math.PI * .5, Math.PI, Math.PI * 2][state.sequence % 4] * state.side
    : 0;
  if (trick === 'butter-pop') state.pressDirection = state.sequence % 2 ? 1 : -1;
  // Resolve the leading foot on touchdown from the final board orientation.
  // Keeping the takeoff stance here lets one Space press work for both
  // regular and switch landings without snapping the rider during the jump.
  state.stanceChanged = trick === 'revert' && board;
  state.stance = board ? (phys.stanceTarget || stanceBefore) : 1;
  state.intensity = clamp(.54 + (phys.speed || 0) / Math.max(1, profile.maxSpeed) * .34 + score * .22, .48, 1);
  // A deep carve can add a stylish twist, but it must not commandeer the
  // landing line with an automatic 180. Full turns remain available only to
  // the explicitly authored revert cue at low speed.
  state.spinKick = trick === 'spin-pop' ? state.side * .82
    : trick === 'shifty' ? state.side * .62
    : trick === 'revert' ? state.side * Math.PI
    : trick === 'butter-pop' ? state.butterTurn
    : 0;
  state.spinRate = trick === 'butter-pop' ? state.butterTurn / .78 : 0;
  // Keep the single button readable while adding a small authored vocabulary.
  // The base style stays stable for physics and replay. Variation changes the
  // pose label and body accent without adding another input.
  const variation = trick === 'shifty'
    ? (state.sequence % 2 ? 'Frontside Shifty' : 'Backside Shifty')
    : trick === 'spin-pop'
    ? (state.side < 0 ? 'Backside Carve Twist' : 'Frontside Carve Twist')
    : trick === 'method'
    ? (state.sequence % 2 ? 'Method' : 'Melon Grab')
    : board && ['edge-pop','carve-pop','spin-pop'].includes(trick) && state.intensity > .66
    ? ['Indy Grab','Mute Grab','Stalefish'][state.sequence % 3]
    : trick === 'edge-pop'
    ? (state.sequence % 3 === 0 ? 'Euro Carve' : state.sequence % 3 === 1 ? 'Edge Pop' : 'Rail Saver')
    : trick === 'carve-pop'
    ? (state.side < 0 ? 'Backside Carve Pop' : 'Frontside Carve Pop')
    : trick === 'revert'
    ? (state.side < 0 ? 'Backside Revert' : 'Frontside Revert')
    : '';
  state.variation = variation;
  // A brief auto grab is part of the single key. Calm Ollies stay open and
  // readable. A carved or buttered takeoff folds into a small stylish grab.
  state.autoGrab = phys.boardType === 'snowboard'
    ? trick === 'ollie' ? .08
      : trick === 'edge-pop' ? .38
      : trick === 'nose-press' ? .46
      : trick === 'tail-press' ? .42
      : trick === 'nollie' ? .12
      : trick === 'shifty' ? .54
      : trick === 'method' ? .82
      : .68
    : 0;
  action.style = trick;
  action.trick = trick;
  const butterLabel = Math.abs(state.butterTurn) < .1
    ? 'Butter'
    : Math.abs(state.butterTurn) > 5.5 ? 'Butter 360'
    : Math.abs(state.butterTurn) > 2.4 ? 'Butter 180'
    : state.pressDirection < 0 ? 'Nose Butter 90' : 'Tail Butter 90';
  const trickLabel = trick === 'butter-pop' ? butterLabel : (variation || labels[trick]);
  action.trickLabel = `${state.stance < 0 ? 'Switch ' : ''}${trickLabel}`;
  action.side = state.side;
  action.pressDirection = state.pressDirection;
  action.flatRotation = state.butterTurn;
  action.spin = state.spinKick;
  action.stance = state.stance;
  action.switch = state.stance < 0 ? 1 : 0;
  action.variation = variation;
  action.phase = 'preload';
  action.freestyle = 1;
  action.pop = state.intensity;
  action.butter = trick === 'butter-pop' ? 1 : 0;
  action.preload = 1;
  action.tailPress = state.intensity;
  action.grab = state.autoGrab;
  // Reach, rise and wind are eased by updateFreestyle. Keep their existing
  // value here so a second press cannot snap the shoulders between poses.
}

export function updateFreestyle(phys, state, action, dt = 1 / 60) {
  const safeDt = Math.max(.001, Math.min(.05, dt || 1 / 60));
  const grounded = Boolean(phys.grounded);
  const wasGrounded = state.lastGrounded;
  const wasActive = state.active;
  if (state.active) state.age += safeDt;

  if (!grounded && wasGrounded && state.active) {
    state.age = 0;
  }
  if (grounded && !wasGrounded && state.active) {
    state.landingAge = 0;
  } else if (state.landingAge < 90) {
    state.landingAge += safeDt;
  }
  state.lastGrounded = grounded;

  const speed = phys.speed || 0;
  const profile = phys.profile || { maxLeanRad: .64 };
  const lean = clamp(Math.abs(phys.leanAngle || 0) / Math.max(.01, profile.maxLeanRad));
  const air = grounded ? 0 : 1;
  const airAge = phys.airTime || 0;
  const flight = air * smooth(airAge, .015, .16) * (1 - smooth(airAge, .62, .92));
  const release = air * (1 - smooth(airAge, .54, .90));
  const landing = state.landingAge < 90 ? (1 - smooth(state.landingAge, .04, .34)) : 0;
  const pre = state.active ? (1 - smooth(state.age, .07, .22)) : 0;
  const fade = state.active ? (1 - smooth(state.age, 1.05, 1.55)) : 0;
  const alive = Math.max(0, Math.max(flight, pre, landing, fade));
  const style = state.style;
  const side = state.side || 1;
  const grab = state.autoGrab * flight * (1 - smooth(airAge, .60, .96));
  const turnReach = style === 'ollie' ? .12
    : style === 'nollie' ? .16
    : style === 'nose-press' ? .34
    : style === 'tail-press' ? .28
    : style === 'butter-pop' ? .30
    : style === 'shifty' ? .38
    : style === 'method' ? .56
    : style === 'spin-pop' ? .52
    : .46;
  const easeAction=(key,target,rate=20)=>{
    action[key]+=(target-action[key])*(1-Math.exp(-rate*safeDt));
    return action[key];
  };

  action.freestyle = alive;
  action.pop = state.intensity * Math.max(flight, pre * .82, landing * .55);
  action.butter = style === 'butter-pop' ? alive : 0;
  action.nollie = style === 'nollie' ? alive : 0;
  action.revert = style === 'revert' ? alive : 0;
  action.flatland = ['nollie','nose-press','tail-press','butter-pop','revert'].includes(style) ? alive : 0;
  action.preload = pre * state.intensity;
  action.flight = flight;
  action.grab = Math.max(grab, phys.isGrabbing ? 1 : 0);
  const tailTarget = state.active
    ? (grounded ? pre * state.intensity : flight * state.intensity * (style === 'ollie' || style === 'nollie' ? .58 : .78))
    : 0;
  const pressTarget = state.pressDirection * state.intensity * Math.max(flight, pre * .92, landing * .35);
  easeAction('press',pressTarget,24);
  easeAction('tailPress',pressTarget || tailTarget,26);
  easeAction('rebound',landing * state.intensity,30);
  easeAction('rise',Math.max(0, state.intensity * (release * .78 + pre * .24)),22);
  easeAction('load',clamp((grounded ? lean * .72 + (phys.brakeAmount || 0) * .34 : 0) + action.preload * .64),18);
  easeAction('bank',phys.boardType === 'snowboard' ? (phys.leanAngle || 0) * .66 : 0,18);
  easeAction('reach',side * turnReach * state.intensity * (flight * .78 + pre * .55 + landing * .22),24);
  easeAction('landingReach',landing * .82,24);
  easeAction('impact',landing * .92,28);
  easeAction('fold',clamp((phys.tuckAmount || 0) * (1 - flight * .32) + flight * (.20 + .25 * (style !== 'ollie'))),18);
  easeAction('anticipation',side * lean * .48 * (1 - flight),20);
  easeAction('wind',side * (style === 'carve-pop' ? .28 : style === 'shifty' ? .34 : style === 'method' ? .25 : style === 'spin-pop' ? .44 : .12) * (flight + pre * .3),22);
  easeAction('wave',Math.sin((state.age + side * .13) * 7.2) * .28 * alive,20);
  action.pressDirection = state.pressDirection;
  easeAction('flatRotation', state.butterTurn * alive, 18);
  easeAction('spin', state.spinKick * alive, 18);
  action.stance = phys.stanceTarget || state.stance || 1;
  action.stanceBlend = phys.stanceBlend || 0;
  action.switch = action.stance < 0 ? 1 : 0;
  action.phase = !grounded && flight > .12 ? 'air' : landing > .12 ? 'land' : pre > .12 ? 'preload' : 'ride';
  action.lastLean = phys.leanAngle || 0;
  if (!grounded && state.active) state.autoGrab = Math.max(0, state.autoGrab - safeDt * .06);
  if (state.active && grounded && state.age > 1.55 && landing <= .001) {
    state.active = false;
  }
  if (!state.active && wasActive) {
    action.freestyle = 0;
    action.pop = 0;
    action.preload = 0;
    action.flight = 0;
    action.grab = phys.isGrabbing ? 1 : 0;
  }
}
