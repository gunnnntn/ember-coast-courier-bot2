// Ember Coast Courier — main loop and flight model.
// Arcade-but-honest flying: throttle sets target speed, banking turns the
// plane, climbing bleeds speed, stalling drops the nose, fuel burns with
// power and the hull remembers every hard arrival. Three missions in
// sequence: harbour rings, a parcel drop, and the landing home.

import { buildArchipelago, updateArchipelago, terrainHeight, RUNWAY, DROP_ZONE } from './archipelago.js';
import { buildAircraft, buildCockpit, drawCockpitPanel } from './aircraft.js';
import {
  buildMissionMarkers, updateMissionMarkers, ringCrossed,
  parcelLandingScore, judgeTouchdown, RING_ROUTE,
} from './missions.js';
import { updateHud, drawMinimap, drawRouteChart, showBanner } from './hud.js';
import { CourierAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const shotPose = Number(params.get('shot') || 0);

// ---- Renderer and dawn light rig (graphics standard: ACES 1.06, PCF soft
// shadows, low sun, aerial fog matched to the horizon colour) ----
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // refreshed periodically in animate()
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc4d6e4, 680, 3300);
const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 9000);

const sun = new THREE.DirectionalLight(0xfff0da, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -640;
sun.shadow.camera.right = 640;
sun.shadow.camera.top = 640;
sun.shadow.camera.bottom = -640;
sun.shadow.camera.near = 200;
sun.shadow.camera.far = 3200;
sun.shadow.bias = -0.00035;
sun.shadow.normalBias = 2.4;
scene.add(sun);
scene.add(sun.target);
const hemisphere = new THREE.HemisphereLight(0xbcd9f2, 0x33482f, 0.95);
scene.add(hemisphere);

const world = buildArchipelago(scene);
const aircraft = buildAircraft();
scene.add(aircraft.plane);
const cockpitParts = buildCockpit();
cockpitParts.cockpit.position.set(0, 1.35, -1.7);
aircraft.plane.add(cockpitParts.cockpit);
const markers = buildMissionMarkers(scene);
const audio = new CourierAudio();

const SUN_MODES = {
  dawn: {
    sunColour: 0xffe0b8, sunIntensity: 2.7, direction: new THREE.Vector3(0.72, 0.34, -0.42),
    hemiSky: 0xbcd9f2, hemiGround: 0x33482f, hemiIntensity: 0.95,
    fog: 0xc9d9e6, fogNear: 680, fogFar: 3300,
    skyTop: 0x35648f, skyMid: 0x7fa8c8, skyLow: 0xf2ddba, skySun: 0xffe3b0,
  },
  sunset: {
    sunColour: 0xff9a4e, sunIntensity: 3.3, direction: new THREE.Vector3(-0.85, 0.17, -0.38),
    hemiSky: 0xffc9a3, hemiGround: 0x2c3a2e, hemiIntensity: 0.92,
    fog: 0xc98a5e, fogNear: 550, fogFar: 2700,
    skyTop: 0x2e4a72, skyMid: 0x9a7a8c, skyLow: 0xffb877, skySun: 0xffb35c,
  },
};
let sunDirection = SUN_MODES.dawn.direction.clone().normalize();

function applySunMode(name) {
  const mode = SUN_MODES[name];
  sun.color.setHex(mode.sunColour);
  sun.intensity = mode.sunIntensity;
  sunDirection = mode.direction.clone().normalize();
  hemisphere.color.setHex(mode.hemiSky);
  hemisphere.groundColor.setHex(mode.hemiGround);
  hemisphere.intensity = mode.hemiIntensity;
  scene.fog.color.setHex(mode.fog);
  scene.fog.near = mode.fogNear;
  scene.fog.far = mode.fogFar;
  const uniforms = world.skyMaterial.uniforms;
  uniforms.sunDirection.value.copy(sunDirection);
  uniforms.topColour.value.setHex(mode.skyTop);
  uniforms.midColour.value.setHex(mode.skyMid);
  uniforms.lowColour.value.setHex(mode.skyLow);
  uniforms.sunColour.value.setHex(mode.skySun);
}
applySunMode('dawn');

// ---- Flight state ----
const flight = {
  position: new THREE.Vector3(0, 96, 640),
  heading: 0, pitch: 0.03, roll: 0,
  speed: 52, throttle: 0.62,
  fuel: 100, hull: 100, score: 0, elapsed: 0,
  verticalSpeed: 0, airborne: true,
  get speedKmh() { return this.speed * 3.6; },
  get altitude() { return this.position.y; },
};
const mission = { index: 0, ring: 0, parcelAway: false, finished: false };
let gameState = 'title'; // title | flying | paused | map | ended
let cameraMode = 'chase';
let fallingParcel = null;
const keys = {};
const touchSteer = { pitch: 0, roll: 0 };

function resetFlight() {
  flight.position.set(0, 96, 640);
  flight.heading = 0;
  flight.pitch = 0.03;
  flight.roll = 0;
  flight.speed = 52;
  flight.throttle = 0.62;
  flight.fuel = 100;
  flight.hull = 100;
  flight.score = 0;
  flight.elapsed = 0;
  flight.airborne = true;
  mission.index = 0;
  mission.ring = 0;
  mission.parcelAway = false;
  mission.finished = false;
  markers.rings.forEach((ring) => { ring.userData.passed = false; ring.visible = true; });
  aircraft.parcel.visible = true;
  if (fallingParcel) { scene.remove(fallingParcel.group); fallingParcel = null; }
  applySunMode('dawn');
}

function forwardVector() {
  const headingRad = flight.heading * Math.PI / 180;
  return new THREE.Vector3(
    Math.sin(headingRad) * Math.cos(flight.pitch),
    Math.sin(flight.pitch),
    -Math.cos(headingRad) * Math.cos(flight.pitch));
}

function currentTarget() {
  if (mission.index === 0) {
    const ring = RING_ROUTE[mission.ring];
    return new THREE.Vector3(ring.x, ring.y, ring.z);
  }
  if (mission.index === 1) return new THREE.Vector3(DROP_ZONE.x, 90, DROP_ZONE.z);
  return new THREE.Vector3(RUNWAY.x, RUNWAY.elevation + 6, 60);
}

function endFlight(won, title, text) {
  if (mission.finished) return;
  mission.finished = true;
  gameState = 'ended';
  const timeBonus = won ? Math.max(0, Math.round(900 - flight.elapsed * 1.6)) : 0;
  const fuelBonus = won ? Math.round(flight.fuel * 6) : 0;
  const hullBonus = won ? Math.round(flight.hull * 6) : 0;
  flight.score += timeBonus + fuelBonus + hullBonus;
  document.getElementById('endTitle').textContent = title;
  document.getElementById('endSub').textContent = won ? 'MAIL DELIVERED · EMBER COAST COURIER' : 'EMBER COAST COURIER';
  document.getElementById('endText').innerHTML =
    `${text}<br><br>Score <b>${flight.score.toLocaleString('en-US')}</b>`
    + (won ? ` (time +${timeBonus} · fuel +${fuelBonus} · hull +${hullBonus})` : '')
    + `<br>Time ${Math.floor(flight.elapsed / 60)}:${String(Math.floor(flight.elapsed % 60)).padStart(2, '0')}`
    + ` · Fuel ${Math.round(flight.fuel)}% · Hull ${Math.round(flight.hull)}%`;
  document.getElementById('endOverlay').style.display = 'flex';
  if (won) audio.fanfare(); else audio.sadTrombone();
}

function damageHull(amount, reason) {
  flight.hull = Math.max(0, flight.hull - amount);
  audio.thud(Math.min(1, amount / 30));
  if (flight.hull <= 0) {
    endFlight(false, 'The courier is down',
      `The hull gave out (${reason}). The Gull Rock kettle will have to wait for the ferry.`);
  } else if (amount >= 6) {
    showBanner(`Hull ${Math.round(flight.hull)}% — ${reason}`, 1.8);
  }
}

function dropParcel() {
  if (mission.index !== 1 || mission.parcelAway || !flight.airborne) return;
  mission.parcelAway = true;
  aircraft.parcel.visible = false;
  const group = aircraft.parcel.clone();
  group.visible = true;
  group.position.copy(flight.position).add(new THREE.Vector3(0, -3, 0));
  scene.add(group);
  const parachute = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.8, 14, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.9, side: THREE.DoubleSide }));
  parachute.position.y = 3.4;
  parachute.visible = false;
  group.add(parachute);
  fallingParcel = {
    group, parachute, age: 0,
    velocity: forwardVector().multiplyScalar(flight.speed * 0.92),
  };
  audio.parcelWhistle();
  showBanner('Parcel away!', 1.6);
}

function updateFallingParcel(delta) {
  if (!fallingParcel) return;
  const parcel = fallingParcel;
  parcel.age += delta;
  if (parcel.age > 0.9) parcel.parachute.visible = true;
  const terminalSink = parcel.parachute.visible ? -7.5 : -46;
  parcel.velocity.y = Math.max(terminalSink, parcel.velocity.y - 22 * delta);
  parcel.velocity.x *= (1 - delta * (parcel.parachute.visible ? 0.55 : 0.06));
  parcel.velocity.z *= (1 - delta * (parcel.parachute.visible ? 0.55 : 0.06));
  parcel.group.position.addScaledVector(parcel.velocity, delta);
  parcel.group.rotation.z = Math.sin(parcel.age * 1.8) * 0.16;
  const ground = Math.max(terrainHeight(parcel.group.position.x, parcel.group.position.z), 0);
  if (parcel.group.position.y <= ground + 1) {
    parcel.group.position.y = ground + 1;
    const result = parcelLandingScore(parcel.group.position);
    if (result.delivered) {
      flight.score += result.points;
      mission.index = 2;
      showBanner(`Delivered! +${result.points}`, 2.6);
      audio.ringChime();
    } else {
      showBanner(`Parcel missed by ${Math.round(result.distance - DROP_ZONE.radius)} m — fly home anyway`, 3);
      mission.index = 2;
      audio.sadTrombone();
    }
    fallingParcel = null;
  }
}

// ---- Flight model ----
function stepFlight(delta) {
  flight.elapsed += delta;
  const pitchInput = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0) + touchSteer.pitch;
  const rollInput = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0) + touchSteer.roll;
  const rudder = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0);
  if (keys.KeyW || keys.ShiftLeft) flight.throttle = Math.min(1, flight.throttle + delta * 0.55);
  if (keys.KeyS || keys.ControlLeft) flight.throttle = Math.max(0, flight.throttle - delta * 0.55);
  if (flight.fuel <= 0) flight.throttle = Math.max(0, flight.throttle - delta * 0.4);
  flight.fuel = Math.max(0, flight.fuel - delta * (0.10 + flight.throttle * 0.30));

  const authority = Math.min(1, flight.speed / 34);
  flight.pitch = THREE.MathUtils.clamp(
    flight.pitch + pitchInput * delta * 0.85 * authority, -0.62, 0.58);
  if (!pitchInput) flight.pitch *= (1 - delta * 0.35);
  const targetRoll = rollInput * 0.95;
  flight.roll += (targetRoll - flight.roll) * Math.min(1, delta * 3.2);
  flight.heading = (flight.heading
    + (Math.sin(flight.roll) * 34 + rudder * 9) * delta * authority + 360) % 360;

  const targetSpeed = 16 + flight.throttle * 72;
  flight.speed += (targetSpeed - flight.speed) * Math.min(1, delta * 0.5);
  flight.speed -= Math.sin(flight.pitch) * 20 * delta;      // climbs bleed speed
  flight.speed = Math.max(9, flight.speed);
  if (flight.speed < 25 && flight.airborne) {               // stall: nose drops
    flight.pitch = Math.max(-0.5, flight.pitch - delta * 0.7);
    if (Math.random() < delta * 2) showBanner('Stall — nose down, add power!', 1.2);
  }

  const previous = flight.position.clone();
  const velocity = forwardVector().multiplyScalar(flight.speed);
  if (flight.speed < 30) velocity.y -= (30 - flight.speed) * 0.55; // mushy sink
  flight.verticalSpeed = velocity.y;
  flight.position.addScaledVector(velocity, delta);
  flight.position.y = Math.min(flight.position.y, 620);
  const range = Math.hypot(flight.position.x, flight.position.z);
  if (range > 2500) { // soft world edge: nudge the nose home
    flight.heading = (Math.atan2(-flight.position.x, flight.position.z) * 180 / Math.PI + 360) % 360;
    showBanner('Open sea — turning back to the coast', 1.6);
  }

  // Ground contact: landing, rolling, or a hull-bending arrival.
  const ground = Math.max(terrainHeight(flight.position.x, flight.position.z), 0);
  const gearHeight = ground + 4.3;
  if (flight.position.y <= gearHeight) {
    const sink = -flight.verticalSpeed;
    const wasAirborne = flight.airborne;
    flight.position.y = gearHeight;
    flight.airborne = false;
    if (wasAirborne && mission.index === 2) {
      const verdict = judgeTouchdown(flight);
      if (verdict.landed) {
        flight.score += verdict.points;
        endFlight(true, 'Mail delivered',
          `A gentle arrival on runway 27 (sink ${verdict.sink.toFixed(1)} m/s, landing +${verdict.points}). `
          + 'Rings threaded, parcel dropped, kettle on at Gull Rock.');
        return;
      }
      if (verdict.reason === 'hard') damageHull(16 + sink * 1.6, 'hard landing');
      else if (verdict.reason === 'fast') damageHull(9, 'too fast on touchdown');
      else damageHull(12, 'landed off the strip');
    } else if (wasAirborne) {
      if (ground <= 0.5) {
        damageHull(46, 'ditched in the sea');
        flight.speed *= 0.4;
      } else if (sink > 7) {
        damageHull(10 + sink * 1.5, 'heavy arrival');
      }
    }
    flight.pitch *= 0.6;
    flight.roll *= 0.6;
    flight.speed = Math.max(0, flight.speed - delta * (flight.throttle > 0.55 ? 2 : 14));
    if (flight.speed > 31 && flight.pitch > 0.04) flight.airborne = true; // rotate
    if (flight.speed < 2 && flight.fuel <= 0 && !mission.finished) {
      endFlight(false, 'Out of fuel', 'The tanks ran dry short of home. The mail walks the last mile.');
    }
  } else {
    flight.airborne = true;
  }

  // Mission progress.
  if (mission.index === 0) {
    const ring = markers.rings[mission.ring];
    if (ringCrossed(ring, previous, flight.position)) {
      ring.userData.passed = true;
      flight.score += 600;
      audio.ringChime();
      mission.ring += 1;
      if (mission.ring >= RING_ROUTE.length) {
        mission.index = 1;
        showBanner('Rings done — Gull Rock next, parcel ready (F)', 3);
      } else {
        showBanner(`Ring ${mission.ring} of 3 · +600`, 1.8);
      }
    }
  }
  updateFallingParcel(delta);
  audio.update(flight.throttle, flight.speedKmh, flight.airborne);
}

// ---- Camera ----
const cameraGoal = new THREE.Vector3();
function updateCamera(delta) {
  const headingRad = flight.heading * Math.PI / 180;
  const flatForward = new THREE.Vector3(Math.sin(headingRad), 0, -Math.cos(headingRad));
  cockpitParts.cockpit.visible = cameraMode === 'cockpit';
  aircraft.plane.visible = true;
  aircraft.plane.traverse((part) => {
    if (part.isMesh) {
      let node = part, inCockpit = false;
      while (node) { if (node === cockpitParts.cockpit) { inCockpit = true; break; } if (node === aircraft.parcel) { inCockpit = null; break; } node = node.parent; }
      if (inCockpit !== null) part.visible = cameraMode !== 'cockpit' || inCockpit;
    }
  });
  if (cameraMode === 'cockpit') {
    const eye = new THREE.Vector3(0, 1.35, -1.7);
    aircraft.plane.localToWorld(eye);
    camera.position.copy(eye);
    const look = flight.position.clone().addScaledVector(forwardVector(), 220);
    look.y += 4;
    camera.lookAt(look);
    camera.rotation.z += flight.roll;
  } else {
    cameraGoal.copy(flight.position)
      .addScaledVector(flatForward, -36)
      .add(new THREE.Vector3(Math.cos(headingRad) * 7, 12.5, Math.sin(headingRad) * 7));
    const minY = Math.max(terrainHeight(cameraGoal.x, cameraGoal.z), 0) + 5;
    cameraGoal.y = Math.max(cameraGoal.y, minY);
    if (delta === 0) camera.position.copy(cameraGoal);
    else camera.position.lerp(cameraGoal, Math.min(1, delta * 4.5));
    const look = flight.position.clone().addScaledVector(flatForward, 95);
    look.y = flight.position.y + 2.5;
    camera.lookAt(look);
    camera.rotation.z += flight.roll * 0.28;
  }
  // Shadow frustum rides with the plane.
  sun.position.copy(flight.position).addScaledVector(sunDirection, 1500);
  sun.target.position.copy(flight.position);
}

function syncAircraftMesh(elapsed) {
  aircraft.plane.position.copy(flight.position);
  aircraft.plane.rotation.order = 'YXZ';
  aircraft.plane.rotation.y = -flight.heading * Math.PI / 180;
  aircraft.plane.rotation.x = flight.pitch;
  aircraft.plane.rotation.z = -flight.roll;
  aircraft.propeller.rotation.z = elapsed * (6 + flight.throttle * 46);
  aircraft.beacon.material.emissiveIntensity = (elapsed % 1.1) < 0.12 ? 5 : 0.4;
  cockpitParts.yoke.rotation.z = -flight.roll * 0.8;
  cockpitParts.yoke.position.z = -1.02 - flight.pitch * 0.35;
  cockpitParts.throttleLever.rotation.x = -0.15 - flight.throttle * 0.65;
}

// ---- Input ----
window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(event.code)) {
    event.preventDefault();
  }
  keys[event.code] = true;
  if (event.code === 'KeyF') dropParcel();
  if (event.code === 'KeyC' && gameState === 'flying') {
    cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
    showBanner(cameraMode === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.1);
  }
  if (event.code === 'KeyM') showBanner(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.1);
  if ((event.code === 'KeyP' || event.code === 'Escape') && (gameState === 'flying' || gameState === 'paused')) {
    gameState = gameState === 'flying' ? 'paused' : 'flying';
    showBanner(gameState === 'paused' ? 'Paused — P to resume' : 'Flying', 1.4);
  }
  if (event.code === 'Tab' && (gameState === 'flying' || gameState === 'map')) {
    gameState = gameState === 'flying' ? 'map' : 'flying';
    document.getElementById('mapOverlay').style.display = gameState === 'map' ? 'flex' : 'none';
    if (gameState === 'map') drawRouteChart(flight, mission);
  }
  if (event.code === 'KeyR' && gameState !== 'title') startFlight();
});
window.addEventListener('keyup', (event) => { keys[event.code] = false; });

// Mouse drag steering for players who prefer it.
let dragSteer = null;
canvas.addEventListener('pointerdown', (event) => { dragSteer = { x: event.clientX, y: event.clientY }; });
window.addEventListener('pointerup', () => { dragSteer = null; touchSteer.pitch = 0; touchSteer.roll = 0; });
window.addEventListener('pointermove', (event) => {
  if (!dragSteer || gameState !== 'flying') return;
  touchSteer.roll = THREE.MathUtils.clamp((event.clientX - dragSteer.x) / 130, -1, 1);
  touchSteer.pitch = THREE.MathUtils.clamp((dragSteer.y - event.clientY) / 130, -1, 1);
});
function bindTouchButton(id, pitch, roll) {
  const button = document.getElementById(id);
  const on = (event) => { event.preventDefault(); touchSteer.pitch = pitch; touchSteer.roll = roll; };
  const off = () => { touchSteer.pitch = 0; touchSteer.roll = 0; };
  button.addEventListener('pointerdown', on);
  button.addEventListener('pointerup', off);
  button.addEventListener('pointerleave', off);
}
bindTouchButton('touchLeft', 0, -1);
bindTouchButton('touchRight', 0, 1);
bindTouchButton('touchUp', 1, 0);
bindTouchButton('touchDown', -1, 0);

function startFlight() {
  resetFlight();
  document.getElementById('titleOverlay').style.display = 'none';
  document.getElementById('endOverlay').style.display = 'none';
  document.getElementById('mapOverlay').style.display = 'none';
  gameState = 'flying';
  cameraMode = 'chase';
  audio.start();
  syncAircraftMesh(0);
  updateCamera(0);
  showBanner('Harbour ring ahead — thread all three!', 2.6);
}
document.getElementById('startButton').addEventListener('click', startFlight);
document.getElementById('restartButton').addEventListener('click', startFlight);

function resize() {
  const width = window.innerWidth, height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---- Deterministic screenshot poses (?shot=1..4), no debug UI ----
function applyShotPose(pose) {
  document.getElementById('titleOverlay').style.display = 'none';
  gameState = 'shot';
  if (pose === 1) {          // Cover: chase, plane large, ring + runway ahead
    flight.position.set(-48, 88, 402);
    flight.heading = 7; flight.pitch = 0.02; flight.roll = -0.14;
    flight.speed = 52; flight.throttle = 0.64;
    flight.fuel = 82; flight.hull = 100; flight.score = 0; flight.elapsed = 38;
    mission.index = 0; mission.ring = 0;
  } else if (pose === 2) {   // Cockpit, instruments lit, ring ahead
    flight.position.set(-268, 134, -348);
    flight.heading = 326; flight.pitch = 0.03; flight.roll = 0.10;
    flight.speed = 55; flight.throttle = 0.68;
    flight.fuel = 74; flight.hull = 100; flight.score = 600; flight.elapsed = 96;
    mission.index = 0; mission.ring = 1;
    markers.rings[0].userData.passed = true;
    cameraMode = 'cockpit';
  } else if (pose === 3) {   // Route chart + mission list + fuel/hull
    flight.position.set(-618, 196, -706);
    flight.heading = 322; flight.pitch = 0.02; flight.roll = -0.18;
    flight.speed = 54; flight.throttle = 0.66;
    flight.fuel = 63; flight.hull = 86; flight.score = 1800; flight.elapsed = 214;
    mission.index = 1; mission.ring = 3;
    markers.rings.forEach((ring) => { ring.userData.passed = true; });
    document.getElementById('mapOverlay').style.display = 'flex';
  } else if (pose === 4) {   // Sunset final approach to the runway
    flight.position.set(16, 80, 548);
    flight.heading = 359; flight.pitch = -0.055; flight.roll = 0.06;
    flight.speed = 41; flight.throttle = 0.34;
    flight.fuel = 37; flight.hull = 92; flight.score = 3650; flight.elapsed = 342;
    mission.index = 2; mission.ring = 3;
    markers.rings.forEach((ring) => { ring.userData.passed = true; });
    aircraft.parcel.visible = false;
    applySunMode('sunset');
  }
  syncAircraftMesh(1.25);
  updateCamera(0);
  drawCockpitPanel(cockpitParts, flight);
  if (pose === 3) drawRouteChart(flight, mission);
}
if (shotPose >= 1 && shotPose <= 4) applyShotPose(shotPose);
else { syncAircraftMesh(0); updateCamera(0); }

// ---- Main loop ----
const clock = new THREE.Clock();
let panelTimer = 0;
let minimapTimer = 0;
let shotFrames = 0;
let frameCount = 0;
function animate() {
  // Screenshot poses freeze after enough frames for shadows/water to settle,
  // so software renderers are not asked to sustain the full loop.
  if (gameState === 'shot' && ++shotFrames > 14) {
    renderer.render(scene, camera);
    window.__emberShotFrozen = true;
    return;
  }
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  if (gameState === 'flying') stepFlight(delta);
  if (gameState !== 'shot') syncAircraftMesh(elapsed);
  else aircraft.propeller.rotation.z = elapsed * 30;
  updateArchipelago(world, elapsed, gameState === 'flying' ? delta : 0);
  updateMissionMarkers(markers, elapsed, mission.index, mission.ring);
  if (gameState !== 'shot') updateCamera(gameState === 'flying' ? delta : 0.016);
  if (++frameCount % 6 === 1) renderer.shadowMap.needsUpdate = true;
  updateHud(flight, mission, currentTarget());
  minimapTimer -= delta;
  if (minimapTimer <= 0) { drawMinimap(flight, mission); minimapTimer = 0.25; }
  panelTimer -= delta;
  if (cameraMode === 'cockpit' && panelTimer <= 0) {
    drawCockpitPanel(cockpitParts, flight);
    panelTimer = 0.22;
  }
  renderer.render(scene, camera);
}
animate();
window.__emberReady = true;
