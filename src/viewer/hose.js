import * as THREE from 'three';

const POINTS = 34;
const RINGS = 140;
const SIDES = 12;
const SUBSTEP = 1 / 120;
const ITERATIONS = 16;
const GRAVITY = -9.81;
const DAMPING = 0.95;
const STIFFNESS = 0.09;
const MIN_BEND = 1.9;
const REST_EPSILON = 2e-5;
const PAYOUT_SLACK = 1.25;
const PAYOUT_SPEED = 1.6;
const EXIT = 0.04;
const BEND_RADIUS = 0.12;
const BELOW_NOZZLE = 0.065;

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

export function restPath(anchor, attach) {
  const exit = anchor.clone();
  exit.z += EXIT;
  const path = [anchor.clone(), exit];
  for (let i = 1; i <= 10; i++) {
    const t = (i / 10) * (Math.PI / 2);
    path.push(new THREE.Vector3(exit.x, exit.y + BEND_RADIUS * (1 - Math.cos(t)), exit.z + BEND_RADIUS * Math.sin(t)));
  }
  const bendEnd = path.at(-1).clone();
  const belowNozzle = attach.clone();
  belowNozzle.y -= BELOW_NOZZLE;
  for (let i = 1; i <= 12; i++) path.push(bendEnd.clone().lerp(belowNozzle, i / 12));
  path.push(attach.clone());
  return path;
}

function pathLength(path) {
  let length = 0;
  for (let i = 1; i < path.length; i++) length += path[i].distanceTo(path[i - 1]);
  return length;
}

function resample(path, count) {
  const total = pathLength(path);
  const out = [];
  let segment = 1;
  let walked = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / (count - 1)) * total;
    while (segment < path.length - 1 && walked + path[segment].distanceTo(path[segment - 1]) < target) {
      walked += path[segment].distanceTo(path[segment - 1]);
      segment++;
    }
    const length = path[segment].distanceTo(path[segment - 1]) || 1;
    out.push(path[segment - 1].clone().lerp(path[segment], Math.min(1, (target - walked) / length)));
  }
  return out;
}

export class Hose {
  constructor({ rest, maxLength, radius, material, body }) {
    this.radius = radius;
    this.body = body;
    this.rest = resample(rest, POINTS);
    this.restLength = pathLength(rest);
    this.restChord = rest[0].distanceTo(rest.at(-1));
    this.maxLength = maxLength;
    this.length = this.restLength;
    this.targetLength = this.restLength;
    this.points = this.rest.map((p) => p.clone());
    this.previous = this.rest.map((p) => p.clone());
    this.ends = { start: new THREE.Vector3(), startDir: new THREE.Vector3(), end: new THREE.Vector3(), endDir: new THREE.Vector3() };
    this.blend = 1;
    this.atRest = false;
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
    this.reset();
  }

  get reach() {
    return this.restChord + (this.maxLength - this.restLength) / PAYOUT_SLACK;
  }

  setEnds(start, startDir, end, endDir, blend) {
    this.ends.start.copy(start);
    this.ends.startDir.copy(startDir).normalize();
    this.ends.end.copy(end);
    this.ends.endDir.copy(endDir).normalize();
    this.blend = blend;
    const extra = Math.max(0, start.distanceTo(end) - this.restChord) * PAYOUT_SLACK;
    this.targetLength = THREE.MathUtils.clamp(this.restLength + extra, this.restLength, this.maxLength);
    if (blend < 0.999) {
      this.atRest = false;
      this.calm = 0;
    }
  }

  reset() {
    this.rest.forEach((p, i) => {
      this.points[i].copy(p);
      this.previous[i].copy(p);
    });
    this.length = this.restLength;
    this.atRest = true;
    this.rebuild();
  }

  update(dt) {
    if (this.blend >= 0.999) {
      if (!this.atRest) this.reset();
      return false;
    }
    const step = PAYOUT_SPEED * dt;
    this.length += THREE.MathUtils.clamp(this.targetLength - this.length, -step, step);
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
    const { points, previous } = this;
    const segment = this.length / (POINTS - 1);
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
      for (let i = 0; i < POINTS - 2; i++) this.constrain(i, i + 2, segment * MIN_BEND, 0.6, true);
      for (let i = 2; i < POINTS - 2; i++) {
        tmp.addVectors(points[i - 1], points[i + 1]).multiplyScalar(0.5);
        points[i].lerp(tmp, STIFFNESS);
      }
      for (let i = 2; i < POINTS - 2; i++) this.collide(i);
    }
    const pull = this.blend * this.blend * 0.3;
    if (pull > 0) for (let i = 2; i < POINTS - 2; i++) points[i].lerp(this.rest[i], pull);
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
