// Hospital rooms drawn as real rooms: a department-tinted floor, low white walls,
// a glass front on the corridor side with an open doorway and a coloured lintel,
// and the name floating at wall height. All rooms of a floor are merged into a
// handful of meshes (floors+walls, glass, labels, pick plane), so a 130-room floor
// costs ~4 draw calls instead of ~400 and builds in a few milliseconds.
import React, { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { labelAtlas } from './textures.js';

export const ROOM_WALL_H = 0.9;
const WALL_T = 0.09;          // wall thickness
const INSET = 0.05;           // gap to the neighbour's wall
const DOOR_W = 0.85;
const LINTEL_H = 0.12;
const noRay = () => null;

const col = new THREE.Color();
const tint = (hex, k) => col.set(hex).lerp(new THREE.Color('#ffffff'), k).clone();

// Append an axis-aligned box (centre, size) with one colour to the position/normal/colour arrays.
const FACES = [
  [[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]],
  [[-1, 0, 0], [[-1, 1, -1], [-1, -1, -1], [-1, -1, 1], [-1, 1, 1]]],
  [[0, 1, 0], [[1, 1, -1], [-1, 1, -1], [-1, 1, 1], [1, 1, 1]]],
  [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
  [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
];   // no bottom face: never seen
function pushBox(b, cx, cy, cz, sx, sy, sz, c, top = null) {
  for (const [n, q] of FACES) {
    const cc = top && n[2] === 1 ? top : c;
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const v = q[k];
      b.pos.push(cx + (v[0] * sx) / 2, cy + (v[1] * sy) / 2, cz + (v[2] * sz) / 2);
      b.nor.push(...n); if (cc) b.col.push(cc.r, cc.g, cc.b);
    }
  }
}
function pushQuad(b, x0, y0, x1, y1, z, c) {
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y0], [x1, y1], [x0, y1]]) {
    b.pos.push(x, y, z); b.nor.push(0, 0, 1); if (c) b.col.push(c.r, c.g, c.b);
  }
}
const newBuf = () => ({ pos: [], nor: [], col: [], uv: [] });
function toGeo(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  if (b.nor.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  if (b.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  if (b.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.computeBoundingSphere();
  return g;
}

// Which wall has the door, and where along it.
function doorSide(r) {
  if (!r.door) return null;
  const [dx, dy] = r.door;
  const d = [['S', Math.abs(dy - r.y0)], ['N', Math.abs(dy - r.y1)], ['W', Math.abs(dx - r.x0)], ['E', Math.abs(dx - r.x1)]].sort((a, b) => a[1] - b[1])[0][0];
  const t = d === 'S' || d === 'N' ? dx : dy;
  return { side: d, t };
}

// Wall along one side, split by the doorway: [from, to] pieces along the side's axis.
function pieces(a, b, door) {
  if (door == null) return [[a, b]];
  const half = Math.min(DOOR_W, (b - a) * 0.5) / 2, t = Math.max(a + half, Math.min(b - half, door));
  return [[a, t - half], [t + half, b]].filter(([p, q]) => q - p > 0.04);
}

export function buildRooms(stores, wallColor) {
  const solid = newBuf(), glass = newBuf(), pick = newBuf(), owner = [];
  const wall = new THREE.Color(wallColor), cap = new THREE.Color(wallColor).multiplyScalar(0.86);
  const rooms = stores.map((d) => {
    const x0 = d.x - d.w / 2 + INSET, x1 = d.x + d.w / 2 - INSET, y0 = d.y - d.d / 2 + INSET, y1 = d.y + d.d / 2 - INSET;
    return { d, x0, x1, y0, y1 };
  });
  rooms.forEach((r, idx) => {
    const { d, x0, x1, y0, y1 } = r;
    const cat = d.decor ? '#cfc9bd' : d.color || '#c9d3de';
    if (d.decor) {
      // Staff / service areas: a plain low block, not a room you walk into.
      pushBox(solid, d.x, d.y, 0.2, x1 - x0, y1 - y0, 0.4, tint(cat, 0.1), tint(cat, 0.35));
      return;
    }
    pushQuad(solid, x0, y0, x1, y1, 0.015, tint(cat, 0.5));
    const ds = doorSide({ ...r, door: d.door });
    const H = ROOM_WALL_H, T = WALL_T, h2 = T / 2;
    const lintel = tint(cat, -0.0).multiplyScalar(0.92);
    const sides = {
      S: { horiz: true, at: y0 + h2, a: x0, b: x1 },
      N: { horiz: true, at: y1 - h2, a: x0, b: x1 },
      W: { horiz: false, at: x0 + h2, a: y0 + T, b: y1 - T },
      E: { horiz: false, at: x1 - h2, a: y0 + T, b: y1 - T },
    };
    for (const [k, s] of Object.entries(sides)) {
      const front = ds && ds.side === k;
      for (const [p, q] of pieces(s.a, s.b, front ? ds.t : null)) {
        const m = (p + q) / 2, L = q - p;
        if (front) {
          // glass panels + a slim frame at the bottom
          if (s.horiz) { pushBox(glass, m, s.at, H / 2, L, T * 0.6, H - LINTEL_H); pushBox(solid, m, s.at, 0.04, L, T, 0.08, cap); }
          else { pushBox(glass, s.at, m, H / 2, T * 0.6, L, H - LINTEL_H); pushBox(solid, s.at, m, 0.04, T, L, 0.08, cap); }
        } else if (s.horiz) pushBox(solid, m, s.at, H / 2, L, T, H, wall, cap);
        else pushBox(solid, s.at, m, H / 2, T, L, H, wall, cap);
      }
      if (front) {
        // coloured lintel over the whole front, doorway included
        const L = s.b - s.a, m = (s.a + s.b) / 2;
        if (s.horiz) pushBox(solid, m, s.at, H - LINTEL_H / 2, L, T * 1.3, LINTEL_H, lintel);
        else pushBox(solid, s.at, m, H - LINTEL_H / 2, T * 1.3, L, LINTEL_H, lintel);
      }
    }
    pushQuad(pick, x0, y0, x1, y1, H, null);
    owner.push(idx);
  });
  return { solid: toGeo(solid), glass: toGeo(glass), pick: toGeo(pick), owner, rooms };
}

// Labels: the floor's room names in one atlas texture.
export function buildLabels(rooms) {
  const labelled = rooms.filter((r) => !r.d.decor || r.d.name);
  const atlas = labelAtlas(labelled.map((r) => ({ name: r.d.name || '', sub: r.d.decor ? '' : r.d.subtitle || '', w: +((r.x1 - r.x0) * 0.94).toFixed(2), d: +((r.y1 - r.y0) * 0.94).toFixed(2) })));
  const lab = newBuf();
  labelled.forEach((r, i) => {
    const u = atlas.rects[i];
    if (!u) return;
    const z = r.d.decor ? 0.42 : ROOM_WALL_H + 0.03;
    const w = (r.x1 - r.x0) * 0.47, h = (r.y1 - r.y0) * 0.47, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    pushQuad(lab, cx - w, cy - h, cx + w, cy + h, z, null);
    lab.uv.push(u.u0, u.v0, u.u1, u.v0, u.u1, u.v1, u.u0, u.v0, u.u1, u.v1, u.u0, u.v1);
  });
  return { geo: toGeo(lab), texture: atlas.texture };
}

// ---- Furniture -------------------------------------------------------------
// A few recognisable pieces per room, picked from the room name: counters at
// desks and cash counters, shelves in pharmacies, chair rows in waiting areas,
// beds in emergency and wards, a desk and couch in consulting rooms, a scanner in
// imaging, benches in labs. Every piece is a box, so the whole floor's furniture
// is ONE instanced mesh.
const FURN = [
  ['counter', /registration|cash counter|billing|insurance|help you|admission|reception|enquiry|help desk|records|wheelchair desk|nurse station|ambulance desk|mlc desk|relations|collection desk|it help/i],
  ['pharmacy', /pharmacy|optical store|gift/i],
  ['dining', /food court|cafeteria|canteen|coffee|juice|bakery|ice cream/i],
  ['waiting', /waiting|lounge|play area|prayer|seating|conference|training/i],
  ['scanner', /x-ray|\bct\b|mri|ultrasound|doppler|mammo|dexa|fluoro|cath lab|nuclear|pet-ct|opg|echo|ecg|tmt/i],
  ['beds', /ward|icu|observation|resuscitation|recovery|day care|trauma|dressing|plaster|dialysis|\bot\b|procedure|injection|triage|decontam|labour|nicu|hdu|vaccination|phlebotomy/i],
  ['lab', /lab|patholog|biochem|haemat|microbio|blood bank|serology|cytology|molecular|histo|transfusion|sample|urine/i],
  ['consult', /^dr\.?\s|office|superintendent|physio|therapy|audiology|rehab|dietit|nutrition|education/i],
];
const FC = {
  wood: new THREE.Color('#c9a77c'), top: new THREE.Color('#efe7da'), dark: new THREE.Color('#2b3442'), chair: new THREE.Color('#4f6d8f'),
  bed: new THREE.Color('#b8c4d2'), sheet: new THREE.Color('#ffffff'), machine: new THREE.Color('#e9edf2'), shelf: new THREE.Color('#7fa7c9'),
  bench: new THREE.Color('#d7dde4'), couch: new THREE.Color('#6aa59a'), table: new THREE.Color('#e3d5bd'),
};

export function buildFurniture(rooms) {
  const out = [];   // [x, y, z(centre), sx, sy, sz, rot, colour]
  for (const r of rooms) {
    const d = r.d;
    if (d.decor || !d.door) continue;
    const type = FURN.find(([, re]) => re.test(d.name || ''))?.[0];
    if (!type) continue;
    const ds = doorSide({ ...r, door: d.door });
    if (!ds) continue;
    // Room frame: b runs from the back wall (b=0) to the door wall (b=D); a runs across (-W/2..W/2).
    const horiz = ds.side === 'S' || ds.side === 'N';
    const W = (horiz ? r.x1 - r.x0 : r.y1 - r.y0) - 0.3, D = (horiz ? r.y1 - r.y0 : r.x1 - r.x0) - 0.3;
    if (W < 0.9 || D < 0.9) continue;
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    const f = { S: [0, -1], N: [0, 1], W: [-1, 0], E: [1, 0] }[ds.side], rt = [f[1], -f[0]];
    const rot = Math.atan2(f[1], f[0]) - Math.PI / 2;     // local +y faces the door
    // a: across, b: from the back wall; sizes: across x deep x high; z0: height of the bottom
    const put = (a, b, sa, sb, h, c, z0 = 0) => {
      const bb = b - D / 2;   // centre-relative, + towards the door
      out.push([cx + rt[0] * a + f[0] * bb, cy + rt[1] * a + f[1] * bb, z0 + h / 2, sa, sb, h, rot, c]);
    };
    const doorA = (ds.t - (horiz ? cx : cy)) * (horiz ? rt[0] : rt[1]);   // where the doorway is, across
    const chair = (a, b, back = 1) => { put(a, b, 0.2, 0.2, 0.17, FC.chair); put(a, b - back * 0.09, 0.2, 0.04, 0.2, FC.chair, 0.17); };
    const n = (len, step) => Math.max(1, Math.floor(len / step));
    switch (type) {
      case 'counter': {
        const L = Math.min(W * 0.75, 2.4);
        put(0, D * 0.55, L, 0.26, 0.4, FC.wood); put(0, D * 0.55, L + 0.04, 0.3, 0.04, FC.top, 0.4);
        const k = n(L, 0.7);
        for (let i = 0; i < k; i++) { const a = -L / 2 + (i + 0.5) * (L / k); put(a, D * 0.55 - 0.02, 0.2, 0.04, 0.14, FC.dark, 0.44); chair(a, D * 0.3); }
        break;
      }
      case 'pharmacy': {
        const L = Math.min(W * 0.8, 2.6);
        put(0, D * 0.6, L, 0.26, 0.4, FC.wood); put(0, D * 0.6, L + 0.04, 0.3, 0.04, FC.top, 0.4);
        for (let i = 0; i < n(W, 0.9); i++) put(-W / 2 + (i + 0.5) * (W / n(W, 0.9)), 0.12, W / n(W, 0.9) - 0.06, 0.18, 0.72, FC.shelf);
        break;
      }
      case 'waiting': case 'dining': {
        const rows = Math.max(1, Math.min(4, Math.floor((D * 0.75) / 0.55))), cols = Math.max(1, Math.min(8, Math.floor((W - 0.2) / 0.3)));
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
          const a = -W / 2 + 0.25 + (i + 0.5) * ((W - 0.5) / cols), b = 0.3 + j * 0.55;
          if (Math.abs(a - doorA) < 0.5 && b > D - 0.7) continue;     // keep the doorway clear
          if (type === 'dining') { if (i % 2) continue; put(a + 0.15, b, 0.34, 0.34, 0.24, FC.table); chair(a - 0.07, b - 0.22, -1); chair(a + 0.37, b + 0.22, 1); } else chair(a, b);
        }
        break;
      }
      case 'beds': {
        const k = Math.max(1, Math.min(6, Math.floor(W / 0.7)));
        for (let i = 0; i < k; i++) {
          const a = -W / 2 + (i + 0.5) * (W / k);
          put(a, 0.5, 0.42, 0.88, 0.16, FC.bed, 0.06); put(a, 0.52, 0.38, 0.8, 0.05, FC.sheet, 0.22); put(a, 0.16, 0.3, 0.14, 0.06, FC.sheet, 0.27);
        }
        break;
      }
      case 'scanner': {
        put(0, 0.45, Math.min(0.9, W * 0.5), 0.5, 0.62, FC.machine); put(0, 0.45, Math.min(0.5, W * 0.3), 0.52, 0.32, FC.dark, 0.15);
        put(0, 1.05, 0.34, 0.95, 0.3, FC.bed); put(0, 1.05, 0.3, 0.9, 0.04, FC.sheet, 0.3);
        break;
      }
      case 'lab': {
        put(0, 0.17, W - 0.1, 0.3, 0.38, FC.bench); put(0, 0.17, W - 0.06, 0.34, 0.04, FC.top, 0.38);
        if (D > 1.6) { put(0, D * 0.55, Math.min(W * 0.6, 1.8), 0.4, 0.38, FC.bench); put(0, D * 0.55, Math.min(W * 0.6, 1.8) + 0.04, 0.44, 0.04, FC.top, 0.38); }
        break;
      }
      default: {   // consult / office
        const a = doorA > 0 ? -W * 0.18 : W * 0.18;
        put(a, D * 0.4, 0.62, 0.32, 0.3, FC.wood); put(a, D * 0.4, 0.66, 0.36, 0.03, FC.top, 0.3);
        chair(a, D * 0.4 - 0.32, -1); chair(a - 0.16, D * 0.4 + 0.32); chair(a + 0.16, D * 0.4 + 0.32);
        if (/^dr\.?\s/i.test(d.name)) put(-a * 1.6, 0.3, 0.36, 0.8, 0.22, FC.couch);
      }
    }
  }
  return out;
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const FURN_MAT = new THREE.MeshStandardMaterial({ roughness: 0.7 });
function Furniture({ rooms }) {
  const items = useMemo(() => buildFurniture(rooms), [rooms]);
  const ref = React.useRef();
  useEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), z = new THREE.Vector3(0, 0, 1);
    items.forEach(([x, y, h, sx, sy, sz, rot, c], i) => {
      ref.current.setMatrixAt(i, m.compose(p.set(x, y, h), q.setFromAxisAngle(z, rot), s.set(sx, sy, sz)));
      ref.current.setColorAt(i, c);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [items]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={ref} args={[UNIT_BOX, FURN_MAT, items.length]} raycast={noRay} />;
}

export default function HospitalRooms({ stores, destId, selectedId, onPick, theme, late = true }) {
  const wallColor = theme === 'light' ? '#fbfaf7' : '#f4f1ea';
  const built = useMemo(() => buildRooms(stores, wallColor), [stores, wallColor]);
  useEffect(() => () => { for (const g of [built.solid, built.glass, built.pick]) g.dispose(); }, [built]);
  const labels = useMemo(() => buildLabels(built.rooms), [built]);
  useEffect(() => () => { labels.geo.dispose(); labels.texture.dispose(); }, [labels]);
  const mats = useMemo(() => ({
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ color: '#bfe2f2', transparent: true, opacity: 0.38, roughness: 0.08, metalness: 0.1, depthWrite: false }),
    pick: new THREE.MeshBasicMaterial({ visible: false }),
  }), []);
  const byId = useMemo(() => new Map(built.rooms.map((r) => [r.d.id, r])), [built]);
  const roomAt = (e) => { const i = e.faceIndex == null ? -1 : built.owner[Math.floor(e.faceIndex / 2)]; return built.rooms[i]?.d; };
  return (
    <group>
      <mesh geometry={built.solid} material={mats.solid} castShadow receiveShadow raycast={noRay} />
      <mesh geometry={built.glass} material={mats.glass} raycast={noRay} renderOrder={2} />
      <mesh geometry={labels.geo} raycast={noRay} renderOrder={3}>
        <meshBasicMaterial map={labels.texture} transparent depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
      </mesh>
      {late && <Furniture rooms={built.rooms} />}
      <mesh geometry={built.pick} material={mats.pick}
        onClick={(e) => { const d = roomAt(e); if (d) { e.stopPropagation(); onPick(d.id); } }}
        onPointerMove={(e) => { e.stopPropagation(); document.body.style.cursor = roomAt(e) ? 'pointer' : 'auto'; }}
        onPointerOut={() => { document.body.style.cursor = 'auto'; }} />
      {[...new Set([selectedId, destId])].map((id) => {
        const r = id && byId.get(id);
        if (!r) return null;
        const dest = id === destId;
        return (
          <group key={id} raycast={noRay}>
            <mesh position={[(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0.03]}>
              <planeGeometry args={[r.x1 - r.x0 - 0.1, r.y1 - r.y0 - 0.1]} />
              <meshBasicMaterial color={dest ? '#e5484d' : '#2f80ff'} transparent opacity={0.28} depthWrite={false} />
            </mesh>
            {dest && r.d.door && (
              <mesh position={[r.d.door[0], r.d.door[1], 0.06]} renderOrder={19}>
                <circleGeometry args={[0.32, 24]} /><meshBasicMaterial color="#e5484d" depthTest={false} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}
