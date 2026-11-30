import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { projectLabel } from './hotspots.js';

const TICK = 0.05;
const formatMm = (mm) => `${mm.toLocaleString('fr-FR')} mm`;

export class Dimensions {
  constructor(stage, root, layer, dims, accent) {
    this.stage = stage;
    this.root = root;
    const front = dims.depth / 2000;
    const right = dims.width / 2000;
    const height = dims.height / 1000;
    const lines = [
      { from: [-right, height + 0.1, front], to: [right, height + 0.1, front], axis: [0, 1, 0], value: dims.width },
      { from: [right + 0.11, 0, front], to: [right + 0.11, height, front], axis: [1, 0, 0], value: dims.height },
      { from: [right + 0.11, 0.002, -front], to: [right + 0.11, 0.002, front], axis: [1, 0, 0], value: dims.depth },
    ];
    const positions = [];
    this.labels = lines.map((line) => {
      const a = new THREE.Vector3(...line.from);
      const b = new THREE.Vector3(...line.to);
      const n = new THREE.Vector3(...line.axis).multiplyScalar(TICK);
      positions.push(...a.toArray(), ...b.toArray());
      for (const p of [a, b]) positions.push(...p.clone().sub(n).toArray(), ...p.clone().add(n).toArray());
      const label = document.createElement('div');
      label.className = 'av-dim';
      label.textContent = formatMm(line.value);
      layer.append(label);
      return { label, position: a.clone().lerp(b, 0.5).addScaledVector(n, 2.2) };
    });
    const geometry = new LineSegmentsGeometry().setPositions(positions);
    this.material = new LineMaterial({ color: accent, linewidth: 2.5, transparent: true, depthTest: true });
    this.lines = new LineSegments2(geometry, this.material);
    this.lines.visible = false;
    root.add(this.lines);
    stage.shadow.excluded.add(this.lines);
    stage.onRender(() => this.update());
    this.setVisible(false);
  }

  resize(width, height) {
    this.material.resolution.set(width, height);
  }

  setVisible(visible) {
    this.visible = visible;
    this.lines.visible = visible;
    for (const { label } of this.labels) label.classList.toggle('is-hidden', !visible);
    this.stage.invalidate();
  }

  update() {
    if (!this.visible) return;
    for (const { label, position } of this.labels) projectLabel(this.stage, this.root, label, position);
  }
}
