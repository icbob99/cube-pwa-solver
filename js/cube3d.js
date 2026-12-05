import * as THREE from '../lib/three/three.module.min.js';
import { FACES, COLORS } from './state.js';
import { describeMove } from './guide-session.js';

const PALETTE = { W: 0xffffff, Y: 0xf4d44e, G: 0x16966b, B: 0x2465ce, R: 0xcc364a, O: 0xf49640, empty: 0xa8b2c1 };

// Row-major facelets viewed from OUTSIDE; +Y is U and +Z is F.
export function stickerPose(face, index) {
  const col = index % 3 - 1, row = 1 - Math.floor(index / 3);
  const normal = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] }[face];
  const position = { U: [col, 1, -row], R: [1, row, -col], F: [col, row, 1],
    D: [col, -1, row], L: [-1, row, col], B: [-col, row, -1] }[face];
  return { position, normal };
}

export function createCubeModel() {
  const group = new THREE.Group(), pivot = new THREE.Group();
  group.add(pivot);
  const box = new THREE.BoxGeometry(.95, .95, .95), tile = new THREE.PlaneGeometry(.85, .85);
  const plastic = new THREE.MeshLambertMaterial({ color: 0x15263f });
  const materials = Object.fromEntries(Object.entries(PALETTE).map(([key, color]) => [key, new THREE.MeshBasicMaterial({ color })]));
  const cubies = [], stickers = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    const cubie = new THREE.Mesh(box, plastic);
    cubie.position.set(x, y, z);
    cubie.userData.home = cubie.position.clone();
    cubies.push(cubie);
    group.add(cubie);
  }
  for (const face of FACES) for (let index = 0; index < 9; index++) {
    const pose = stickerPose(face, index), normal = new THREE.Vector3(...pose.normal);
    const cubie = cubies.find(c => c.position.equals(new THREE.Vector3(...pose.position)));
    const sticker = new THREE.Mesh(tile, materials.empty);
    sticker.position.copy(normal).multiplyScalar(.481);
    sticker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    sticker.userData = { face, index, normal, color: null };
    cubie.add(sticker);
    stickers.push(sticker);
  }
  let axis = new THREE.Vector3(), angle = 0;
  function resetTurn() {
    for (const cubie of cubies) {
      group.add(cubie);
      cubie.position.copy(cubie.userData.home);
      cubie.quaternion.identity();
    }
    pivot.quaternion.identity();
  }
  return {
    group, pivot, stickers,
    setState(cube) {
      if (!FACES.every(face => Array.isArray(cube?.[face]) && cube[face].length === 9 &&
        cube[face].every(color => color === null || COLORS.includes(color)))) throw new Error('INVALID_CUBE');
      resetTurn();
      for (const sticker of stickers) {
        const color = cube[sticker.userData.face][sticker.userData.index];
        sticker.userData.color = color;
        sticker.material = materials[color ?? 'empty'];
      }
    },
    beginTurn(move) {
      const info = describeMove(move);
      resetTurn();
      axis = new THREE.Vector3(...stickerPose(info.face, 4).normal);
      angle = -Math.PI / 2 * info.turns * (info.direction === 'clockwise' ? 1 : -1);
      for (const cubie of cubies) if (cubie.position.dot(axis) === 1) pivot.add(cubie);
    },
    setTurnProgress(progress) { pivot.quaternion.setFromAxisAngle(axis, angle * progress); },
    dispose() { box.dispose(); tile.dispose(); plastic.dispose(); Object.values(materials).forEach(material => material.dispose()); },
  };
}

export function createCube3D({ canvas, onError }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, .1, 50);
  const model = createCubeModel();
  scene.add(model.group, new THREE.HemisphereLight(0xffffff, 0x53607b, 2));
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(4, 7, 5);
  scene.add(light);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let azimuth = .6, elevation = .45, active = false, disposed = false;
  let raf = null, animation = null, pointer = null;
  let renderWidth = 0, renderHeight = 0;

  function draw(time) {
    raf = null;
    if (!active || disposed) return;
    try {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      if (width !== renderWidth || height !== renderHeight) {
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderWidth = width; renderHeight = height;
      }
      camera.position.set(9 * Math.cos(elevation) * Math.sin(azimuth), 9 * Math.sin(elevation), 9 * Math.cos(elevation) * Math.cos(azimuth));
      camera.lookAt(0, 0, 0);
      if (animation) {
        animation.started ??= time;
        const progress = Math.min(1, (time - animation.started) / animation.duration);
        model.setTurnProgress(progress * progress * (3 - 2 * progress));
        if (progress === 1) {
          const finished = animation;
          animation = null;
          model.setState(finished.target);
          finished.resolve(true);
        }
      }
      renderer.render(scene, camera);
      if (animation) invalidate();
    } catch { cancel(); onError(); }
  }
  function invalidate() { if (active && !disposed && raf === null) raf = requestAnimationFrame(draw); }
  function cancel() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    if (animation) {
      const interrupted = animation;
      animation = null;
      model.setState(interrupted.source);
      interrupted.resolve(false);
    }
  }
  function orbit(dx, dy) {
    azimuth += dx;
    elevation = Math.max(-1.45, Math.min(1.45, elevation + dy));
    invalidate();
  }
  function down(event) {
    if (pointer || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }
  function move(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    orbit((pointer.x - event.clientX) * .009, (event.clientY - pointer.y) * .009);
    pointer.x = event.clientX; pointer.y = event.clientY;
  }
  function up(event) { if (pointer?.id === event.pointerId) pointer = null; }
  function key(event) {
    const delta = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, .15], ArrowDown: [0, -.15] }[event.key];
    if (delta) { event.preventDefault(); orbit(...delta); }
  }
  function lost(event) { event.preventDefault(); cancel(); onError(); }
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, lostpointercapture: up, keydown: key, webglcontextlost: lost };
  Object.entries(events).forEach(([event, handler]) => canvas.addEventListener(event, handler));
  const observer = new ResizeObserver(invalidate);
  observer.observe(canvas);
  return {
    setState(cube) { cancel(); model.setState(cube); invalidate(); },
    animate(source, target, move) {
      cancel();
      if (!active || reducedMotion.matches) { model.setState(target); invalidate(); return Promise.resolve(true); }
      model.setState(source);
      model.beginTurn(move);
      return new Promise(resolve => {
        animation = { source, target, resolve, started: null, duration: move.endsWith('2') ? 800 : 550 };
        invalidate();
      });
    },
    setVisible(visible) {
      active = visible;
      if (active) invalidate();
      else { cancel(); pointer = null; }
    },
    resetView() { azimuth = .6; elevation = .45; invalidate(); },
    cancel() { cancel(); invalidate(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancel();
      observer.disconnect();
      Object.entries(events).forEach(([event, handler]) => canvas.removeEventListener(event, handler));
      model.dispose(); renderer.dispose();
    },
  };
}
