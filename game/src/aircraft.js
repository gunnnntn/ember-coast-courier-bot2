// aircraft.js — the mail plane: a high-wing island courier with a weathered cream-and-ember
// skin (panel lines, rivets, oil streaks), a blurred propeller disc, lit
// cabin windows, navigation strobes and a parcel slung under the belly.
// The cockpit is a separate interior group with a live-drawn instrument
// panel, shown only in cockpit view. Nose points along -Z.

import { canvasTexture, aircraftSkinTexture, woodTexture } from './textures.js';

export function buildAircraft() {
  const plane = new THREE.Group();
  const skinCanvas = aircraftSkinTexture('#e9e0ca', '#c8542a');
  const skin = new THREE.MeshStandardMaterial({
    map: canvasTexture(skinCanvas, 2, 1), roughness: 0.42, metalness: 0.3,
  });
  const emberPaint = new THREE.MeshStandardMaterial({
    color: 0xc8542a, roughness: 0.46, metalness: 0.28,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x2e3438, roughness: 0.45, metalness: 0.7,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x9fd4e8, roughness: 0.08, metalness: 0.85,
    emissive: 0xffb35c, emissiveIntensity: 0.35,
  });

  // Fuselage: tapered cylinder with a rounded nose cowl and tail cone.
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 0.72, 11.5, 18), skin);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  plane.add(fuselage);
  const cowl = new THREE.Mesh(new THREE.SphereGeometry(1.58, 18, 14), emberPaint);
  cowl.scale.set(1, 1, 0.85);
  cowl.position.z = -5.6;
  cowl.castShadow = true;
  plane.add(cowl);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.72, 3.4, 14), skin);
  tailCone.rotation.x = -Math.PI / 2;
  tailCone.position.z = 7.2;
  plane.add(tailCone);

  // Cabin glazing: windscreen plus a row of warm-lit windows each side.
  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.5, 0.18), glass);
  windscreen.position.set(0, 1.05, -3.55);
  windscreen.rotation.x = -0.42;
  plane.add(windscreen);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const windowPane = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.85), glass);
      windowPane.position.set(side * 1.52, 0.72, -2.4 + i * 1.55);
      windowPane.rotation.y = side * Math.PI / 2;
      plane.add(windowPane);
    }
  }

  // High wing with ember tips, struts down to the fuselage.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.34, 2.9), skin);
  wing.position.set(0, 1.72, -1.1);
  wing.castShadow = true;
  plane.add(wing);
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.38, 2.9), emberPaint);
    tip.position.set(side * 7.0, 1.72, -1.1);
    plane.add(tip);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 5.6, 6), darkMetal);
    strut.position.set(side * 2.9, 0.45, -1.1);
    strut.rotation.z = side * 1.02;
    plane.add(strut);
    // Navigation lights: red port, green starboard.
    const navLight = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6),
      new THREE.MeshStandardMaterial({
        color: side < 0 ? 0xff3b30 : 0x2ee66b,
        emissive: side < 0 ? 0xff3b30 : 0x2ee66b, emissiveIntensity: 3.4,
      }));
    navLight.position.set(side * 7.85, 1.72, -1.1);
    plane.add(navLight);
  }

  // Tail feathers.
  const tailplane = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.26, 2.0), skin);
  tailplane.position.set(0, 0.55, 8.3);
  tailplane.castShadow = true;
  plane.add(tailplane);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.1, 2.3), emberPaint);
  fin.position.set(0, 1.9, 8.35);
  fin.castShadow = true;
  plane.add(fin);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xff5040, emissive: 0xff3020, emissiveIntensity: 3 }));
  beacon.position.set(0, 3.55, 8.35);
  plane.add(beacon);

  // Propeller: spinner, two blades and a translucent blur disc.
  const propeller = new THREE.Group();
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.5, 12), emberPaint);
  spinner.rotation.x = -Math.PI / 2;
  propeller.add(spinner);
  for (const flip of [0, Math.PI]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.6, 0.12), darkMetal);
    blade.position.y = 2.1;
    const holder = new THREE.Group();
    holder.rotation.z = flip + 0.5;
    holder.add(blade);
    propeller.add(holder);
  }
  const blurDisc = new THREE.Mesh(new THREE.CircleGeometry(4.55, 36),
    new THREE.MeshBasicMaterial({
      color: 0x22282e, transparent: true, opacity: 0.20, side: THREE.DoubleSide,
      depthWrite: false,
    }));
  propeller.add(blurDisc);
  propeller.position.z = -7.15;
  plane.add(propeller);

  // Fixed landing gear with spats and a tail wheel.
  const tyre = new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.95 });
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.6, 6), darkMetal);
    leg.position.set(side * 1.7, -2.2, -2.2);
    leg.rotation.z = side * 0.35;
    plane.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.55, 16), tyre);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 2.15, -3.35, -2.2);
    wheel.castShadow = true;
    plane.add(wheel);
    const spat = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 8), emberPaint);
    spat.scale.set(0.42, 0.85, 1.25);
    spat.position.set(side * 2.15, -3.0, -2.2);
    plane.add(spat);
  }
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10), tyre);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, -0.85, 8.6);
  plane.add(tailWheel);

  // The Gull Rock parcel slung under the belly, canvas-wrapped and roped.
  const parcel = new THREE.Group();
  const parcelBox = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.25, 2.3),
    new THREE.MeshStandardMaterial({ map: canvasTexture(woodTexture()), roughness: 0.95 }));
  parcelBox.castShadow = true;
  parcel.add(parcelBox);
  const ropeMaterial = new THREE.MeshStandardMaterial({ color: 0x8a6f45, roughness: 1 });
  for (const offset of [-0.6, 0.6]) {
    const rope = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.07, 6, 18), ropeMaterial);
    rope.position.z = offset;
    rope.scale.set(0.85, 0.68, 1);
    parcel.add(rope);
  }
  parcel.position.set(0, -2.15, 0.4);
  plane.add(parcel);

  plane.traverse((part) => { if (part.isMesh) part.castShadow = part.castShadow || false; });
  return { plane, propeller, parcel, beacon };
}

// ---- Cockpit interior with a live instrument panel ----
export function buildCockpit() {
  const cockpit = new THREE.Group();
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = 1024;
  panelCanvas.height = 512;
  const panelTexture = canvasTexture(panelCanvas);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 1.22),
    new THREE.MeshStandardMaterial({ map: panelTexture, roughness: 0.7, metalness: 0.2 }));
  panel.position.set(0, -1.02, -1.78);
  panel.rotation.x = -0.10;
  cockpit.add(panel);
  const glareShield = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.95 }));
  glareShield.position.set(0, -0.36, -1.82);
  glareShield.rotation.x = -0.10;
  cockpit.add(glareShield);
  // Windscreen pillars framing the view.
  const pillarMaterial = new THREE.MeshStandardMaterial({ color: 0x8a3d20, roughness: 0.6, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.6, 0.14), pillarMaterial);
    pillar.position.set(side * 1.52, 0.55, -1.72);
    pillar.rotation.x = 0.35;
    pillar.rotation.z = side * -0.12;
    cockpit.add(pillar);
  }
  const centrePost = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.4, 0.1), pillarMaterial);
  centrePost.position.set(0, 0.65, -1.85);
  centrePost.rotation.x = 0.35;
  cockpit.add(centrePost);
  // Yoke and throttle quadrant.
  const yoke = new THREE.Group();
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 8),
    new THREE.MeshStandardMaterial({ color: 0x2e3438, roughness: 0.5, metalness: 0.6 }));
  column.rotation.x = 1.1;
  yoke.add(column);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.85 }));
  wheel.position.set(0, 0.18, 0.42);
  yoke.add(wheel);
  yoke.position.set(-0.55, -1.12, -1.02);
  cockpit.add(yoke);
  const quadrant = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.9, 1.3),
    new THREE.MeshStandardMaterial({ color: 0x2e3438, roughness: 0.6, metalness: 0.4 }));
  quadrant.position.set(0.78, -1.42, -0.92);
  cockpit.add(quadrant);
  const throttleLever = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.85, 8),
    new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.7, roughness: 0.35 }));
  throttleLever.position.set(0.78, -0.92, -1.08);
  throttleLever.rotation.x = -0.5;
  cockpit.add(throttleLever);
  const throttleKnob = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xc8542a, roughness: 0.5 }));
  throttleKnob.position.set(0.78, -0.60, -1.24);
  cockpit.add(throttleKnob);
  cockpit.visible = false;
  return { cockpit, panelCanvas, panelTexture, yoke, throttleLever, throttleKnob };
}

function drawGauge(ctx, x, y, radius, label, valueText, fraction, warn) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 6.3);
  ctx.fillStyle = '#10161d';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = warn ? '#ff5040' : '#c8b98a';
  ctx.stroke();
  for (let tick = 0; tick <= 10; tick++) {
    const angle = Math.PI * 0.75 + tick / 10 * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * (radius - 14), y + Math.sin(angle) * (radius - 14));
    ctx.lineTo(x + Math.cos(angle) * (radius - 26), y + Math.sin(angle) * (radius - 26));
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#e8eef4';
    ctx.stroke();
  }
  const needle = Math.PI * 0.75 + Math.min(1, Math.max(0, fraction)) * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(needle) * (radius - 20), y + Math.sin(needle) * (radius - 20));
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#ffb35c';
  ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.3); ctx.fillStyle = '#e8eef4'; ctx.fill();
  ctx.fillStyle = '#9fd0ff';
  ctx.font = '700 30px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + radius * 0.58);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 40px Arial';
  ctx.fillText(valueText, x, y + radius * 0.92);
}

export function drawCockpitPanel(cockpitParts, flight) {
  const ctx = cockpitParts.panelCanvas.getContext('2d');
  ctx.fillStyle = '#232a31';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 60; i++) ctx.fillRect((i * 173) % 1024, (i * 97) % 512, 26, 3);
  ctx.fillStyle = '#c8b98a';
  for (const [x, y] of [[24, 24], [1000, 24], [24, 488], [1000, 488], [512, 24], [512, 488]]) {
    ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.3); ctx.fill();
  }
  drawGauge(ctx, 175, 215, 138, 'ALT m', String(Math.round(flight.altitude)), flight.altitude / 500, false);
  drawGauge(ctx, 512, 215, 138, 'SPEED', String(Math.round(flight.speedKmh)), flight.speedKmh / 320, false);
  drawGauge(ctx, 849, 215, 138, 'HEADING', String(Math.round(flight.heading)).padStart(3, '0') + '°', flight.heading / 360, false);
  drawGauge(ctx, 175, 430, 62, 'FUEL', Math.round(flight.fuel) + '%', flight.fuel / 100, flight.fuel < 22);
  drawGauge(ctx, 512, 430, 62, 'HULL', Math.round(flight.hull) + '%', flight.hull / 100, flight.hull < 35);
  drawGauge(ctx, 849, 430, 62, 'POWER', Math.round(flight.throttle * 100) + '%', flight.throttle, false);
  cockpitParts.panelTexture.needsUpdate = true;
}
