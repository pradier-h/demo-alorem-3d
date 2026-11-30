import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const IDLE_BEFORE_ROTATE = 12;

export class Stage {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.scene.environment = studioEnvironment(this.renderer);
    this.scene.environmentIntensity = 1.05;
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(-3, 5, 4);
    this.scene.add(key);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.08,
      enablePan: false,
      minDistance: 1.1,
      maxDistance: 8,
      minPolarAngle: 0.2,
      maxPolarAngle: Math.PI / 2 - 0.03,
      autoRotateSpeed: 0.45,
      zoomToCursor: true,
    });
    this.controls.addEventListener('start', () => this.interacted());

    this.animations = new Set();
    this.renderHooks = new Set();
    this.frames = 0;
    this.inset = { left: 0, right: 0, bottom: 0 };
    this.idle = 0;
    this.autoRotateAllowed = true;
    this.timer = new THREE.Timer();
    this.timer.connect(document);
    this.shadow = new ContactShadow(this.renderer, this.scene, this.world);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.visibilityObserver = new IntersectionObserver(([entry]) => this.setRunning(entry.isIntersecting));
    this.visibilityObserver.observe(container);
  }

  setRunning(running) {
    this.renderer.setAnimationLoop(running || this.renderer.xr.isPresenting ? (time, frame) => this.loop(time, frame) : null);
    this.timer.reset();
    this.invalidate();
  }

  invalidate(frames = 2) {
    this.frames = Math.max(this.frames, frames);
  }

  animate(step) {
    this.animations.add(step);
    this.invalidate();
    return () => this.animations.delete(step);
  }

  onRender(hook) {
    this.renderHooks.add(hook);
    return () => this.renderHooks.delete(hook);
  }

  interacted() {
    this.idle = 0;
    this.controls.autoRotate = false;
    this.cameraTween?.();
    this.onInteract?.();
  }

  loop(time, xrFrame) {
    if (xrFrame) this.onXRFrame?.(xrFrame);
    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), 0.1);
    for (const step of this.animations) {
      if (step(dt) === false) this.animations.delete(step);
    }
    this.idle += dt;
    if (this.autoRotateAllowed && this.idle > IDLE_BEFORE_ROTATE && !this.renderer.xr.isPresenting) this.controls.autoRotate = true;
    const moved = this.controls.update(dt);
    if (moved || this.animations.size) this.invalidate(1);
    if (this.frames <= 0 && !this.renderer.xr.isPresenting) return;
    this.frames--;
    for (const hook of this.renderHooks) hook();
    this.shadow.update();
    this.renderer.render(this.scene, this.camera);
    if (this.shadow.dirty) this.invalidate(1);
  }

  setInset({ left = 0, right = 0, bottom = 0 }) {
    const from = { ...this.inset };
    const to = { left, right, bottom };
    this.insetTween?.();
    let t = 0;
    this.insetTween = this.animate((dt) => {
      t = Math.min(1, t + dt / 0.6);
      const k = easeInOut(t);
      this.applyInset(Object.fromEntries(Object.keys(to).map((side) => [side, from[side] + (to[side] - from[side]) * k])));
      if (t < 1) return;
      this.insetTween = null;
      return false;
    });
  }

  applyInset(inset) {
    this.inset = inset;
    const { width, height } = this.size;
    const x = (inset.right - inset.left) / 2;
    const y = inset.bottom / 2;
    if (Math.abs(x) > 0.5 || y > 0.5) this.camera.setViewOffset(width, height, x, y, width, height);
    else this.camera.clearViewOffset();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h || this.renderer.xr.isPresenting) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.applyInset(this.inset);
    this.onResize?.(w, h);
    this.invalidate();
  }

  get size() {
    return { width: this.container.clientWidth, height: this.container.clientHeight };
  }

  fitView(view) {
    const target = new THREE.Vector3(...view.target);
    const offset = new THREE.Vector3(...view.position).sub(target);
    const narrow = 1.15 / Math.max(this.camera.aspect, 0.4);
    if (narrow > 1) offset.multiplyScalar(narrow ** 0.9);
    return { position: target.clone().add(offset), target };
  }

  jumpTo(view) {
    const { position, target } = this.fitView(view);
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.controls.update();
    this.invalidate();
  }

  flyTo(view, duration = 1.3) {
    this.cameraTween?.();
    const { position, target } = this.fitView(view);
    const fromPos = this.camera.position.clone();
    const fromTarget = this.controls.target.clone();
    const fromOffset = fromPos.clone().sub(fromTarget);
    const toOffset = position.clone().sub(target);
    const fromSph = new THREE.Spherical().setFromVector3(fromOffset);
    const toSph = new THREE.Spherical().setFromVector3(toOffset);
    let dTheta = toSph.theta - fromSph.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    this.controls.autoRotate = false;
    this.idle = 0;
    let t = 0;
    return new Promise((resolve) => {
      const stop = this.animate((dt) => {
        t = Math.min(1, t + dt / duration);
        const k = easeInOut(t);
        const sph = new THREE.Spherical(
          THREE.MathUtils.lerp(fromSph.radius, toSph.radius, k),
          THREE.MathUtils.lerp(fromSph.phi, toSph.phi, k),
          fromSph.theta + dTheta * k,
        );
        this.controls.target.lerpVectors(fromTarget, target, k);
        this.camera.position.setFromSpherical(sph).add(this.controls.target);
        this.idle = 0;
        if (t >= 1) {
          this.cameraTween = null;
          resolve(true);
          return false;
        }
      });
      this.cameraTween = () => {
        stop();
        this.cameraTween = null;
        resolve(false);
      };
    });
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.timer.dispose();
    this.resizeObserver.disconnect();
    this.visibilityObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}

function studioEnvironment(renderer) {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(30, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'varying vec3 vDir; void main(){ float h = vDir.y; vec3 top = vec3(0.92,0.93,0.95); vec3 mid = vec3(0.55,0.56,0.58); vec3 low = vec3(0.16,0.16,0.17); vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0,0.8,h)) : mix(mid, low, smoothstep(0.0,0.35,-h)); gl_FragColor = vec4(c,1.0); }',
    }),
  );
  env.add(room);
  const panel = (w, h, position, intensity) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(intensity), side: THREE.DoubleSide }),
    );
    mesh.position.set(...position);
    mesh.lookAt(0, 1, 0);
    env.add(mesh);
  };
  panel(10, 10, [0, 12, 0], 2.4);
  panel(3, 9, [-9, 4, 6], 6);
  panel(4, 7, [10, 3, 4], 2.6);
  panel(10, 2.5, [0, 5, -11], 4.5);
  panel(2, 6, [4, 3, 10], 3);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  return texture;
}

const SHADOW = { width: 3.6, depth: 2.6, centerZ: 0.35, height: 0.9, blur: 4.5, opacity: 1, resolution: 768 };

class ContactShadow {
  constructor(renderer, scene, parent) {
    this.renderer = renderer;
    this.scene = scene;
    this.dirty = true;
    this.last = 0;
    const res = SHADOW.resolution;
    const resY = Math.round((res * SHADOW.depth) / SHADOW.width);
    this.target = new THREE.WebGLRenderTarget(res, resY);
    this.target.texture.generateMipmaps = false;
    this.blurTarget = new THREE.WebGLRenderTarget(res, resY);
    this.blurTarget.texture.generateMipmaps = false;

    this.group = new THREE.Group();
    this.group.position.set(0, 0.0015, SHADOW.centerZ);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(SHADOW.width, SHADOW.depth).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.target.texture, transparent: true, opacity: SHADOW.opacity, depthWrite: false }),
    );
    plane.scale.y = -1;
    plane.renderOrder = -1;
    this.group.add(plane);
    this.plane = plane;
    this.blurPlane = new THREE.Mesh(plane.geometry);
    this.blurPlane.visible = false;
    this.group.add(this.blurPlane);
    this.excluded = new Set();

    this.camera = new THREE.OrthographicCamera(-SHADOW.width / 2, SHADOW.width / 2, SHADOW.depth / 2, -SHADOW.depth / 2, 0, SHADOW.height);
    this.camera.rotation.x = Math.PI / 2;
    this.group.add(this.camera);
    parent.add(this.group);

    this.depthMaterial = new THREE.MeshDepthMaterial();
    this.depthMaterial.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
        'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * ( 1.0 - fragCoordZ ) );',
      );
    };
    this.depthMaterial.depthTest = false;
    this.depthMaterial.depthWrite = false;
    this.hBlur = new THREE.ShaderMaterial(HorizontalBlurShader);
    this.hBlur.depthTest = false;
    this.vBlur = new THREE.ShaderMaterial(VerticalBlurShader);
    this.vBlur.depthTest = false;
  }

  setVisible(visible) {
    this.group.visible = visible;
  }

  update() {
    if (!this.dirty || !this.group.visible) return;
    const now = performance.now();
    if (now - this.last < 50) return;
    this.last = now;
    this.dirty = false;
    const { renderer, scene } = this;
    const background = scene.background;
    scene.background = null;
    this.plane.visible = false;
    const hidden = [...this.excluded].filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    scene.overrideMaterial = this.depthMaterial;
    const clearAlpha = renderer.getClearAlpha();
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, this.camera);
    scene.overrideMaterial = null;
    this.blur(SHADOW.blur);
    this.blur(SHADOW.blur * 0.4);
    renderer.setRenderTarget(null);
    renderer.setClearAlpha(clearAlpha);
    scene.background = background;
    this.plane.visible = true;
    for (const o of hidden) o.visible = true;
  }

  blur(amount) {
    const { renderer } = this;
    this.blurPlane.visible = true;
    this.blurPlane.material = this.hBlur;
    this.hBlur.uniforms.tDiffuse.value = this.target.texture;
    this.hBlur.uniforms.h.value = amount / 256;
    renderer.setRenderTarget(this.blurTarget);
    renderer.render(this.blurPlane, this.camera);
    this.blurPlane.material = this.vBlur;
    this.vBlur.uniforms.tDiffuse.value = this.blurTarget.texture;
    this.vBlur.uniforms.v.value = amount / 256;
    renderer.setRenderTarget(this.target);
    renderer.render(this.blurPlane, this.camera);
    this.blurPlane.visible = false;
  }
}
