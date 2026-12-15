import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { OBSTACLE_SIZE, validateObstaclePosition } from '../config/arenaConfig.js';
import { buildArenaScene } from './ArenaBuilder.js';
import { RobotMesh } from './RobotMesh.js';

function createObstacleTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#1b1f26';
  ctx.lineWidth = 34;
  for (let d = -256; d < 512; d += 76) {
    ctx.beginPath();
    ctx.moveTo(d, 270);
    ctx.lineTo(d + 270, -14);
    ctx.stroke();
  }

  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 242);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFaultCubeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1f232a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(24, 24);
  ctx.lineTo(104, 104);
  ctx.moveTo(104, 24);
  ctx.lineTo(24, 104);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Manages the Three.js WebGLRenderer, lighting, OrbitControls camera presets,
 * dynamic 3D cargo cubes, obstacles, robots, interactive obstacle placement, and 3D-to-2D popups.
 */
export class SceneManager {
  constructor(container, popupLayer, sim, onObstacleEdited) {
    this.container = container;
    this.popupLayer = popupLayer;
    this.sim = sim;
    this.onObstacleEdited = onObstacleEdited;

    this.overlays = { lidar: true, path: true, labels: true };
    this.cameraPreset = 'isometric';
    this.editObstaclesMode = false;
    this.activePopups = [];

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    // Scene & Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1c2129');
    this.scene.fog = new THREE.Fog('#1c2129', 24, 48);

    // Camera
    this.camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    this.camera.position.set(0, 12.6, 11.4);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.08;
    this.controls.minPolarAngle = 0.06;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 26;
    this.controls.target.set(0, 0, 0.25);

    this.camGoalPos = new THREE.Vector3(0, 12.6, 11.4);
    this.camGoalTarget = new THREE.Vector3(0, 0, 0.25);
    this.isTransitioningCam = false;
    this.showcaseAngle = 0;

    // Lighting
    const hemi = new THREE.HemisphereLight('#f0f6ff', '#3a4250', 1.1);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff8ed', 1.75);
    keyLight.position.set(7.5, 14, 9.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 32;
    keyLight.shadow.bias = -0.0006;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.45);
    rimLight.position.set(-8, 6, -8);
    this.scene.add(rimLight);

    // Golden Rush center spotlight
    this.goldenLight = new THREE.PointLight('#fbbf24', 0, 12, 1.5);
    this.goldenLight.position.set(0, 4.5, 0);
    this.scene.add(this.goldenLight);

    // Build static arena
    const { bayFeedbackMeshes } = buildArenaScene(
      this.scene,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.bayFeedbackMeshes = bayFeedbackMeshes;

    // Robots
    this.robotMeshes = {
      A: new RobotMesh(this.scene, 'A'),
      B: new RobotMesh(this.scene, 'B'),
    };

    // Cargo cube meshes map
    this.cubeGroup = new THREE.Group();
    this.scene.add(this.cubeGroup);
    this.cubeMeshes = new Map();
    this.cubeGeo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
    this.faultTexture = createFaultCubeTexture();

    // Obstacle meshes map
    this.obstacleGroup = new THREE.Group();
    this.scene.add(this.obstacleGroup);
    this.obstacleTexture = createObstacleTexture();
    this.obstacleMeshes = new Map();

    // Edit Mode Ghost Preview
    this.ghostMesh = new THREE.Mesh(
      new THREE.BoxGeometry(OBSTACLE_SIZE, 0.52, OBSTACLE_SIZE),
      new THREE.MeshBasicMaterial({
        color: '#22c55e',
        transparent: true,
        opacity: 0.55,
      })
    );
    this.ghostMesh.position.y = 0.26;
    this.ghostMesh.visible = false;
    this.scene.add(this.ghostMesh);

    // Raycaster for obstacle editing
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.#bindEvents();
    this.syncFromSimulation(0.016);
  }

  setCameraPreset(preset) {
    this.cameraPreset = preset;
    if (preset === 'isometric') {
      this.camGoalPos.set(0, 12.6, 11.4);
      this.camGoalTarget.set(0, 0, 0.25);
      this.isTransitioningCam = true;
    } else if (preset === 'topdown') {
      this.camGoalPos.set(0, 16.5, 0.01);
      this.camGoalTarget.set(0, 0, 0);
      this.isTransitioningCam = true;
    } else if (preset === 'showcase') {
      this.isTransitioningCam = false;
      this.showcaseAngle = Math.atan2(this.camera.position.z, this.camera.position.x);
    }
  }

  setOverlays(partial) {
    this.overlays = { ...this.overlays, ...partial };
  }

  setEditObstaclesMode(enabled) {
    this.editObstaclesMode = enabled;
    this.ghostMesh.visible = false;
    this.renderer.domElement.style.cursor = enabled ? 'crosshair' : 'grab';
  }

  update(dt) {
    // Camera updates
    if (this.cameraPreset === 'followA' || this.cameraPreset === 'followB') {
      const team = this.cameraPreset === 'followA' ? 'A' : 'B';
      const robot = this.sim.robots.find((r) => r.team === team);
      if (robot) {
        const backX = robot.x - Math.cos(robot.heading) * 2.8;
        const backZ = robot.z - Math.sin(robot.heading) * 2.8;
        this.camGoalPos.set(backX, 2.9, backZ);
        this.camGoalTarget.set(robot.x, 0.25, robot.z);
        this.camera.position.lerp(this.camGoalPos, Math.min(1, dt * 4.5));
        this.controls.target.lerp(this.camGoalTarget, Math.min(1, dt * 6));
      }
    } else if (this.cameraPreset === 'showcase') {
      this.showcaseAngle += dt * 0.22;
      const r = 13.8;
      this.camera.position.set(Math.cos(this.showcaseAngle) * r, 9.6, Math.sin(this.showcaseAngle) * r);
      this.controls.target.set(0, 0, 0);
    } else if (this.isTransitioningCam) {
      this.camera.position.lerp(this.camGoalPos, Math.min(1, dt * 5));
      this.controls.target.lerp(this.camGoalTarget, Math.min(1, dt * 6));
      if (this.camera.position.distanceTo(this.camGoalPos) < 0.05) {
        this.isTransitioningCam = false;
      }
    }

    this.controls.update();
    this.syncFromSimulation(dt);
    this.renderer.render(this.scene, this.camera);
  }

  syncFromSimulation(dt) {
    // 1. Golden Rush pulse light
    if (this.sim.ruleEngine.isGoldenRush() && this.sim.ruleEngine.phase === 'RUNNING') {
      const pulse = 1.6 + Math.sin(performance.now() * 0.008) * 0.7;
      this.goldenLight.intensity = pulse;
    } else {
      this.goldenLight.intensity = Math.max(0, this.goldenLight.intensity - dt * 4);
    }

    // 2. Depot flash feedback
    const flashes = this.sim.ruleEngine.consumeDepotFlashes();
    for (const f of flashes) {
      const entry = this.bayFeedbackMeshes[f.depotId];
      if (entry) {
        entry.timer = 0.85;
        entry.ok = f.ok;
        entry.mesh.material.color.set(f.ok ? '#22c55e' : '#ef4444');
      }
    }
    for (const entry of Object.values(this.bayFeedbackMeshes)) {
      if (entry.timer > 0) {
        entry.timer = Math.max(0, entry.timer - dt);
        entry.mesh.material.opacity = (entry.timer / 0.85) * 0.55;
      } else {
        entry.mesh.material.opacity = 0;
      }
    }

    // 3. Cargo Cubes sync
    const activeIds = new Set();
    for (const cube of this.sim.cubes) {
      activeIds.add(cube.id);
      let mesh = this.cubeMeshes.get(cube.id);
      if (!mesh) {
        const mat = cube.isFault
          ? new THREE.MeshStandardMaterial({
              map: this.faultTexture,
              roughness: 0.45,
              metalness: 0.15,
            })
          : new THREE.MeshStandardMaterial({
              color: cube.color,
              roughness: 0.35,
              metalness: 0.08,
            });
        mesh = new THREE.Mesh(this.cubeGeo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.cubeGroup.add(mesh);
        this.cubeMeshes.set(cube.id, mesh);
      }
      mesh.position.set(cube.x, cube.y, cube.z);
      mesh.rotation.y = cube.yaw;
    }
    for (const [id, mesh] of this.cubeMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.cubeGroup.remove(mesh);
        mesh.material.dispose();
        this.cubeMeshes.delete(id);
      }
    }

    // 4. Obstacles sync
    const obsIds = new Set();
    for (const obs of this.sim.obstacles) {
      obsIds.add(obs.id);
      let entry = this.obstacleMeshes.get(obs.id);
      if (!entry) {
        const padMat = new THREE.MeshBasicMaterial({
          color: '#eab308',
          transparent: true,
          opacity: 0.32,
        });
        const pad = new THREE.Mesh(
          new THREE.PlaneGeometry(OBSTACLE_SIZE + 0.14, OBSTACLE_SIZE + 0.14),
          padMat
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(obs.homeX, 0.012, obs.homeZ);

        const boxMat = new THREE.MeshStandardMaterial({
          map: this.obstacleTexture,
          roughness: 0.45,
          metalness: 0.15,
          emissive: new THREE.Color('#000000'),
        });
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(OBSTACLE_SIZE, 0.56, OBSTACLE_SIZE),
          boxMat
        );
        box.castShadow = true;
        box.receiveShadow = true;
        this.obstacleGroup.add(pad, box);
        entry = { pad, box, boxMat, padMat };
        this.obstacleMeshes.set(obs.id, entry);
      }
      entry.pad.position.set(obs.homeX, 0.012, obs.homeZ);
      entry.padMat.color.set(obs.displaced ? '#ef4444' : '#eab308');

      entry.box.position.set(obs.x, 0.28, obs.z);
      entry.box.rotation.set(obs.tiltX, 0, obs.tiltZ);
      entry.boxMat.emissive.setRGB(obs.hitFlash * 0.8, 0, 0);
    }
    for (const [id, entry] of this.obstacleMeshes.entries()) {
      if (!obsIds.has(id)) {
        this.obstacleGroup.remove(entry.pad, entry.box);
        entry.padMat.dispose();
        entry.boxMat.dispose();
        entry.box.geometry.dispose();
        entry.pad.geometry.dispose();
        this.obstacleMeshes.delete(id);
      }
    }

    // 5. Robots sync
    for (const robot of this.sim.robots) {
      this.robotMeshes[robot.team].sync(robot, {
        showLidar: this.overlays.lidar,
        showPath: this.overlays.path,
        showLabels: this.overlays.labels,
      });
    }

    // 6. Floating 3D-to-2D Popups
    this.#updatePopups(dt);
  }

  #updatePopups(dt) {
    const newPopups = this.sim.ruleEngine.consumePopups();
    for (const p of newPopups) {
      const el = document.createElement('div');
      el.className = `world-popup world-popup--${p.type}`;
      el.textContent = p.text;
      this.popupLayer.appendChild(el);
      this.activePopups.push({ ...p, maxTtl: p.ttl, el });
    }

    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const tmp = new THREE.Vector3();

    for (let i = this.activePopups.length - 1; i >= 0; i--) {
      const p = this.activePopups[i];
      p.ttl -= dt;
      if (p.ttl <= 0) {
        p.el.remove();
        this.activePopups.splice(i, 1);
        continue;
      }
      const progress = 1 - p.ttl / p.maxTtl;
      tmp.set(p.worldPos.x, p.worldPos.y + progress * 0.9, p.worldPos.z);
      tmp.project(this.camera);

      if (tmp.z > 1) {
        p.el.style.opacity = '0';
        continue;
      }
      const sx = (tmp.x * 0.5 + 0.5) * w;
      const sy = (-tmp.y * 0.5 + 0.5) * h;
      p.el.style.transform = `translate(-50%, -50%) translate(${sx}px, ${sy}px)`;
      p.el.style.opacity = String(Math.min(1, p.ttl * 2.2));
    }
  }

  #bindEvents() {
    window.addEventListener('resize', () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (w === 0 || h === 0) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });

    const getFloorPoint = (clientX, clientY) => {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hit = new THREE.Vector3();
      return this.raycaster.ray.intersectPlane(this.floorPlane, hit) ? hit : null;
    };

    this.renderer.domElement.addEventListener('pointermove', (e) => {
      if (!this.editObstaclesMode) return;
      const hit = getFloorPoint(e.clientX, e.clientY);
      if (!hit) {
        this.ghostMesh.visible = false;
        return;
      }
      const snapX = Math.round(hit.x * 10) / 10;
      const snapZ = Math.round(hit.z * 10) / 10;
      this.ghostMesh.visible = true;
      this.ghostMesh.position.set(snapX, 0.26, snapZ);

      const hoveringObs = this.sim.obstacles.some(
        (o) => Math.hypot(o.x - snapX, o.z - snapZ) < 0.55
      );
      if (hoveringObs) {
        this.ghostMesh.material.color.set('#f59e0b');
      } else {
        const check = validateObstaclePosition(
          snapX,
          snapZ,
          this.sim.obstacles,
          this.sim.staticRects
        );
        this.ghostMesh.material.color.set(check.ok ? '#22c55e' : '#ef4444');
      }
    });

    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && (this.cameraPreset === 'showcase' || this.isTransitioningCam)) {
        this.isTransitioningCam = false;
        if (this.cameraPreset === 'showcase') {
          this.cameraPreset = 'custom';
        }
      }

      if (!this.editObstaclesMode || e.button !== 0) return;
      const hit = getFloorPoint(e.clientX, e.clientY);
      if (!hit) return;

      const snapX = Math.round(hit.x * 10) / 10;
      const snapZ = Math.round(hit.z * 10) / 10;

      // If clicked near existing obstacle, remove it; otherwise try adding
      if (this.sim.removeObstacleAt(snapX, snapZ, 0.55)) {
        this.onObstacleEdited?.({ action: 'removed' });
      } else {
        const res = this.sim.addObstacleAt(snapX, snapZ);
        this.onObstacleEdited?.({ action: 'added', ...res });
      }
    });
  }
}
