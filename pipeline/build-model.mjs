import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const BLENDER = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe';
const SOURCE = 'pipeline/source/P5000LH-3P.glb';
const LOGO = 'pipeline/assets/logo-alorem.svg';
const RAW = 'pipeline/build/p5000lh-3p_raw.glb';
const BLEND = 'pipeline/build/p5000lh-3p_web.blend';
const OUT = 'public/models/p5000lh-3p.glb';

mkdirSync('pipeline/build', { recursive: true });
mkdirSync('public/models', { recursive: true });

execFileSync(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', 'pipeline/blender_prepare.py', '--', SOURCE, LOGO, RAW, BLEND], {
  stdio: ['ignore', 'ignore', 'inherit'],
});

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(RAW);
await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes: true }), weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(OUT, doc);

const kb = (file) => `${Math.round(statSync(file).size / 1024)} Ko`;
console.log(`${SOURCE} ${kb(SOURCE)} -> ${OUT} ${kb(OUT)}`);
