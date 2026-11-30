import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const BLENDER = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe';
const CAD = 'pipeline/source/P5000LH-3P.glb';
const LOGO = 'pipeline/assets/logo-alorem.svg';
const SOURCE_BLEND = 'pipeline/source/p5000lh-3p.blend';
const CAD_BLEND = 'pipeline/build/p5000lh-3p_cad.blend';
const RAW = 'pipeline/build/p5000lh-3p_raw.glb';
const OUT = 'public/models/p5000lh-3p.glb';

const blender = (script, args) =>
  execFileSync(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', script, '--', ...args], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });

mkdirSync('pipeline/build', { recursive: true });

if (process.argv.includes('--cad')) {
  blender('pipeline/blender_prepare.py', [CAD, LOGO, RAW, CAD_BLEND]);
  console.log(`${CAD_BLEND} régénéré depuis la CAO. Refaire les retouches manuelles, puis le copier vers ${SOURCE_BLEND}.`);
  process.exit(0);
}

blender('pipeline/blender_export.py', [SOURCE_BLEND, RAW]);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(RAW);
await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes: true }), weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
mkdirSync('public/models', { recursive: true });
await io.write(OUT, doc);

const kb = (file) => `${Math.round(statSync(file).size / 1024)} Ko`;
console.log(`${SOURCE_BLEND} -> ${OUT} ${kb(OUT)}`);
