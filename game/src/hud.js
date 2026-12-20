// hud.js — HUD: big flight-data numerals, mission banner, fuel/hull/power bars, a
// heading compass strip, a target-direction arrow and the archipelago
// minimap / full route chart. Everything is DOM + 2D canvas over the 3D view
// so the numbers stay readable when a screenshot is shrunk to thumbnail size.

import { ISLANDS, DROP_ZONE, RUNWAY, terrainHeight } from './archipelago.js';
import { RING_ROUTE, MISSION_PLAN } from './missions.js';

const el = (id) => document.getElementById(id);

export function showBanner(text, seconds = 2.4) {
  const banner = el('banner');
  banner.textContent = text;
  banner.style.opacity = '1';
  clearTimeout(showBanner.timer);
  showBanner.timer = setTimeout(() => { banner.style.opacity = '0'; }, seconds * 1000);
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function compassStrip(heading) {
  const centre = Math.round(heading / 45);
  const parts = [];
  for (let offset = -3; offset <= 3; offset++) {
    const point = COMPASS_POINTS[((centre + offset) % 8 + 8) % 8];
    parts.push(offset === 0 ? '[' + point + ']' : point);
  }
  return parts.join('  ·  ');
}

export function updateHud(flight, mission, target) {
  el('altValue').textContent = Math.max(0, Math.round(flight.altitude));
  el('spdValue').textContent = Math.round(flight.speedKmh);
  el('hdgValue').textContent = String(Math.round(flight.heading) % 360).padStart(3, '0');
  el('compass').textContent = compassStrip(flight.heading);
  el('fuelFill').style.width = Math.max(0, flight.fuel) + '%';
  el('hullFill').style.width = Math.max(0, flight.hull) + '%';
  el('throttleFill').style.width = Math.round(flight.throttle * 100) + '%';
  el('fuelFill').style.filter = flight.fuel < 22 ? 'hue-rotate(-38deg) saturate(2)' : '';
  el('hullFill').style.filter = flight.hull < 35 ? 'hue-rotate(-70deg) saturate(2)' : '';
  el('scoreValue').textContent = flight.score.toLocaleString('en-US');
  const minutes = Math.floor(flight.elapsed / 60);
  const seconds = Math.floor(flight.elapsed % 60);
  el('timeValue').textContent = minutes + ':' + String(seconds).padStart(2, '0');

  const plan = MISSION_PLAN[Math.min(mission.index, 2)];
  el('missionTitle').textContent = plan.title;
  el('missionText').textContent = plan.text;
  const distance = target ? Math.round(flight.position.distanceTo(target)) : 0;
  if (mission.index === 0) {
    el('missionSub').textContent = `Ring ${mission.ring + 1} of 3 · ${RING_ROUTE[mission.ring].name} · ${distance} m`;
  } else if (mission.index === 1) {
    el('missionSub').textContent = mission.parcelAway
      ? 'Parcel away — watch it fall…'
      : `Gull Rock meadow · ${distance} m · press F over the green ring`;
  } else {
    el('missionSub').textContent = `Runway 27 · ${distance} m · gentle sink, under 215 km/h`;
  }

  // Arrow rotates to point at the target relative to the nose.
  const arrow = el('targetArrow');
  if (target) {
    const toTarget = Math.atan2(target.x - flight.position.x, -(target.z - flight.position.z));
    let relative = toTarget - flight.heading * Math.PI / 180;
    while (relative > Math.PI) relative -= Math.PI * 2;
    while (relative < -Math.PI) relative += Math.PI * 2;
    arrow.style.transform = `translateX(-50%) rotate(${relative}rad)`;
    arrow.style.opacity = Math.abs(relative) < 0.14 ? '0.35' : '1';
  }
}

function drawChart(canvas, flight, mission, detailed) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const world = 4600;
  const px = (x) => (x / world + 0.5) * w;
  const pz = (z) => (z / world + 0.5) * h;
  const sea = ctx.createLinearGradient(0, 0, 0, h);
  sea.addColorStop(0, '#175d82');
  sea.addColorStop(1, '#0e4066');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, w, h);
  // Landmasses sampled from the real heightfield.
  const step = detailed ? 9 : 7;
  for (let cy = 0; cy < h; cy += step) {
    for (let cx = 0; cx < w; cx += step) {
      const x = (cx / w - 0.5) * world;
      const z = (cy / h - 0.5) * world;
      const height = terrainHeight(x, z);
      if (height < 0.5) continue;
      ctx.fillStyle = height < 4 ? '#d8c08e' : height < 40 ? '#63904a'
        : height < 110 ? '#35663a' : '#5f5952';
      ctx.fillRect(cx, cy, step, step);
    }
  }
  // Route line: rings, drop, home.
  const routePoints = [
    ...RING_ROUTE.map((r) => ({ x: r.x, z: r.z })),
    { x: DROP_ZONE.x, z: DROP_ZONE.z },
    { x: RUNWAY.x, z: 0 },
  ];
  ctx.strokeStyle = 'rgba(255,210,60,0.85)';
  ctx.lineWidth = detailed ? 3 : 2;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(px(RUNWAY.x), pz(430));
  for (const point of routePoints) ctx.lineTo(px(point.x), pz(point.z));
  ctx.stroke();
  ctx.setLineDash([]);
  RING_ROUTE.forEach((ring, i) => {
    ctx.beginPath();
    ctx.arc(px(ring.x), pz(ring.z), detailed ? 11 : 7, 0, 6.3);
    ctx.fillStyle = mission.index > 0 || i < mission.ring ? '#7ce7a0'
      : i === mission.ring && mission.index === 0 ? '#ffd23c' : '#ffb35c';
    ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#5a3a10'; ctx.stroke();
    if (detailed) {
      ctx.fillStyle = '#fff';
      ctx.font = '800 13px Arial'; ctx.textAlign = 'center';
      ctx.fillText('R' + (i + 1), px(ring.x), pz(ring.z) + 4.5);
    }
  });
  ctx.beginPath();
  ctx.arc(px(DROP_ZONE.x), pz(DROP_ZONE.z), detailed ? 15 : 9, 0, 6.3);
  ctx.strokeStyle = '#7ce7a0'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#e8e4d8';
  ctx.fillRect(px(RUNWAY.x) - 3, pz(RUNWAY.zFar), 6, pz(RUNWAY.zNear) - pz(RUNWAY.zFar));
  if (detailed) {
    ctx.font = '700 15px Arial';
    ctx.textAlign = 'center';
    for (const island of ISLANDS) {
      ctx.fillStyle = 'rgba(6,24,42,0.55)';
      const label = island.name;
      ctx.fillRect(px(island.x) - ctx.measureText(label).width / 2 - 5, pz(island.z) + 12,
        ctx.measureText(label).width + 10, 20);
      ctx.fillStyle = '#ffe9b8';
      ctx.fillText(label, px(island.x), pz(island.z) + 27);
    }
  }
  // The plane, as a heading triangle.
  ctx.save();
  ctx.translate(px(flight.position.x), pz(flight.position.z));
  ctx.rotate(flight.heading * Math.PI / 180);
  ctx.beginPath();
  ctx.moveTo(0, detailed ? -13 : -9);
  ctx.lineTo(detailed ? 8 : 6, detailed ? 10 : 7);
  ctx.lineTo(0, detailed ? 5 : 3.5);
  ctx.lineTo(detailed ? -8 : -6, detailed ? 10 : 7);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = '#c8542a'; ctx.stroke();
  ctx.restore();
}

export function drawMinimap(flight, mission) {
  drawChart(el('minimap'), flight, mission, false);
}

export function drawRouteChart(flight, mission) {
  drawChart(el('routeMap'), flight, mission, true);
  const states = [
    mission.index > 0 ? 'done' : 'now',
    mission.index > 1 ? 'done' : mission.index === 1 ? 'now' : 'todo',
    mission.index > 2 ? 'done' : mission.index === 2 ? 'now' : 'todo',
  ];
  const labels = [
    `1 · Thread the 3 harbour rings (${Math.min(mission.ring + (mission.index > 0 ? 1 : 0), 3)}/3)`,
    '2 · Drop the parcel over Gull Rock village (F)',
    '3 · Land gently on Ember Coast runway 27',
  ];
  el('mapList').innerHTML = labels
    .map((label, i) => `<div class="${states[i]}">${states[i] === 'done' ? '✓' : states[i] === 'now' ? '➤' : '·'} ${label}</div>`)
    .join('') + `<div style="margin-top:8px;color:#cfe8ff">Fuel ${Math.round(flight.fuel)}% · Hull ${Math.round(flight.hull)}% · Score ${flight.score.toLocaleString('en-US')}</div>`;
}
