// Players' heads where they stand in the view: one InstancedMesh for every head and one for every hat layer, however
// many players there are. Each player's row in one atlas holds the 64×16 strip of their skin with the head and the hat.
import { skinUrl } from './assets.js';
import * as THREE from './vendor/three.module.min.js';

export const MAX = 64; // shortcut: players past this many in one view go unshown; grow the atlas if a server needs more.
const SIZE = 0.75; // blocks across; a real head is half a block, which reads as a speck from a build's distance
const MOVE_MS = 1000; // a new position arrives about once a second, so each glide takes that long
const JUMP = 16; // blocks; farther than this in one update (a teleport) snaps instead of gliding

// [u, v] of each 8×8 face in the skin, and its corners as seen from outside: top left, top right, bottom right, bottom
// left. The face looks along +z at yaw 0, so the player's right side is -x.
const FACES = [
  [8, 8, [-1, 1, 1], [1, 1, 1], [1, -1, 1], [-1, -1, 1]], // face
  [24, 8, [1, 1, -1], [-1, 1, -1], [-1, -1, -1], [1, -1, -1]], // back
  [0, 8, [-1, 1, -1], [-1, 1, 1], [-1, -1, 1], [-1, -1, -1]], // right
  [16, 8, [1, 1, 1], [1, 1, -1], [1, -1, -1], [1, -1, 1]], // left
  [8, 0, [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], // top
  [16, 0, [-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]], // bottom
];

function geometry(du, scale) {
  const pos = [];
  const uv = [];
  const index = [];
  for (const [u, v, ...corners] of FACES) {
    const n = pos.length / 3;
    corners.forEach((c, k) => {
      pos.push(...c.map((x) => (x * scale) / 2));
      uv.push((u + du + (k === 1 || k === 2 ? 8 : 0)) / 64, (v + (k >= 2 ? 8 : 0)) / 16);
    });
    index.push(n, n + 3, n + 2, n, n + 2, n + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** The shortest turn from angle a to b, t of the way, in degrees. */
export function turn(a, b, t) {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * t;
}

/** Where a head is `now`: its glide from `from` to `to`, which started at `t0`. */
export function pose(h, now) {
  const t = Math.min(1, Math.max(0, (now - h.t0) / MOVE_MS));
  const e = t * (2 - t); // eases out, so a head settles instead of stopping dead
  const at = h.from.at.map((v, k) => v + (h.to.at[k] - v) * e);
  return {
    at,
    yaw: turn(h.from.yaw, h.to.yaw, e),
    pitch: h.from.pitch + (h.to.pitch - h.from.pitch) * e,
    moving: t < 1,
  };
}

export class Heads {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 64;
    this.canvas.height = 16 * MAX;
    this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    Object.assign(this.tex, {
      flipY: false,
      magFilter: THREE.NearestFilter,
      minFilter: THREE.NearestFilter,
      generateMipmaps: false,
    });
    const material = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex } },
      transparent: true, // drawn after the build's glass and water, which a depth clear would otherwise let through walls
      vertexShader: `attribute float row; varying vec2 vUv;
        void main() { vUv = vec2(uv.x, (row + uv.y) / ${MAX}.0); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D map; varying vec2 vUv;
        void main() { vec4 c = texture2D(map, vUv); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb, 1.0); }`,
    });
    this.rows = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    const mesh = (du, scale, order) => {
      const g = geometry(du, scale);
      g.setAttribute('row', this.rows);
      const m = new THREE.InstancedMesh(g, material, MAX);
      m.count = 0;
      m.renderOrder = order;
      m.frustumCulled = false;
      return m;
    };
    this.head = mesh(0, 1, 20);
    this.hat = mesh(32, 9 / 8, 21);
    this.hat.instanceMatrix = this.head.instanceMatrix; // the hat moves with the head
    // Heads show through the build, so you can see who is behind a wall; they still hide each other.
    this.head.onBeforeRender = (r) => {
      r.state.buffers.depth.setMask(true); // glass drawn just before leaves depth writes off, and the clear obeys that
      r.clearDepth();
    };
    this.group = new THREE.Group().add(this.head, this.hat);
    this.list = []; // { uuid, name, you, row, from, to, t0 }
    this.free = [...Array(MAX).keys()];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3(SIZE, SIZE, SIZE);
  }

  /** players: [{ uuid, name, you, at: [x, y, z] of the eyes in view coordinates, yaw, pitch }] in degrees, as the game has them. */
  set(players, now, color) {
    players = players.slice(0, MAX);
    const old = new Map(this.list.map((h) => [h.uuid, h]));
    const stay = new Set(players.map((p) => p.uuid));
    for (const h of old.values()) if (!stay.has(h.uuid)) this.free.push(h.row); // before newcomers take rows
    this.list = [];
    for (const p of players) {
      const to = { at: p.at, yaw: p.yaw, pitch: p.pitch };
      let h = old.get(p.uuid);
      if (!h) {
        h = { uuid: p.uuid, row: this.free.shift(), from: to };
        this.paint(h, color(p.uuid));
      } else if (`${h.to.at} ${h.to.yaw} ${h.to.pitch}` === `${to.at} ${to.yaw} ${to.pitch}`) {
        Object.assign(h, { name: p.name, you: !!p.you }); // standing still: let the glide there finish
        this.list.push(h);
        continue;
      } else {
        const cur = pose(h, now);
        h.from = Math.hypot(...cur.at.map((v, k) => v - to.at[k])) > JUMP ? to : cur;
      }
      Object.assign(h, { name: p.name, you: !!p.you, to, t0: now });
      this.list.push(h);
    }
    this.head.count = this.hat.count = this.list.length;
    this.list.forEach((h, i) => {
      this.rows.array[i] = h.row;
    });
    this.rows.needsUpdate = true;
    this.update(now, true);
  }

  /** A plain head in the player's color until their skin arrives. */
  paint(h, color) {
    const y = h.row * 16;
    this.g.clearRect(0, y, 64, 16);
    this.g.fillStyle = color;
    this.g.fillRect(0, y, 32, 16);
    this.tex.needsUpdate = true;
    const img = new Image();
    img.onload = () => {
      if (!this.list.includes(h) || img.width < 64) return; // gone, or its row is someone else's now
      this.g.clearRect(0, y, 64, 16);
      this.g.drawImage(img, 0, 0, 64, 16, 0, y, 64, 16);
      this.tex.needsUpdate = true;
      this.onSkin?.();
    };
    img.src = skinUrl(h.uuid);
  }

  /** Moves the heads along their glides; true when one moved, so the view draws again. */
  update(now, force = false) {
    let moved = force;
    this.list.forEach((h, i) => {
      const p = pose(h, now);
      if (!force && !p.moving && !h.moving) return;
      h.moving = p.moving; // one more pass once it stops, to land exactly
      moved = true;
      this.e.set(THREE.MathUtils.degToRad(p.pitch), THREE.MathUtils.degToRad(-p.yaw), 0);
      this.m.compose(this.v.set(...p.at), this.q.setFromEuler(this.e), this.s);
      this.head.setMatrixAt(i, this.m);
    });
    if (moved) {
      this.head.instanceMatrix.needsUpdate = true;
      this.head.boundingSphere = null; // raycasts work it out again from the new positions
    }
    return moved;
  }

  /** The head the ray meets first, or null. */
  pick(ray) {
    if (!this.list.length) return null;
    const hit = ray.intersectObject(this.head, false)[0];
    return hit ? this.list[hit.instanceId] : null;
  }
}
