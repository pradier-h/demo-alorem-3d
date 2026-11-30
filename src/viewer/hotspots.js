import * as THREE from 'three';

const world = new THREE.Vector3();
const normal = new THREE.Vector3();
const toCamera = new THREE.Vector3();
const normalMatrix = new THREE.Matrix3();

export class Hotspots {
  constructor(stage, root, layer, items, onSelect) {
    this.stage = stage;
    this.root = root;
    this.enabled = true;
    this.state = { nozzles: 3, options: {} };
    this.selected = null;
    this.pins = items.map((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'av-pin';
      button.setAttribute('aria-label', item.title);
      button.append(document.createElement('span'), Object.assign(document.createElement('em'), { textContent: item.title }));
      button.addEventListener('click', () => onSelect(item.id));
      layer.append(button);
      return { item, button, position: new THREE.Vector3(...item.position), normal: new THREE.Vector3(...item.normal) };
    });
    stage.onRender(() => this.update());
  }

  available(item) {
    return (!item.requires || this.state.options[item.requires]) && (!item.minNozzles || this.state.nozzles >= item.minNozzles);
  }

  setState(state) {
    this.state = state;
    let number = 0;
    for (const pin of this.pins) {
      if (this.available(pin.item)) pin.button.firstChild.textContent = String(++number);
    }
    this.stage.invalidate();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.stage.invalidate();
  }

  select(id) {
    this.selected = id;
    for (const pin of this.pins) pin.button.classList.toggle('is-active', pin.item.id === id);
  }

  hint(id) {
    for (const pin of this.pins) pin.button.classList.toggle('is-hint', pin.item.id === id);
  }

  update() {
    const { camera, size } = this.stage;
    normalMatrix.getNormalMatrix(this.root.matrixWorld);
    for (const pin of this.pins) {
      const visible = this.enabled && this.available(pin.item) && !this.stage.renderer.xr.isPresenting;
      world.copy(pin.position).applyMatrix4(this.root.matrixWorld);
      normal.copy(pin.normal).applyMatrix3(normalMatrix).normalize();
      const facing = normal.dot(toCamera.subVectors(camera.position, world).normalize());
      world.project(camera);
      const x = (world.x * 0.5 + 0.5) * size.width;
      const y = (-world.y * 0.5 + 0.5) * size.height;
      const shown = visible && world.z < 1 && facing > 0.05;
      pin.button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      pin.button.classList.toggle('is-hidden', !shown);
      pin.button.tabIndex = shown ? 0 : -1;
    }
  }
}

export function projectLabel(stage, root, label, position) {
  world.copy(position).applyMatrix4(root.matrixWorld).project(stage.camera);
  const { width, height } = stage.size;
  label.style.transform = `translate(${((world.x * 0.5 + 0.5) * width).toFixed(1)}px, ${((-world.y * 0.5 + 0.5) * height).toFixed(1)}px)`;
}
