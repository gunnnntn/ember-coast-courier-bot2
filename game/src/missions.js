// missions.js — the dawn mail route: three harbour rings, a parcel drop over Gull Rock
// village, and the landing back home. This module owns the visible mission
// furniture (glowing rings, drop beacon, landing guide) and the pure
// pass/fail checks; main.js owns the flight state that feeds them.

import { DROP_ZONE, RUNWAY, terrainHeight } from './archipelago.js';

export const RING_ROUTE = [
  { x: 0, y: 92, z: 40, radius: 27, name: 'Harbour ring' },
  { x: -395, y: 128, z: -520, radius: 27, name: 'Kettle ring' },
  { x: -725, y: 148, z: -855, radius: 27, name: 'Gull approach ring' },
];

export const MISSION_PLAN = [
  { title: 'MISSION 1 OF 3', text: 'Fly through the glowing rings' },
  { title: 'MISSION 2 OF 3', text: 'Drop the parcel over Gull Rock village' },
  { title: 'MISSION 3 OF 3', text: 'Land on the Ember Coast runway' },
];

export function buildMissionMarkers(scene) {
  const rings = RING_ROUTE.map((spec, index) => {
    const group = new THREE.Group();
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(spec.radius, 2.1, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0xf25400 }));
    torus.castShadow = false;
    group.add(torus);
    const innerGlow = new THREE.Mesh(
      new THREE.CircleGeometry(spec.radius - 1, 40),
      new THREE.MeshBasicMaterial({
        color: 0xffc46b, transparent: true, opacity: 0.10,
        side: THREE.DoubleSide, depthWrite: false,
      }));
    group.add(innerGlow);
    // Chevrons on the rim so the ring reads as a target even at a distance.
    for (let i = 0; i < 8; i++) {
      const angle = i / 8 * Math.PI * 2;
      const chevron = new THREE.Mesh(new THREE.ConeGeometry(3.0, 7.5, 4),
        new THREE.MeshBasicMaterial({ color: 0xffd23c }));
      chevron.position.set(Math.cos(angle) * spec.radius, Math.sin(angle) * spec.radius, 0);
      chevron.rotation.z = angle - Math.PI / 2;
      group.add(chevron);
    }
    group.position.set(spec.x, spec.y, spec.z);
    // Face the incoming route direction so the pilot sees a full circle.
    const previous = index === 0 ? { x: 0, z: 620 } : RING_ROUTE[index - 1];
    group.lookAt(previous.x, spec.y, previous.z);
    group.userData = { ...spec, passed: false, torus, innerGlow };
    scene.add(group);
    return group;
  });

  // Drop beacon: a pulsing ground ring plus a translucent light column over
  // the Gull Rock meadow, visible from the last ring.
  const dropGroup = new THREE.Group();
  const dropGround = terrainHeight(DROP_ZONE.x, DROP_ZONE.z);
  const dropRing = new THREE.Mesh(
    new THREE.RingGeometry(DROP_ZONE.radius * 0.72, DROP_ZONE.radius, 48),
    new THREE.MeshBasicMaterial({
      color: 0x7ce7a0, transparent: true, opacity: 0.75,
      side: THREE.DoubleSide, depthWrite: false,
    }));
  dropRing.rotation.x = -Math.PI / 2;
  dropRing.position.set(DROP_ZONE.x, dropGround + 2.5, DROP_ZONE.z);
  dropGroup.add(dropRing);
  const dropColumn = new THREE.Mesh(
    new THREE.CylinderGeometry(DROP_ZONE.radius * 0.8, DROP_ZONE.radius * 0.8, 260, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x7ce7a0, transparent: true, opacity: 0.10,
      side: THREE.DoubleSide, depthWrite: false,
    }));
  dropColumn.position.set(DROP_ZONE.x, dropGround + 130, DROP_ZONE.z);
  dropGroup.add(dropColumn);
  dropGroup.visible = false;
  scene.add(dropGroup);

  // Landing guide: a row of floating chevrons down the final approach.
  const approachGroup = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const chevron = new THREE.Mesh(new THREE.ConeGeometry(2.7, 7, 4),
      new THREE.MeshBasicMaterial({ color: 0x2fb9e8 }));
    chevron.rotation.x = Math.PI; // point down at the glide path
    chevron.position.set(RUNWAY.x, 94 - i * 15, 505 - i * 95);
    approachGroup.add(chevron);
  }
  approachGroup.visible = false;
  scene.add(approachGroup);

  return { rings, dropGroup, dropRing, approachGroup };
}

export function updateMissionMarkers(markers, elapsed, activeMission, activeRing) {
  markers.rings.forEach((ring, index) => {
    const isActive = activeMission === 0 && index === activeRing;
    const pulse = isActive ? 1.55 + Math.sin(elapsed * 4.2) * 0.45 : 0.4;
    ring.userData.torus.material.color.setHex(ring.userData.passed ? 0x5a8a5f : (isActive ? 0xf25400 : 0xc96a30));
    ring.userData.innerGlow.material.opacity = ring.userData.passed ? 0.02 : (isActive ? 0.16 : 0.05);
    ring.rotation.z = elapsed * (isActive ? 0.25 : 0.05);
  });
  markers.dropGroup.visible = activeMission === 1;
  if (markers.dropGroup.visible) {
    const s = 1 + Math.sin(elapsed * 3) * 0.05;
    markers.dropRing.scale.set(s, s, 1);
  }
  markers.approachGroup.visible = activeMission === 2;
  if (markers.approachGroup.visible) {
    markers.approachGroup.children.forEach((chevron, i) => {
      chevron.position.y += Math.sin(elapsed * 2.4 + i) * 0.03;
    });
  }
}

// A ring counts when the plane crosses its plane inside the rim, either way.
export function ringCrossed(ring, previousPosition, position) {
  const centre = ring.position;
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(ring.quaternion);
  const before = previousPosition.clone().sub(centre).dot(normal);
  const after = position.clone().sub(centre).dot(normal);
  if (before === 0 || Math.sign(before) === Math.sign(after)) return false;
  const t = Math.abs(before) / (Math.abs(before) + Math.abs(after));
  const crossing = previousPosition.clone().lerp(position, t);
  return crossing.distanceTo(centre) < ring.userData.radius;
}

export function parcelLandingScore(parcelPosition) {
  const distance = Math.hypot(parcelPosition.x - DROP_ZONE.x, parcelPosition.z - DROP_ZONE.z);
  if (distance > DROP_ZONE.radius) return { delivered: false, distance, points: 0 };
  const accuracy = 1 - distance / DROP_ZONE.radius;
  return { delivered: true, distance, points: Math.round(400 + accuracy * 600) };
}

export function judgeTouchdown(flight) {
  const onStrip = Math.abs(flight.position.x - RUNWAY.x) < RUNWAY.halfWidth + 6
    && flight.position.z < RUNWAY.zNear + 30 && flight.position.z > RUNWAY.zFar - 30;
  if (!onStrip) return { landed: false, reason: 'off-strip' };
  const sink = -flight.verticalSpeed;
  if (sink > 9) return { landed: false, reason: 'hard', sink };
  if (flight.speedKmh > 215) return { landed: false, reason: 'fast', sink };
  const gentleness = Math.max(0, 1 - sink / 9);
  const centring = 1 - Math.abs(flight.position.x - RUNWAY.x) / (RUNWAY.halfWidth + 6);
  return {
    landed: true, sink,
    points: Math.round(500 + gentleness * 500 + centring * 300),
  };
}
