// archipelago.js — the Ember Coast archipelago: procedural island terrain with vertex-colour
// biomes, a fresnel sea with foam collars, a shader sky, the home village
// with lit windows, instanced pine forest, the lighthouse and the runway.
// terrainHeight() is shared with the flight model so collision, tree
// placement and the minimap all agree about the ground.

import {
  seededRandom, canvasTexture, normalMapFrom, groundDetailTexture,
  plasterTexture, roofTileTexture, stoneTexture, woodTexture,
  foliageTexture, cloudTexture, foamTexture, softDiscTexture,
  roughnessTexture, runwayTexture,
} from './textures.js';

export const RUNWAY = { x: 0, zNear: 290, zFar: -290, elevation: 16, halfWidth: 26 };
export const DROP_ZONE = { x: -905, z: -985, radius: 130 };
export const ISLANDS = [
  { name: 'Ember Coast', x: 0, z: 0, radius: 560 },
  { name: 'Gull Rock', x: -980, z: -1080, radius: 470 },
  { name: 'Lantern Cay', x: 960, z: -660, radius: 360 },
  { name: 'Far Ember', x: 1420, z: 820, radius: 520 },
  { name: 'Kettle Islet', x: -640, z: 700, radius: 300 },
  { name: 'South Shoal', x: 640, z: 980, radius: 340 },
];

const PEAKS = [
  { x: -170, z: -700, amp: 148, sigma: 320 },
  { x: 330, z: -430, amp: 92, sigma: 264 },
  { x: -430, z: 260, amp: 74, sigma: 264 },
  { x: 60, z: 90, amp: 52, sigma: 448 },
  { x: -980, z: -1150, amp: 168, sigma: 344 },
  { x: -760, z: -900, amp: 80, sigma: 240 },
  { x: 960, z: -700, amp: 128, sigma: 272 },
  { x: 1420, z: 820, amp: 142, sigma: 400 },
  { x: -640, z: 700, amp: 86, sigma: 240 },
  { x: 640, z: 980, amp: 78, sigma: 264 },
  { x: -1550, z: -250, amp: 96, sigma: 304 },
  { x: 1750, z: -250, amp: 104, sigma: 336 },
];

function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const hash = (a, b) => {
    let n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return hash(xi, zi) * (1 - u) * (1 - v) + hash(xi + 1, zi) * u * (1 - v)
    + hash(xi, zi + 1) * (1 - u) * v + hash(xi + 1, zi + 1) * u * v;
}

function ridgedFbm(x, z) {
  let sum = 0, amp = 0.55, freq = 1;
  for (let octave = 0; octave < 4; octave++) {
    const n = valueNoise(x * freq, z * freq);
    sum += amp * (1 - Math.abs(2 * n - 1));
    amp *= 0.5;
    freq *= 2.13;
  }
  return sum;
}

function smoothBlend(distance, inner, outer) {
  const t = Math.min(1, Math.max(0, (distance - inner) / (outer - inner)));
  return t * t * (3 - 2 * t);
}

export function terrainHeight(x, z) {
  let height = -27;
  for (const peak of PEAKS) {
    const dx = x - peak.x, dz = z - peak.z;
    height += peak.amp * Math.exp(-(dx * dx + dz * dz) / (2 * peak.sigma * peak.sigma));
  }
  const relief = ridgedFbm(x * 0.0016 + 7.3, z * 0.0016 - 2.1);
  height += (relief - 0.52) * 64 * Math.min(1, Math.max(0, (height + 6) / 70));
  // Flatten the airfield strip and its apron.
  const alongStrip = z > 350 ? (z - 350) * 0.42 : Math.abs(z) - 350;
  const runwayDist = Math.max(Math.abs(x - RUNWAY.x) - 70, alongStrip);
  height = RUNWAY.elevation + (height - RUNWAY.elevation) * smoothBlend(runwayDist, 0, 210);
  // Village plateau east of the runway, and the Gull Rock drop meadow.
  const villageDist = Math.hypot(x - 285, z - 10);
  height = 21 + (height - 21) * smoothBlend(villageDist, 150, 330);
  const meadowDist = Math.hypot(x - DROP_ZONE.x, z - DROP_ZONE.z);
  height = 24 + (height - 24) * smoothBlend(meadowDist, 90, 260);
  return height;
}

function biomeColour(height, slope, patch) {
  const c = new THREE.Color();
  if (height < 1.2) c.setHex(0xc9b183);                       // wet sand
  else if (height < 4) c.setHex(0xd8c08e);                    // dry sand
  else if (height < 34) c.setHex(0x527c3e);                   // meadow
  else if (height < 78) c.setHex(0x416c36);                   // grass hills
  else if (height < 128) c.setHex(0x2d5a33);                  // forest floor
  else c.setHex(0x2c5233);                                    // deep forest
  if (slope > 0.42) {                                         // exposed rock strata
    const strata = 0.5 + 0.5 * Math.sin(height * 0.55);
    c.lerp(new THREE.Color(0x5f5952).offsetHSL(0, 0, strata * 0.05 - 0.025),
      Math.min(1, (slope - 0.42) * 2.4));
  }
  if (height > 188 && slope < 0.75) c.lerp(new THREE.Color(0xe9eef2), Math.min(1, (height - 188) / 26));
  if (height < 26 && patch > 0.72) c.lerp(new THREE.Color(0x8aa653), 0.45); // field patches
  const shade = 0.9 + patch * 0.18;
  c.multiplyScalar(shade);
  return c;
}

function buildTerrain(scene) {
  const size = 4600, segments = 230;
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const h = terrainHeight(x, z);
    position.setY(i, h);
    const slope = Math.abs(terrainHeight(x + 14, z) - h) / 14
      + Math.abs(terrainHeight(x, z + 14) - h) / 14;
    const patch = valueNoise(x * 0.004 + 31, z * 0.004 - 17);
    const colour = biomeColour(h, slope, patch);
    colours[i * 3] = colour.r; colours[i * 3 + 1] = colour.g; colours[i * 3 + 2] = colour.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const detailCanvas = groundDetailTexture();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, color: 0xd6dbc9,
    map: canvasTexture(detailCanvas, 170, 170),
    normalMap: canvasTexture(normalMapFrom(detailCanvas, 1.3), 170, 170, false),
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: canvasTexture(roughnessTexture(), 60, 60, false),
    roughness: 1, metalness: 0,
  });
  const terrain = new THREE.Mesh(geometry, material);
  terrain.receiveShadow = true;
  scene.add(terrain);
  return terrain;
}

function buildSea(scene) {
  const geometry = new THREE.PlaneGeometry(7600, 7600, 90, 90);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  const shallow = new THREE.Color(0x237a8c), mid = new THREE.Color(0x175d82), deep = new THREE.Color(0x0e4066);
  for (let i = 0; i < position.count; i++) {
    const depth = -terrainHeight(position.getX(i), position.getZ(i));
    const colour = depth < 7 ? shallow.clone().lerp(mid, Math.max(0, depth) / 7)
      : mid.clone().lerp(deep, Math.min(1, (depth - 7) / 26));
    colours[i * 3] = colour.r; colours[i * 3 + 1] = colour.g; colours[i * 3 + 2] = colour.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const rippleCanvas = groundDetailTexture();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, color: 0xd6dbc9, roughness: 0.09, metalness: 0.05,
    normalMap: canvasTexture(normalMapFrom(rippleCanvas, 1.6), 240, 240, false),
    normalScale: new THREE.Vector2(0.7, 0.7),
    transparent: true, opacity: 0.97,
  });
  const sea = new THREE.Mesh(geometry, material);
  sea.position.y = 0;
  sea.receiveShadow = true;
  scene.add(sea);

  // Foam collars hugging each island shoreline, two animated layers.
  const foam = canvasTexture(foamTexture(), 26, 1);
  const foamMaterial = new THREE.MeshBasicMaterial({
    map: foam, transparent: true, opacity: 0.85, depthWrite: false,
  });
  const collars = [];
  for (const island of ISLANDS) {
    for (let layer = 0; layer < 2; layer++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(island.radius * (0.86 + layer * 0.07),
          island.radius * (0.93 + layer * 0.07), 72),
        foamMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(island.x, 0.35 + layer * 0.22, island.z);
      scene.add(ring);
      collars.push(ring);
    }
  }
  return { sea, collars, foamMaterial };
}

export function buildSky(scene) {
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      sunDirection: { value: new THREE.Vector3(0.58, 0.42, -0.42).normalize() },
      topColour: { value: new THREE.Color(0x35648f) },
      midColour: { value: new THREE.Color(0x7fa8c8) },
      lowColour: { value: new THREE.Color(0xf2ddba) },
      sunColour: { value: new THREE.Color(0xffe3b0) },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir;
      uniform vec3 sunDirection, topColour, midColour, lowColour, sunColour;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){
        float h = clamp(vDir.y, -0.08, 1.0);
        vec3 col = mix(lowColour, midColour, smoothstep(0.0, 0.22, h));
        col = mix(col, topColour, smoothstep(0.18, 0.72, h));
        float s = max(dot(normalize(vDir), sunDirection), 0.0);
        col += sunColour * (pow(s, 900.0) * 3.2 + pow(s, 90.0) * 0.55 + pow(s, 8.0) * 0.16);
        col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4300, 32, 18), skyMaterial);
  scene.add(sky);

  const cloudMap = canvasTexture(cloudTexture());
  const clouds = new THREE.Group();
  const rand = seededRandom(5150);
  for (let i = 0; i < 42; i++) {
    const material = new THREE.SpriteMaterial({
      map: cloudMap, transparent: true, opacity: 0.5 + rand() * 0.35,
      depthWrite: false, fog: false,
    });
    const cloud = new THREE.Sprite(material);
    const angle = rand() * Math.PI * 2, radius = 700 + rand() * 2400;
    cloud.position.set(Math.cos(angle) * radius, 330 + rand() * 260, Math.sin(angle) * radius);
    const width = 420 + rand() * 620;
    cloud.scale.set(width, width * 0.34, 1);
    clouds.add(cloud);
  }
  scene.add(clouds);
  return { skyMaterial, clouds };
}

function houseWallTextures(tint, seed) {
  const rand = seededRandom(seed);
  const wall = plasterTexture(tint);
  const glow = document.createElement('canvas');
  glow.width = glow.height = 256;
  const wctx = wall.getContext('2d');
  const gctx = glow.getContext('2d');
  gctx.fillStyle = '#000';
  gctx.fillRect(0, 0, 256, 256);
  for (let floor = 0; floor < 2; floor++) {
    for (let col = 0; col < 3; col++) {
      const x = 26 + col * 78, y = 34 + floor * 104, w = 40, h = 62;
      const lit = rand() < 0.46;
      wctx.fillStyle = '#e8e0cc'; wctx.fillRect(x - 4, y - 4, w + 8, h + 8);   // frame
      wctx.fillStyle = lit ? '#ffb35c' : '#2c4258'; wctx.fillRect(x, y, w, h); // glass
      wctx.fillStyle = 'rgba(240,235,220,0.9)';
      wctx.fillRect(x + w / 2 - 2, y, 4, h); wctx.fillRect(x, y + h / 2 - 2, w, 4); // mullions
      wctx.fillStyle = '#5a4a38'; wctx.fillRect(x - 7, y + h + 4, w + 14, 6);   // sill
      if (lit) { gctx.fillStyle = '#ffa63e'; gctx.fillRect(x, y, w, h); }
    }
  }
  wctx.fillStyle = '#4c3a28'; wctx.fillRect(108, 178, 40, 78);  // door
  wctx.fillStyle = '#ffd23c'; wctx.fillRect(138, 216, 5, 5);
  return { wall, glow };
}

function buildVillage(scene, centreX, centreZ, houseCount, seed) {
  const rand = seededRandom(seed);
  const tints = ['#e6d7b8', '#dfc9a8', '#e9e2d2', '#d9b48f', '#e2cdb4', '#cfd4c2', '#e8cfae', '#dbc7b0'];
  const wallVariants = tints.map((tint, i) => {
    const { wall, glow } = houseWallTextures(tint, seed + i * 131);
    return new THREE.MeshStandardMaterial({
      map: canvasTexture(wall), emissiveMap: canvasTexture(glow),
      emissive: new THREE.Color(0xffa63e), emissiveIntensity: 1.35,
      roughness: 0.96, metalness: 0,
    });
  });
  const roofCanvas = roofTileTexture();
  const roofMaterial = new THREE.MeshStandardMaterial({
    map: canvasTexture(roofCanvas, 2, 2),
    normalMap: canvasTexture(normalMapFrom(roofCanvas, 3.0), 2, 2, false),
    normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.92,
  });
  const stoneCanvas = stoneTexture();
  const stoneMaterial = new THREE.MeshStandardMaterial({
    map: canvasTexture(stoneCanvas, 2, 1),
    normalMap: canvasTexture(normalMapFrom(stoneCanvas, 2.6), 2, 1, false),
    roughness: 1,
  });
  const aoMaterial = new THREE.MeshBasicMaterial({
    map: canvasTexture(softDiscTexture()), transparent: true, depthWrite: false,
  });
  const village = new THREE.Group();
  for (let i = 0; i < houseCount; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 26 + Math.pow(rand(), 0.7) * 205;
    const x = centreX + Math.cos(angle) * radius * 1.15;
    const z = centreZ + Math.sin(angle) * radius * 0.85;
    const ground = terrainHeight(x, z);
    if (ground < 3) continue;
    const width = 15 + rand() * 13, depth = 14 + rand() * 10;
    const floors = rand() < 0.3 ? 2 : 1;
    const height = 9 + floors * 6 + rand() * 3;
    const house = new THREE.Group();
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(width + 2, 3, depth + 2), stoneMaterial);
    foundation.position.y = 0.6;
    house.add(foundation);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth),
      wallVariants[Math.floor(rand() * wallVariants.length)]);
    walls.position.y = height / 2 + 1.6;
    walls.castShadow = true; walls.receiveShadow = true;
    house.add(walls);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.78, 7 + rand() * 4, 4), roofMaterial);
    roof.position.y = height + 1.6 + 3.6;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(width / Math.max(width, depth), 1, depth / Math.max(width, depth));
    roof.castShadow = true;
    house.add(roof);
    if (rand() < 0.7) {
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(2.4, 6, 2.4), stoneMaterial);
      chimney.position.set(width * 0.28, height + 6.4, 0);
      chimney.castShadow = true;
      house.add(chimney);
    }
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(width * 2.1, depth * 2.1), aoMaterial);
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.25;
    house.add(ao);
    house.position.set(x, ground - 0.4, z);
    house.rotation.y = Math.floor(rand() * 4) * Math.PI / 2 + (rand() - 0.5) * 0.35;
    village.add(house);
  }
  scene.add(village);
  return village;
}

function buildForest(scene) {
  const rand = seededRandom(90210);
  const foliageCanvas = foliageTexture();
  const foliageMaterial = new THREE.MeshStandardMaterial({
    map: canvasTexture(foliageCanvas, 2, 2),
    normalMap: canvasTexture(normalMapFrom(foliageCanvas, 2.4), 2, 2, false),
    flatShading: true, roughness: 1,
  });
  const trunkMaterial = new THREE.MeshStandardMaterial({
    map: canvasTexture(woodTexture(), 1, 2), roughness: 1,
  });
  const spots = [];
  let guard = 0;
  while (spots.length < 1650 && guard++ < 30000) {
    const island = ISLANDS[Math.floor(rand() * ISLANDS.length)];
    const spread = island.radius * 1.25;
    const x = island.x + (rand() + rand() - 1) * spread;
    const z = island.z + (rand() + rand() - 1) * spread;
    const h = terrainHeight(x, z);
    if (h < 4 || h > 165) continue;
    const slope = Math.abs(terrainHeight(x + 12, z) - h) / 12;
    if (slope > 0.85) continue;
    if (Math.abs(x) < 120 && Math.abs(z) < 430) continue;              // airfield
    if (Math.hypot(x - 285, z - 10) < 235) continue;                   // village
    if (Math.hypot(x - DROP_ZONE.x, z - DROP_ZONE.z) < 150) continue;  // meadow
    const density = h > 40 ? 0.92 : 0.4;
    if (rand() > density) continue;
    spots.push({ x, z, h, scale: 0.75 + rand() * 0.9, species: Math.floor(rand() * 3) });
  }
  const dummy = new THREE.Object3D();
  const colour = new THREE.Color();
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.55, 0.95, 7, 6), trunkMaterial, spots.length);
  spots.forEach((spot, i) => {
    dummy.position.set(spot.x, spot.h + 3.2 * spot.scale, spot.z);
    dummy.scale.setScalar(spot.scale);
    dummy.rotation.set(0, rand() * 6.3, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
  });
  trunks.castShadow = true;
  scene.add(trunks);

  const canopyGeometries = [
    new THREE.ConeGeometry(5.2, 17, 8),                    // pine
    new THREE.ConeGeometry(4.0, 21, 7),                    // fir
    new THREE.IcosahedronGeometry(6.4, 1),                 // broadleaf
  ];
  canopyGeometries[2].scale(1, 0.82, 1);
  for (let species = 0; species < 3; species++) {
    const members = spots.filter((s) => s.species === species);
    const canopy = new THREE.InstancedMesh(canopyGeometries[species], foliageMaterial, members.length);
    members.forEach((spot, i) => {
      const lift = species === 2 ? 11.5 : 13.5;
      dummy.position.set(spot.x, spot.h + lift * spot.scale, spot.z);
      dummy.scale.setScalar(spot.scale);
      dummy.rotation.set((rand() - 0.5) * 0.08, rand() * 6.3, (rand() - 0.5) * 0.08);
      dummy.updateMatrix();
      canopy.setMatrixAt(i, dummy.matrix);
      colour.setHSL(0.29 + rand() * 0.05, 0.42 + rand() * 0.2, 0.3 + rand() * 0.14);
      canopy.setColorAt(i, colour);
    });
    canopy.castShadow = true;
    scene.add(canopy);
  }

  // Boulders along the shores and slopes.
  const rockCanvas = stoneTexture();
  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(3.2, 0),
    new THREE.MeshStandardMaterial({
      map: canvasTexture(rockCanvas),
      normalMap: canvasTexture(normalMapFrom(rockCanvas, 2.6), 1, 1, false),
      flatShading: true, roughness: 1,
    }), 320);
  let placed = 0;
  guard = 0;
  while (placed < 320 && guard++ < 9000) {
    const x = (rand() - 0.5) * 4000, z = (rand() - 0.5) * 4000;
    const h = terrainHeight(x, z);
    if (h < -3 || h > 190) continue;
    if (Math.abs(x) < 90 && Math.abs(z) < 400) continue;
    dummy.position.set(x, h + 0.6, z);
    dummy.scale.set(0.5 + rand() * 1.8, 0.4 + rand() * 1.1, 0.5 + rand() * 1.8);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.updateMatrix();
    rocks.setMatrixAt(placed++, dummy.matrix);
  }
  rocks.count = placed;
  rocks.castShadow = true;
  scene.add(rocks);
}

function buildRunwayAndAirfield(scene) {
  const group = new THREE.Group();
  const stripLength = RUNWAY.zNear - RUNWAY.zFar;
  const sheet = runwayTexture();
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY.halfWidth * 2, stripLength),
    new THREE.MeshStandardMaterial({
      map: canvasTexture(sheet), roughness: 0.94,
      normalMap: canvasTexture(normalMapFrom(sheet, 1.7), 1, 1, false),
      normalScale: new THREE.Vector2(0.4, 0.4),
    }));
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(RUNWAY.x, RUNWAY.elevation + 0.35, 0);
  strip.receiveShadow = true;
  group.add(strip);

  // Edge lights and threshold greens/reds, emissive so dawn approaches read.
  const lightGeometry = new THREE.SphereGeometry(0.85, 8, 6);
  const edgeMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff2cc, emissive: 0xffc46b, emissiveIntensity: 2.4, roughness: 0.4,
  });
  const count = 26;
  const edgeLights = new THREE.InstancedMesh(lightGeometry, edgeMaterial, count * 2);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const z = RUNWAY.zFar + (i / (count - 1)) * stripLength;
    dummy.position.set(-RUNWAY.halfWidth - 4, RUNWAY.elevation + 1.1, z);
    dummy.updateMatrix();
    edgeLights.setMatrixAt(i * 2, dummy.matrix);
    dummy.position.x = RUNWAY.halfWidth + 4;
    dummy.updateMatrix();
    edgeLights.setMatrixAt(i * 2 + 1, dummy.matrix);
  }
  group.add(edgeLights);

  // Hangar with a curved roof beside the apron.
  const woodCanvas = woodTexture();
  const hangarWalls = new THREE.MeshStandardMaterial({
    map: canvasTexture(woodCanvas, 4, 2), roughness: 0.95,
  });
  const hangar = new THREE.Group();
  const hangarBody = new THREE.Mesh(new THREE.BoxGeometry(52, 17, 40), hangarWalls);
  hangarBody.position.y = 8.5;
  hangarBody.castShadow = true; hangarBody.receiveShadow = true;
  hangar.add(hangarBody);
  const hangarRoof = new THREE.Mesh(
    new THREE.ConeGeometry(30, 13, 4),
    new THREE.MeshStandardMaterial({ color: 0x8a4a34, roughness: 0.85, metalness: 0.25, flatShading: true }));
  hangarRoof.rotation.y = Math.PI / 4;
  hangarRoof.position.y = 23.5;
  hangarRoof.scale.set(1.28, 1, 0.98);
  hangarRoof.castShadow = true;
  hangar.add(hangarRoof);
  const hangarDoor = new THREE.Mesh(new THREE.PlaneGeometry(34, 14),
    new THREE.MeshStandardMaterial({ color: 0x3d4a55, roughness: 0.6, metalness: 0.5 }));
  hangarDoor.position.set(-26.2, 7.4, 0);
  hangarDoor.rotation.y = -Math.PI / 2;
  hangar.add(hangarDoor);
  hangar.position.set(105, RUNWAY.elevation, 215);
  group.add(hangar);

  // Windsock on its pole, animated by the world update.
  const sockGroup = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 13, 6),
    new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.5, metalness: 0.6 }));
  pole.position.y = 6.5;
  sockGroup.add(pole);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(1.5, 7.5, 10, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf07f2e, roughness: 0.9, side: THREE.DoubleSide }));
  sock.rotation.z = Math.PI / 2.25;
  sock.position.set(3.6, 12.4, 0);
  sockGroup.add(sock);
  sockGroup.position.set(-58, RUNWAY.elevation, 150);
  group.add(sockGroup);

  scene.add(group);
  return { windsock: sockGroup };
}

function buildLighthouse(scene) {
  const x = 905, z = -585;
  const ground = Math.max(terrainHeight(x, z), 6);
  const group = new THREE.Group();
  const stripeCanvas = document.createElement('canvas');
  stripeCanvas.width = 128; stripeCanvas.height = 256;
  const ctx = stripeCanvas.getContext('2d');
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#b23a2e' : '#ece4d4';
    ctx.fillRect(0, i * 43, 128, 43);
  }
  const rand = seededRandom(99);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.15)' : 'rgba(40,30,20,0.18)';
    ctx.fillRect(rand() * 128, rand() * 256, 2, 2);
  }
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(5.2, 7.6, 46, 18),
    new THREE.MeshStandardMaterial({
      map: canvasTexture(stripeCanvas, 3, 1), roughness: 0.9,
      normalMap: canvasTexture(normalMapFrom(stripeCanvas, 1.5), 3, 1, false),
    }));
  tower.position.y = 23;
  tower.castShadow = true;
  group.add(tower);
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.4, 2.2, 18),
    new THREE.MeshStandardMaterial({ color: 0x2e3438, roughness: 0.6, metalness: 0.5 }));
  gallery.position.y = 47;
  group.add(gallery);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 7, 12),
    new THREE.MeshStandardMaterial({
      color: 0xffe9b8, emissive: 0xffc46b, emissiveIntensity: 3.2,
      roughness: 0.15, metalness: 0.1,
    }));
  lamp.position.y = 51.5;
  group.add(lamp);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(6.2, 6, 14),
    new THREE.MeshStandardMaterial({ color: 0x8a3327, roughness: 0.85 }));
  cap.position.y = 58;
  cap.castShadow = true;
  group.add(cap);
  // Rotating double beam, additive so it glows against the dawn.
  const beamMaterial = new THREE.MeshBasicMaterial({
    color: 0xffdf9e, transparent: true, opacity: 0.07,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  const beams = new THREE.Group();
  for (const flip of [0, Math.PI]) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(26, 430, 18, 1, true), beamMaterial);
    beam.rotation.z = Math.PI / 2;
    beam.position.x = 215;
    const holder = new THREE.Group();
    holder.rotation.y = flip;
    holder.add(beam);
    beams.add(holder);
  }
  beams.position.y = 51.5;
  group.add(beams);
  group.position.set(x, ground - 1, z);
  scene.add(group);
  return { lighthouseBeams: beams };
}

function buildHarbour(scene) {
  const group = new THREE.Group();
  const woodCanvas = woodTexture();
  const woodMaterial = new THREE.MeshStandardMaterial({
    map: canvasTexture(woodCanvas, 6, 1), roughness: 1,
  });
  const pier = new THREE.Mesh(new THREE.BoxGeometry(9, 2.2, 150), woodMaterial);
  pier.position.set(-330, 2.2, -60);
  pier.castShadow = true; pier.receiveShadow = true;
  group.add(pier);
  const rand = seededRandom(2024);
  const boats = [];
  const hullColours = [0xb23a2e, 0x2e6b8a, 0xe8e0cc, 0x3a7a4c, 0xd98a3c];
  for (let i = 0; i < 7; i++) {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6, 3.4, 19),
      new THREE.MeshStandardMaterial({ color: hullColours[i % hullColours.length], roughness: 0.65 }));
    hull.position.y = 1.4;
    hull.castShadow = true;
    boat.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(3, 7, 4), hull.material);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 1.4, -12.5);
    boat.add(bow);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.4, 6),
      new THREE.MeshStandardMaterial({ map: canvasTexture(plasterTexture('#ece4d4')), roughness: 0.9 }));
    cabin.position.set(0, 4.6, 2);
    boat.add(cabin);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 15, 6),
      new THREE.MeshStandardMaterial({ color: 0x6b4e30, roughness: 1 }));
    mast.position.set(0, 10, -3);
    boat.add(mast);
    boat.position.set(-352 + (i % 2) * 44, 0.4, -125 + i * 22 + rand() * 6);
    boat.rotation.y = (rand() - 0.5) * 0.5;
    group.add(boat);
    boats.push(boat);
  }
  scene.add(group);
  return { boats };
}

export function buildArchipelago(scene) {
  buildTerrain(scene);
  const seaParts = buildSea(scene);
  const skyParts = buildSky(scene);
  buildVillage(scene, 285, 10, 46, 1234);
  buildVillage(scene, DROP_ZONE.x + 40, DROP_ZONE.z - 60, 18, 5678);
  buildForest(scene);
  const airfield = buildRunwayAndAirfield(scene);
  const lighthouse = buildLighthouse(scene);
  const harbour = buildHarbour(scene);
  return { ...seaParts, ...skyParts, ...airfield, ...lighthouse, ...harbour };
}

export function updateArchipelago(parts, elapsed, delta) {
  parts.lighthouseBeams.rotation.y = elapsed * 0.45;
  parts.sea.material.normalMap.offset.set(elapsed * 0.008, elapsed * 0.005);
  parts.foamMaterial.opacity = 0.72 + Math.sin(elapsed * 0.9) * 0.16;
  parts.windsock.rotation.y = Math.sin(elapsed * 0.35) * 0.7 + 0.6;
  parts.clouds.children.forEach((cloud, i) => {
    cloud.position.x += delta * (2.2 + (i % 5));
    if (cloud.position.x > 3400) cloud.position.x = -3400;
  });
  parts.boats.forEach((boat, i) => {
    boat.position.y = 0.4 + Math.sin(elapsed * 0.9 + i * 1.7) * 0.35;
    boat.rotation.z = Math.sin(elapsed * 0.7 + i) * 0.03;
  });
}
