import * as THREE from 'three';
import { Hose, restPath } from './hose.js';
import { NOZZLES } from './product.js';

const LIFT_TIME = 1.15;
const OUT_OF_HOLSTER = new THREE.Vector3(0, 0.12, 0.05);
const HELD_OFFSET = new THREE.Vector3(-0.04, 0.06, 0.5);
const HELD_ROTATION = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(68), Math.PI, 0, 'XYZ'));
const START_DIR = new THREE.Vector3(0, 0, 1);
const DOWN = new THREE.Vector3(0, -1, 0);
const CLICK_PX = 6;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const v = new THREE.Vector3();
const endDir = new THREE.Vector3();

function localBox(group) {
  group.updateWorldMatrix(true, true);
  const inverse = group.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const matrix = new THREE.Matrix4();
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(matrix.multiplyMatrices(inverse, o.matrixWorld)));
  });
  return box.expandByScalar(0.012);
}

export class Nozzles {
  constructor(stage, product, { hose, onChange }) {
    this.stage = stage;
    this.product = product;
    this.onChange = onChange;
    this.flowRate = 0.667;
    this.fuels = {};
    this.active = null;
    this.dispense = { volume: 0, amount: 0, redraw: 0 };
    this.items = NOZZLES.map((i) => {
      const group = product.nodes[`Pistolet_${i}`];
      const anchor = product.nodes[`Flexible_${i}_Depart`].position.clone();
      const item = {
        i,
        group,
        anchor,
        hose: new Hose({ rest: restPath(anchor, group.position), maxLength: hose.maxLength, radius: hose.radius, material: product.hoseMaterial, body: product.body }),
        rest: { position: group.position.clone(), quaternion: group.quaternion.clone() },
        held: { position: new THREE.Vector3(), quaternion: HELD_ROTATION.clone() },
        box: localBox(group),
        k: 0,
        direction: 0,
      };
      product.root.add(item.hose.mesh);
      this.syncHose(item);
      return item;
    });
    this.bindPointer();
  }

  syncHose(item) {
    endDir.copy(DOWN).applyQuaternion(item.group.quaternion);
    const blend = 1 - THREE.MathUtils.smoothstep(item.k, 0, 0.45);
    item.hose.setEnds(item.anchor, START_DIR, item.group.position, endDir, blend);
  }

  setFuels(fuels) {
    this.fuels = fuels;
    if (this.active) this.product.lcd.set({ fuel: fuels[this.active.i] });
  }

  setFlow(litresPerSecond) {
    this.flowRate = litresPerSecond;
  }

  setCount(count) {
    for (const item of this.items) {
      const on = item.i <= count;
      if (!on && item === this.active) this.place(item, 0);
      if (on && !item.hose.mesh.visible) item.hose.reset();
      item.hose.mesh.visible = on;
    }
    this.stage.shadow.dirty = true;
    this.stage.invalidate();
  }

  toggle(i) {
    const item = this.items[i - 1];
    if (item === this.active && item.direction >= 0) this.hang(i);
    else this.lift(i);
  }

  lift(i) {
    const item = this.items[i - 1];
    if (!item.group.visible) return;
    if (this.active && this.active !== item) this.hang(this.active.i);
    this.active = item;
    item.held.position.copy(item.rest.position).add(HELD_OFFSET);
    item.held.quaternion.copy(HELD_ROTATION);
    item.direction = 1;
    Object.assign(this.dispense, { volume: 0, amount: 0 });
    this.product.lcd.set({ fuel: this.fuels[i], volume: 0, amount: 0, status: 'ready' });
    this.onChange?.({ type: 'lift', nozzle: i });
    this.wake();
  }

  hang(i = this.active?.i) {
    const item = this.items[(i ?? 0) - 1];
    if (!item || item.k === 0) return;
    item.held.position.copy(item.group.position);
    item.held.quaternion.copy(item.group.quaternion);
    item.direction = -1;
    if (item === this.active) {
      this.product.lcd.set({ status: 'done' });
      this.onChange?.({ type: 'hang', nozzle: i, ...this.dispense });
    }
    this.wake();
  }

  place(item, k) {
    item.k = k;
    const { rest, held, group } = item;
    const out = v.copy(rest.position).add(OUT_OF_HOLSTER);
    if (k < 0.35) {
      group.position.lerpVectors(rest.position, out, ease(k / 0.35));
      group.quaternion.copy(rest.quaternion);
    } else {
      const u = ease((k - 0.35) / 0.65);
      group.position.lerpVectors(out, held.position, u);
      group.quaternion.slerpQuaternions(rest.quaternion, held.quaternion, u);
    }
    if (k === 0) {
      item.direction = 0;
      if (item === this.active) this.active = null;
    }
  }

  wake() {
    if (this.running) return;
    this.running = true;
    this.stage.animate((dt) => {
      const busy = this.tick(dt);
      this.running = busy;
      return busy;
    });
  }

  tick(dt) {
    let busy = Boolean(this.drag);
    for (const item of this.items) {
      if (item.direction) {
        const k = THREE.MathUtils.clamp(item.k + (item.direction * dt) / LIFT_TIME, 0, 1);
        this.place(item, k);
        if (k === 1 && item.direction === 1) item.direction = 0.5;
        if (item.direction !== 0.5 && item.direction !== 0) busy = true;
      }
      if (this.drag?.item === item) {
        item.group.position.lerp(this.drag.target, Math.min(1, dt * 14));
        item.held.position.copy(item.group.position);
      }
      if (!item.hose.mesh.visible) continue;
      this.syncHose(item);
      if (item.hose.update(dt)) busy = true;
    }
    if (this.active?.direction === 0.5) {
      const fuel = this.fuels[this.active.i];
      const d = this.dispense;
      d.volume = Math.min(999.99, d.volume + this.flowRate * dt);
      d.amount = d.volume * (fuel?.price ?? 0);
      d.redraw -= dt;
      if (d.redraw <= 0) {
        d.redraw = 0.08;
        this.product.lcd.set({ volume: d.volume, amount: d.amount, status: 'dispensing' });
      }
      busy = true;
    }
    if (busy) this.stage.shadow.dirty = true;
    return busy;
  }

  pick(event) {
    const { renderer, camera } = this.stage;
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const rootInverse = this.product.root.matrixWorld.clone().invert();
    const bodyRay = raycaster.ray.clone().applyMatrix4(rootInverse);
    const bodyHit = bodyRay.intersectBox(this.product.body, v) ? bodyRay.origin.distanceTo(v) : Infinity;
    let best = null;
    let bestDistance = Infinity;
    for (const item of this.items) {
      if (!item.group.visible) continue;
      const local = raycaster.ray.clone().applyMatrix4(item.group.matrixWorld.clone().invert());
      const hit = local.intersectBox(item.box, new THREE.Vector3());
      if (!hit) continue;
      const distance = hit.applyMatrix4(item.group.matrixWorld).distanceTo(raycaster.ray.origin);
      if (distance < bestDistance && distance < bodyHit + 0.05) {
        best = item;
        bestDistance = distance;
      }
    }
    return { item: best, ray: raycaster.ray };
  }

  bindPointer() {
    const { stage } = this;
    const canvas = stage.renderer.domElement;
    let down = null;
    const onDown = (event) => {
      if (event.button !== 0 || stage.renderer.xr.isPresenting) return;
      const { item, ray } = this.pick(event);
      down = { x: event.clientX, y: event.clientY, item };
      if (item && item === this.active && item.direction === 0.5) {
        event.stopPropagation();
        stage.controls.enabled = false;
        const world = item.group.getWorldPosition(new THREE.Vector3());
        const normal = stage.camera.getWorldDirection(new THREE.Vector3()).negate();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, world);
        const hit = ray.intersectPlane(plane, new THREE.Vector3()) ?? world.clone();
        this.drag = { item, plane, offset: world.sub(hit), target: item.group.position.clone() };
        canvas.style.cursor = 'grabbing';
        stage.interacted();
        this.wake();
        canvas.setPointerCapture(event.pointerId);
      }
    };
    const onMove = (event) => {
      if (this.drag) {
        const { ray } = this.pick(event);
        const hit = ray.intersectPlane(this.drag.plane, new THREE.Vector3());
        if (hit) this.drag.target.copy(this.clamp(this.product.root.worldToLocal(hit.add(this.drag.offset)), this.drag.item));
        return;
      }
      if (event.buttons) return;
      const { item } = this.pick(event);
      canvas.style.cursor = item ? (item === this.active ? 'grab' : 'pointer') : '';
    };
    const onUp = (event) => {
      const moved = down ? Math.hypot(event.clientX - down.x, event.clientY - down.y) : Infinity;
      if (this.drag) {
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        stage.controls.enabled = true;
        canvas.style.cursor = 'grab';
        const { item } = this.drag;
        this.drag = null;
        if (moved < CLICK_PX) this.hang(item.i);
      } else if (down?.item && moved < CLICK_PX) {
        this.toggle(down.item.i);
      }
      down = null;
    };
    stage.container.addEventListener('pointerdown', onDown, { capture: true });
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
  }

  clamp(position, item) {
    position.y = THREE.MathUtils.clamp(position.y, 0.3, 1.6);
    position.z = Math.max(position.z, 0.55);
    position.x = THREE.MathUtils.clamp(position.x, -1.3, 1.7);
    const reach = item.hose.reach * 0.95;
    const offset = v.subVectors(position, item.anchor);
    if (offset.length() > reach) position.copy(item.anchor).addScaledVector(offset.normalize(), reach);
    return position;
  }
}
