import * as THREE from 'three';

export async function arMode() {
  if (document.createElement('a').relList.supports?.('ar')) return 'quicklook';
  if (await navigator.xr?.isSessionSupported?.('immersive-ar').catch(() => false)) return 'webxr';
  return 'qr';
}

export async function openQuickLook(object) {
  const { USDZExporter } = await import('three/addons/exporters/USDZExporter.js');
  const buffer = await new USDZExporter().parseAsync(object, { quickLookCompatible: true });
  const link = document.createElement('a');
  link.rel = 'ar';
  link.href = `${URL.createObjectURL(new Blob([buffer], { type: 'model/vnd.usdz+zip' }))}#allowsContentScaling=0`;
  link.append(document.createElement('img'));
  link.click();
}

export async function qrSvg(url) {
  const { default: qrcode } = await import('qrcode-generator');
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  return qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
}

export async function startWebXR(stage, { onExit }) {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;font:600 15px/1.3 Ubuntu,system-ui,sans-serif;color:#fff';
  overlay.innerHTML = `
    <p style="position:absolute;left:50%;bottom:96px;transform:translateX(-50%);margin:0;padding:10px 16px;border-radius:99px;background:rgba(0,0,0,.6);white-space:nowrap">Visez le sol puis touchez l'écran pour poser le distributeur</p>
    <button type="button" style="pointer-events:auto;position:absolute;top:16px;right:16px;padding:10px 16px;border:0;border-radius:99px;background:#fff;color:#1b1c1e;font:inherit">Quitter</button>`;
  document.body.append(overlay);
  const hint = overlay.querySelector('p');

  const session = await navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test'],
    optionalFeatures: ['dom-overlay'],
    domOverlay: { root: overlay },
  });
  overlay.querySelector('button').addEventListener('click', () => session.end());

  const { renderer, world, controls, scene, camera } = stage;
  const saved = { position: world.position.clone(), quaternion: world.quaternion.clone(), visible: world.visible };
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.2, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }),
  );
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);
  stage.shadow.excluded.add(reticle);
  world.visible = false;
  controls.enabled = false;

  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  await renderer.xr.setSession(session);
  stage.setRunning(true);

  const viewerSpace = await session.requestReferenceSpace('viewer');
  const hitSource = await session.requestHitTestSource({ space: viewerSpace });
  const position = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();

  stage.onXRFrame = (frame) => {
    const hits = frame.getHitTestResults(hitSource);
    const pose = hits[0]?.getPose(renderer.xr.getReferenceSpace());
    reticle.visible = Boolean(pose);
    if (pose) reticle.matrix.fromArray(pose.transform.matrix);
  };
  session.addEventListener('select', () => {
    if (!reticle.visible) return;
    position.setFromMatrixPosition(reticle.matrix);
    renderer.xr.getCamera().getWorldPosition(cameraPosition);
    world.position.copy(position);
    world.rotation.set(0, Math.atan2(cameraPosition.x - position.x, cameraPosition.z - position.z), 0);
    world.visible = true;
    stage.shadow.dirty = true;
    hint.textContent = 'Touchez à nouveau pour déplacer';
  });
  session.addEventListener('end', () => {
    hitSource.cancel();
    stage.onXRFrame = null;
    scene.remove(reticle);
    stage.shadow.excluded.delete(reticle);
    overlay.remove();
    world.position.copy(saved.position);
    world.quaternion.copy(saved.quaternion);
    world.visible = saved.visible;
    controls.enabled = true;
    renderer.xr.enabled = false;
    camera.updateProjectionMatrix();
    stage.resize();
    stage.shadow.dirty = true;
    onExit?.();
  });
}
