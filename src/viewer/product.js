import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fuelLabel, LcdScreen } from './screens.js';

export const NOZZLES = [1, 2, 3];
const OPTION_NODES = { lecteur: 'Option_Lecteur', arretUrgence: 'Option_ArretUrgence' };

export async function loadProduct(url, onProgress) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url, (e) => e.lengthComputable && onProgress(e.loaded / e.total));
  return new Product(gltf.scene);
}

export class Product {
  constructor(root) {
    this.root = root;
    this.nodes = {};
    this.materials = {};
    root.traverse((o) => {
      this.nodes[o.name] = o;
      if (o.isMesh) this.materials[o.material.name] = o.material;
    });

    this.lcd = new LcdScreen();
    this.nodes.Ecran_LCD.material = new THREE.MeshPhysicalMaterial({
      name: 'Ecran_LCD',
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: this.lcd.texture,
      emissiveIntensity: 0.92,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    });

    this.nozzleMaterials = {};
    for (const i of NOZZLES) {
      const capot = this.materials.Pistolet_Capot.clone();
      const bague = this.materials.Pistolet_Bague.clone();
      this.nodes[`Pistolet_${i}`].traverse((o) => {
        if (o.material?.name === 'Pistolet_Capot') o.material = capot;
        if (o.material?.name === 'Pistolet_Bague') o.material = bague;
      });
      this.nodes[`Etiquette_${i}`].material = new THREE.MeshStandardMaterial({ roughness: 0.42 });
      this.nozzleMaterials[i] = { capot, bague };
    }

    this.hoseMaterial = new THREE.MeshPhysicalMaterial({
      name: 'Flexible',
      color: 0x111214,
      roughness: 0.5,
      clearcoat: 0.25,
      clearcoatRoughness: 0.4,
    });
    this.body = new THREE.Box3(new THREE.Vector3(-0.95, 0, -0.28), new THREE.Vector3(0.95, 1.706, 0.2765));
  }

  setBody({ hex, metal }) {
    const tole = this.materials.Tole_Blanche;
    tole.color.set(hex);
    tole.metalness = metal ? 1 : 0;
    tole.roughness = metal ? 0.3 : 0.32;
    tole.clearcoat = metal ? 0 : 0.5;
    const dark = !metal && new THREE.Color(hex).getHSL({}).l < 0.4;
    this.materials.Logo_Noir.color.set(dark ? '#ffffff' : '#231f20');
  }

  setBand({ hex }) {
    this.materials.Bandeau.color.set(hex);
  }

  setNozzleCount(count) {
    for (const i of NOZZLES) {
      const on = i <= count;
      for (const name of [`Pistolet_${i}`, `Support_${i}`, `Etiquette_${i}`]) this.nodes[name].visible = on;
      this.nodes[`Obturateur_${i}`].visible = !on;
    }
  }

  setFuel(i, fuel) {
    const { capot, bague } = this.nozzleMaterials[i];
    capot.color.set(fuel.color);
    bague.color.set(fuel.color);
    const label = this.nodes[`Etiquette_${i}`].material;
    label.map?.dispose();
    label.map = fuelLabel(fuel);
    label.needsUpdate = true;
  }

  setOption(id, on) {
    const node = this.nodes[OPTION_NODES[id]];
    if (node) node.visible = on;
  }
}
