import * as THREE from 'three';

const POINTS = 38;
const RINGS = 140;
const SIDES = 12;
const SUBSTEP = 1 / 120;
const ITERATIONS = 18;
const GRAVITY = -9.81;
const DAMPING = 0.982;
const MIN_BEND = 1.82;
const REST_EPSILON = 2e-5;

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

export class Hose {
  constructor({ length, radius, material, body }) {
    this.radius = radius;
    this.segment = length / (POINTS - 1);
    this.body = body;
    this.points = Array.from({ length: POINTS }, () => new THREE.Vector3());
    this.previous = Array.from({ length: POINTS }, () => new THREE.Vector3());
    this.ends = { start: new THREE.Vector3(), startDir: new THREE.Vector3(), end: new THREE.Vector3(), endDir: new THREE.Vector3() };
    this.curve = new THREE.CatmullRomCurve3(this.points, false, 'centripetal');
    this.accumulator = 0;
    this.calm = 0;

    const geometry = new THREE.BufferGeometry();
    const count = (RINGS + 1) * (SIDES + 1);
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const index = [];
    for (let i = 0; i < RINGS; i++) {
      for (let j = 0; j < SIDES; j++) {
        const a = i * (SIDES + 1) + j;
        const b = a + SIDES + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'Flexible';
    this.ring = { centers: Array.from({ length: RINGS + 1 }, () => new THREE.Vector3()), normal: new THREE.Vector3(), binormal: new THREE.Vector3(), tangent: new THREE.Vector3() };
  }

  setEnds(start, startDir, end, endDir) {
    this.ends.start.copy(start);
    this.ends.startDir.copy(startDir).normalize();
    this.ends.end.copy(end);
    this.ends.endDir.copy(endDir).normalize();
    this.calm = 0;
  }

  settle(seconds = 4) {
    const { start, startDir, end } = this.ends;
    const forward = start.clone().addScaledVector(startDir, 0.35);
    forward.y = this.radius;
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1);
      const p = t < 0.5 ? start.clone().lerp(forward, t * 2) : forward.clone().lerp(end, (t - 0.5) * 2);
      this.points[i].copy(p);
      this.previous[i].copy(p);
    }
    for (let s = 0; s < seconds / SUBSTEP; s++) this.substep();
    this.rebuild();
  }

  update(dt) {
    this.accumulator = Math.min(this.accumulator + dt, 1 / 15);
    let motion = 0;
    while (this.accumulator >= SUBSTEP) {
      motion = Math.max(motion, this.substep());
      this.accumulator -= SUBSTEP;
    }
    this.calm = motion < REST_EPSILON ? this.calm + dt : 0;
    this.rebuild();
    return this.calm < 0.6;
  }

  substep() {
    const { points, previous, segment } = this;
    const g = GRAVITY * SUBSTEP * SUBSTEP;
    let motion = 0;
    for (let i = 2; i < POINTS - 2; i++) {
      const p = points[i];
      tmp.subVectors(p, previous[i]).multiplyScalar(DAMPING);
      previous[i].copy(p);
      p.add(tmp);
      p.y += g;
      motion = Math.max(motion, tmp.lengthSq());
    }
    const { start, startDir, end, endDir } = this.ends;
    for (let k = 0; k < ITERATIONS; k++) {
      points[0].copy(start);
      points[1].copy(start).addScaledVector(startDir, segment);
      points[POINTS - 1].copy(end);
      points[POINTS - 2].copy(end).addScaledVector(endDir, segment);
      for (let i = 0; i < POINTS - 1; i++) this.constrain(i, i + 1, segment, 1);
      for (let i = 0; i < POINTS - 2; i++) this.constrain(i, i + 2, segment * MIN_BEND, 0.35, true);
      for (let i = 2; i < POINTS - 2; i++) this.collide(i);
    }
    return Math.sqrt(motion);
  }

  constrain(a, b, rest, stiffness, minimumOnly = false) {
    const pa = this.points[a];
    const pb = this.points[b];
    tmp.subVectors(pb, pa);
    const d = tmp.length() || 1e-6;
    if (minimumOnly && d >= rest) return;
    const pinnedA = a < 2 || a > POINTS - 3;
    const pinnedB = b < 2 || b > POINTS - 3;
    if (pinnedA && pinnedB) return;
    const diff = ((d - rest) / d) * stiffness;
    const wa = pinnedA ? 0 : pinnedB ? 1 : 0.5;
    const wb = pinnedB ? 0 : pinnedA ? 1 : 0.5;
    pa.addScaledVector(tmp, diff * wa);
    pb.addScaledVector(tmp, -diff * wb);
  }

  collide(i) {
    const p = this.points[i];
    const r = this.radius;
    if (p.y < r) {
      p.y = r;
      tmp2.subVectors(p, this.previous[i]);
      this.previous[i].x = p.x - tmp2.x * 0.6;
      this.previous[i].z = p.z - tmp2.z * 0.6;
    }
    const { min, max } = this.body;
    if (p.x > min.x - r && p.x < max.x + r && p.y < max.y + r && p.z > min.z - r && p.z < max.z + r) {
      p.z = max.z + r;
    }
  }

  rebuild() {
    const { centers, normal, binormal, tangent } = this.ring;
    for (let i = 0; i <= RINGS; i++) this.curve.getPoint(i / RINGS, centers[i]);
    const position = this.mesh.geometry.attributes.position;
    const normals = this.mesh.geometry.attributes.normal;
    tangent.subVectors(centers[1], centers[0]).normalize();
    normal.set(0, 1, 0);
    if (Math.abs(tangent.dot(normal)) > 0.9) normal.set(1, 0, 0);
    normal.sub(tmp.copy(tangent).multiplyScalar(tangent.dot(normal))).normalize();
    let v = 0;
    for (let i = 0; i <= RINGS; i++) {
      const a = centers[Math.max(0, i - 1)];
      const b = centers[Math.min(RINGS, i + 1)];
      tangent.subVectors(b, a).normalize();
      normal.sub(tmp.copy(tangent).multiplyScalar(tangent.dot(normal))).normalize();
      binormal.crossVectors(tangent, normal);
      for (let j = 0; j <= SIDES; j++) {
        const angle = (j / SIDES) * Math.PI * 2;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const nx = c * normal.x + s * binormal.x;
        const ny = c * normal.y + s * binormal.y;
        const nz = c * normal.z + s * binormal.z;
        normals.setXYZ(v, nx, ny, nz);
        position.setXYZ(v, centers[i].x + this.radius * nx, centers[i].y + this.radius * ny, centers[i].z + this.radius * nz);
        v++;
      }
    }
    position.needsUpdate = true;
    normals.needsUpdate = true;
  }
}
