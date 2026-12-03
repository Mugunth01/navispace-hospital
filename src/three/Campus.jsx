// The hospital grounds round the ground floor: paved apron, a ring road, the main
// gate, a car park with parked cars, an ambulance bay at the emergency entrance,
// lawns, trees and a boundary wall. Everything is generated from the building
// outline and the entrances (no model files), merged into one coloured mesh plus
// a few instanced meshes, so it adds ~8 draw calls and nothing to the download.
import React, { useMemo, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { BOUNDS, entrances } from '../data/floors.js';
import { floorText } from './textures.js';

const noRay = () => null;
const APRON = 3.2;      // paved band round the building (8 m)
const ROAD = 3.4;       // ring road width (8.5 m)
const LOT = 11;         // car park / lawn depth beyond the road
const GATE_HALF = 2.2;  // half width of the gate road

const C = (h) => new THREE.Color(h);
const COL = {
  grass: C('#86b46d'), apron: C('#dcd6c9'), road: C('#4a4f57'), line: C('#f3f1ea'), yellow: C('#f2c94c'),
  lot: C('#5a5f67'), wall: C('#d8d2c4'), cap: C('#b9b2a2'), red: C('#e5484d'), plaza: C('#cfc7b6'),
};

// World rectangle from a side-local one: u along the side, v outward from the building edge.
function sideFrame(side) {
  const cx = (BOUNDS.minX + BOUNDS.maxX) / 2, cy = (BOUNDS.minY + BOUNDS.maxY) / 2;
  switch (side) {
    case 'N': return { half: (BOUNDS.maxX - BOUNDS.minX) / 2, P: (u, v) => [cx + u, BOUNDS.maxY + v], along: 'x' };
    case 'W': return { half: (BOUNDS.maxY - BOUNDS.minY) / 2, P: (u, v) => [BOUNDS.minX - v, cy + u], along: 'y' };
    case 'E': return { half: (BOUNDS.maxY - BOUNDS.minY) / 2, P: (u, v) => [BOUNDS.maxX + v, cy + u], along: 'y' };
    default: return { half: (BOUNDS.maxX - BOUNDS.minX) / 2, P: (u, v) => [cx + u, BOUNDS.minY - v], along: 'x' };
  }
}

function quad(b, x0, y0, x1, y1, z, c) {
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  for (const [x, y] of [[ax, ay], [bx, ay], [bx, by], [ax, ay], [bx, by], [ax, by]]) { b.pos.push(x, y, z); b.col.push(c.r, c.g, c.b); }
}
function box(b, x0, y0, x1, y1, z0, z1, c, top) {
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  const f = (pts, cc) => { for (const k of [0, 1, 2, 0, 2, 3]) { b.pos.push(...pts[k]); b.col.push(cc.r, cc.g, cc.b); } };
  f([[ax, ay, z1], [bx, ay, z1], [bx, by, z1], [ax, by, z1]], top || c);
  f([[ax, ay, z0], [bx, ay, z0], [bx, ay, z1], [ax, ay, z1]], c);
  f([[bx, by, z0], [ax, by, z0], [ax, by, z1], [bx, by, z1]], c);
  f([[bx, ay, z0], [bx, by, z0], [bx, by, z1], [bx, ay, z1]], c);
  f([[ax, by, z0], [ax, ay, z0], [ax, ay, z1], [ax, by, z1]], c);
}
// Local rectangle (u0..u1, v0..v1) on a side -> world quad / box.
const lq = (b, F, u0, v0, u1, v1, z, c) => { const p = F.P(u0, v0), q = F.P(u1, v1); quad(b, p[0], p[1], q[0], q[1], z, c); };
const lb = (b, F, u0, v0, u1, v1, z0, z1, c, top) => { const p = F.P(u0, v0), q = F.P(u1, v1); box(b, p[0], p[1], q[0], q[1], z0, z1, c, top); };

// Small deterministic random, so the car park looks the same on every visit.
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const CAR_COLOURS = ['#f4f4f2', '#dfe2e7', '#c5c9d0', '#8d939c', '#1b1d22', '#1f3b7a', '#8c2a2a', '#f4f4f2', '#d9dce1', '#2e4d3a'];

export function buildCampus(floor) {
  const ents = entrances.filter((e) => e.floor === floor);
  const b = { pos: [], col: [] }, cars = [], trees = [], labels = [];
  const { minX, maxX, minY, maxY } = BOUNDS;
  const R0 = APRON, R1 = APRON + ROAD, E = R1 + LOT;
  // ground, apron, ring road (with a dashed centre line)
  quad(b, minX - E, minY - E, maxX + E, maxY + E, -0.05, COL.grass);
  quad(b, minX - R0, minY - R0, maxX + R0, maxY + R0, -0.04, COL.apron);
  for (const [x0, y0, x1, y1] of [
    [minX - R1, minY - R1, maxX + R1, minY - R0], [minX - R1, maxY + R0, maxX + R1, maxY + R1],
    [minX - R1, minY - R0, minX - R0, maxY + R0], [maxX + R0, minY - R0, maxX + R1, maxY + R0],
  ]) quad(b, x0, y0, x1, y1, -0.035, COL.road);
  const mid = (R0 + R1) / 2;
  for (let x = minX - mid + 1; x < maxX + mid - 1; x += 2.2) {
    quad(b, x, minY - mid - 0.05, x + 1.1, minY - mid + 0.05, -0.03, COL.line);
    quad(b, x, maxY + mid - 0.05, x + 1.1, maxY + mid + 0.05, -0.03, COL.line);
  }
  for (let y = minY - mid + 1; y < maxY + mid - 1; y += 2.2) {
    quad(b, minX - mid - 0.05, y, minX - mid + 0.05, y + 1.1, -0.03, COL.line);
    quad(b, maxX + mid - 0.05, y, maxX + mid + 0.05, y + 1.1, -0.03, COL.line);
  }

  // Entrances: a drop-off plaza and a zebra crossing over the ring road. The first one is the main entrance
  // and gets the gate road, the gate and the car park; one named "emergency" gets an ambulance bay.
  const main = ents[0];
  ents.forEach((e) => {
    const F = sideFrame(e.side);
    const uu = F.along === 'x' ? e.x - (minX + maxX) / 2 : e.y - (minY + maxY) / 2;   // local u of the entrance
    lq(b, F, uu - 2.2, 0, uu + 2.2, R0, -0.032, COL.plaza);
    for (let v = R0 + 0.35; v < R1 - 0.3; v += 0.62) lq(b, F, uu - 1.8, v, uu + 1.8, v + 0.32, -0.028, COL.line);
    if (/emergency|casualty|trauma/i.test(e.name)) {
      lq(b, F, uu + 2.4, 0.3, uu + 6.4, R0 - 0.3, -0.03, COL.red);
      lq(b, F, uu + 2.55, 0.45, uu + 6.25, R0 - 0.45, -0.029, C('#f7d9da'));
      const p = F.P(uu + 4.4, R0 / 2);
      labels.push({ text: 'AMBULANCE', color: '#c8262c', x: p[0], y: p[1], w: 3.4, d: 0.9, rot: F.along === 'x' ? 0 : Math.PI / 2 });
    }
    if (e !== main) return;
    // gate road, gate posts and the "Main Gate" marking
    lq(b, F, uu - GATE_HALF, R1, uu + GATE_HALF, E + 0.5, -0.035, COL.road);
    for (let v = R1 + 1; v < E; v += 2.2) lq(b, F, uu - 0.05, v, uu + 0.05, v + 1.1, -0.03, COL.line);
    for (const k of [-1, 1]) lb(b, F, uu + k * (GATE_HALF + 0.2) - 0.25, E - 0.25, uu + k * (GATE_HALF + 0.2) + 0.25, E + 0.25, -0.05, 0.9, COL.cap, COL.wall);
    const g = F.P(uu, E - 1.4);
    labels.push({ text: 'MAIN GATE', color: '#ffffff', x: g[0], y: g[1], w: 3.6, d: 0.8, rot: F.along === 'x' ? 0 : Math.PI / 2 });
    // car parks either side of the gate road: two rows of bays facing a drive aisle
    const v0 = R1 + 0.8, BAY_D = 2.0, AISLE = 2.6, BAY_W = 1.05;
    for (const dir of [-1, 1]) {
      const a = uu + dir * (GATE_HALF + 0.8), z = dir * (F.half + R0);
      const [ua, ub] = dir > 0 ? [a, z] : [z, a];
      if (ub - ua < 4) continue;
      lq(b, F, ua, v0, ub, v0 + BAY_D * 2 + AISLE, -0.034, COL.lot);
      const n = Math.floor((ub - ua) / BAY_W);
      for (const [row, vr] of [[0, v0], [1, v0 + BAY_D + AISLE]]) {
        for (let k = 0; k <= n; k++) lq(b, F, ua + k * BAY_W - 0.03, vr + (row ? 0 : 0.1), ua + k * BAY_W + 0.03, vr + BAY_D - (row ? 0.1 : 0), -0.03, COL.line);
        for (let k = 0; k < n; k++) {
          const id = row * 1000 + k + (dir > 0 ? 500 : 0);
          if (rnd(id) > 0.68) continue;
          const p = F.P(ua + (k + 0.5) * BAY_W, vr + BAY_D / 2);
          cars.push({ x: p[0], y: p[1], rot: F.along === 'x' ? 0 : Math.PI / 2, colour: CAR_COLOURS[Math.floor(rnd(id + 7) * CAR_COLOURS.length)] });
        }
      }
      const p = F.P((ua + ub) / 2, v0 + BAY_D + AISLE / 2);
      labels.push({ text: 'CAR PARKING', color: '#ffffff', x: p[0], y: p[1], w: 4.2, d: 0.9, rot: F.along === 'x' ? 0 : Math.PI / 2 });
    }
  });

  // boundary wall (gap at the main gate) and trees along it
  const W0 = E - 0.25;
  const gateAt = main ? (sideFrame(main.side).along === 'x' ? main.x : main.y) : null;
  const wallRun = (x0, y0, x1, y1, side) => {
    const horiz = y0 === y1;
    const cut = main && main.side === side ? [gateAt - GATE_HALF - 0.45, gateAt + GATE_HALF + 0.45] : null;
    const runs = cut ? [[horiz ? x0 : y0, cut[0]], [cut[1], horiz ? x1 : y1]] : [[horiz ? x0 : y0, horiz ? x1 : y1]];
    for (const [p, q] of runs) {
      if (q - p < 0.1) continue;
      if (horiz) box(b, p, y0 - 0.12, q, y0 + 0.12, -0.05, 0.42, COL.wall, COL.cap);
      else box(b, x0 - 0.12, p, x0 + 0.12, q, -0.05, 0.42, COL.wall, COL.cap);
      for (let t = p + 1.2; t < q - 1; t += 3.2) {
        if (cut && t > cut[0] - 1.5 && t < cut[1] + 1.5) continue;
        const inward = 1.1;
        if (horiz) trees.push([t, y0 + (side === 'S' ? inward : -inward)]);
        else trees.push([x0 + (side === 'W' ? inward : -inward), t]);
      }
    }
  };
  wallRun(minX - W0, minY - W0, maxX + W0, minY - W0, 'S');
  wallRun(minX - W0, maxY + W0, maxX + W0, maxY + W0, 'N');
  wallRun(minX - W0, minY - W0, minX - W0, maxY + W0, 'W');
  wallRun(maxX + W0, minY - W0, maxX + W0, maxY + W0, 'E');

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return { geo: g, cars, trees, labels };
}

function Instanced({ items, geo, mat, place, colours }) {
  const ref = useRef();
  useEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), z = new THREE.Vector3(0, 0, 1);
    items.forEach((it, i) => {
      const [x, y, h, rot] = place(it);
      ref.current.setMatrixAt(i, m.compose(p.set(x, y, h), q.setFromAxisAngle(z, rot || 0), s));
      if (colours) ref.current.setColorAt(i, new THREE.Color(colours(it)));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [items, place, colours]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={ref} args={[geo, mat, items.length]} raycast={noRay} />;
}

const GEO = {
  body: new THREE.BoxGeometry(0.78, 1.72, 0.3), cabin: new THREE.BoxGeometry(0.68, 0.92, 0.24),
  trunk: new THREE.CylinderGeometry(0.08, 0.1, 0.6, 6).rotateX(Math.PI / 2), crown: new THREE.IcosahedronGeometry(0.62, 0),
};
const MAT = {
  ground: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
  body: new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.2 }),
  cabin: new THREE.MeshStandardMaterial({ color: '#2b3442', roughness: 0.2, metalness: 0.3 }),
  trunk: new THREE.MeshStandardMaterial({ color: '#6b5236', roughness: 0.9 }),
  crown: new THREE.MeshStandardMaterial({ color: '#3f7d4a', roughness: 0.9, flatShading: true }),
};
const carAt = (c) => [c.x, c.y, 0.12, c.rot];
const cabinAt = (c) => [c.x, c.y, 0.38, c.rot];
const carColour = (c) => c.colour;
const trunkAt = (t) => [t[0], t[1], 0.25, 0];
const crownAt = (t) => [t[0], t[1], 0.95, 0];

export default function Campus({ floor }) {
  const c = useMemo(() => buildCampus(floor), [floor]);
  useEffect(() => () => c.geo.dispose(), [c]);
  return (
    <group raycast={noRay}>
      <mesh geometry={c.geo} material={MAT.ground} raycast={noRay} />
      <Instanced items={c.cars} geo={GEO.body} mat={MAT.body} place={carAt} colours={carColour} />
      <Instanced items={c.cars} geo={GEO.cabin} mat={MAT.cabin} place={cabinAt} />
      <Instanced items={c.trees} geo={GEO.trunk} mat={MAT.trunk} place={trunkAt} />
      <Instanced items={c.trees} geo={GEO.crown} mat={MAT.crown} place={crownAt} />
      {c.labels.map((l, i) => (
        <mesh key={i} position={[l.x, l.y, -0.02]} rotation={[0, 0, l.rot]} raycast={noRay}>
          <planeGeometry args={[l.w, l.d]} />
          <meshBasicMaterial map={floorText(l.text, l.color, l.w, l.d)} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
