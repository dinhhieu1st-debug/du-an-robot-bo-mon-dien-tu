import * as THREE from 'three';
import { TEAMS } from '../config/arenaConfig.js';

function createBadgeTexture(teamId, statusText = '') {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  const cfg = TEAMS[teamId];

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Pill background
  ctx.fillStyle = 'rgba(13, 18, 26, 0.88)';
  ctx.beginPath();
  ctx.roundRect(14, 14, 292, 84, 24);
  ctx.fill();

  ctx.strokeStyle = cfg.accent;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = cfg.accent;
  ctx.font = '900 34px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (statusText) {
    ctx.fillText(cfg.shortName, 160, 42);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 24px "Segoe UI", Arial, sans-serif';
    ctx.fillText(statusText, 160, 74);
  } else {
    ctx.fillText(cfg.shortName, 160, 56);
  }

  return canvas;
}

/**
 * 3D AGV Robot representation with animated gripper, LiDAR turret,
 * world-space LiDAR ray overlay, A* path overlay, and floating team badge.
 */
export class RobotMesh {
  constructor(scene, teamId) {
    this.teamId = teamId;
    const cfg = TEAMS[teamId];
    this.group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: cfg.bodyColor,
      roughness: 0.35,
      metalness: 0.2,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: '#1e232c',
      roughness: 0.6,
      metalness: 0.3,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.3,
      metalness: 0.75,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: cfg.accent,
      emissive: cfg.accent,
      emissiveIntensity: 0.75,
      roughness: 0.2,
    });

    // Main AGV chassis (local +X is front)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.44), bodyMat);
    chassis.position.set(0, 0.13, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.group.add(chassis);

    // Top deck housing
    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.34), darkMat);
    topDeck.position.set(-0.04, 0.24, 0);
    topDeck.castShadow = true;
    this.group.add(topDeck);

    // Glowing Team LED perimeter strip
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.032, 0.46), accentMat);
    ledStrip.position.set(0, 0.16, 0);
    this.group.add(ledStrip);

    // Front bumper & color sensor window
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.38), darkMat);
    bumper.position.set(0.27, 0.1, 0);
    this.group.add(bumper);

    this.colorSensorMat = new THREE.MeshBasicMaterial({ color: cfg.accent });
    const sensorEye = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.12), this.colorSensorMat);
    sensorEye.position.set(0.295, 0.11, 0);
    this.group.add(sensorEye);

    // 4 Rubber Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.06, 16);
    wheelGeo.rotateX(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.066, 12);
    hubGeo.rotateX(Math.PI / 2);

    for (const wx of [-0.16, 0.16]) {
      for (const wz of [-0.23, 0.23]) {
        const wheel = new THREE.Mesh(wheelGeo, darkMat);
        wheel.position.set(wx, 0.085, wz);
        wheel.castShadow = true;
        const hub = new THREE.Mesh(hubGeo, metalMat);
        hub.position.copy(wheel.position);
        this.group.add(wheel, hub);
      }
    }

    // Spinning LiDAR Turret on top
    this.turret = new THREE.Group();
    this.turret.position.set(-0.04, 0.31, 0);
    const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.07, 16), darkMat);
    const turretCap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.025, 16), accentMat);
    turretCap.position.y = 0.045;
    this.turret.add(turretBase, turretCap);
    this.group.add(this.turret);

    // Animated Front Gripper Arms
    const armGeo = new THREE.BoxGeometry(0.22, 0.06, 0.045);
    this.leftArm = new THREE.Mesh(armGeo, metalMat);
    this.leftArm.position.set(0.34, 0.11, -0.14);
    this.leftArm.castShadow = true;
    this.rightArm = new THREE.Mesh(armGeo, metalMat);
    this.rightArm.position.set(0.34, 0.11, 0.14);
    this.rightArm.castShadow = true;
    this.group.add(this.leftArm, this.rightArm);

    // Floating Team Badge Sprite
    this.lastBannerText = '__INIT__';
    this.badgeCanvas = createBadgeTexture(teamId, '');
    this.badgeTex = new THREE.CanvasTexture(this.badgeCanvas);
    this.badgeTex.colorSpace = THREE.SRGBColorSpace;
    this.badgeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.badgeTex, depthTest: false })
    );
    this.badgeSprite.position.set(0, 0.78, 0);
    this.badgeSprite.scale.set(0.95, 0.34, 1);
    this.badgeSprite.renderOrder = 10;
    this.group.add(this.badgeSprite);

    scene.add(this.group);

    // World-space LiDAR Rays (7 segments = 14 vertices)
    const rayPositions = new Float32Array(7 * 2 * 3);
    const rayColors = new Float32Array(7 * 2 * 3);
    const rayGeo = new THREE.BufferGeometry();
    rayGeo.setAttribute('position', new THREE.BufferAttribute(rayPositions, 3));
    rayGeo.setAttribute('color', new THREE.BufferAttribute(rayColors, 3));
    this.lidarLines = new THREE.LineSegments(
      rayGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
      })
    );
    scene.add(this.lidarLines);

    // World-space A* Path Line
    const pathGeo = new THREE.BufferGeometry();
    pathGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3));
    pathGeo.setDrawRange(0, 0);
    this.pathLine = new THREE.Line(
      pathGeo,
      new THREE.LineBasicMaterial({
        color: cfg.accent,
        transparent: true,
        opacity: 0.78,
      })
    );
    scene.add(this.pathLine);
  }

  sync(robot, { showLidar, showPath, showLabels }) {
    this.group.position.set(robot.x, 0, robot.z);
    this.group.rotation.y = -robot.heading;
    this.turret.rotation.y = robot.lidarTurretAngle;

    // Gripper open/close
    const zOffset = 0.125 + robot.gripperOpen * 0.065;
    this.leftArm.position.z = -zOffset;
    this.rightArm.position.z = zOffset;

    // Color sensor eye
    this.colorSensorMat.color.set(robot.colorSensorHex || TEAMS[this.teamId].accent);

    // Badge visibility & text update only when banner changes
    this.badgeSprite.visible = showLabels;
    if (showLabels && robot.statusBanner !== this.lastBannerText) {
      this.lastBannerText = robot.statusBanner;
      const updated = createBadgeTexture(this.teamId, robot.statusBanner);
      const ctx = this.badgeCanvas.getContext('2d');
      ctx.clearRect(0, 0, this.badgeCanvas.width, this.badgeCanvas.height);
      ctx.drawImage(updated, 0, 0);
      this.badgeTex.needsUpdate = true;
    }

    // Update LiDAR rays
    this.lidarLines.visible = showLidar && robot.state !== 'RETRY_COOLDOWN';
    if (this.lidarLines.visible) {
      const posAttr = this.lidarLines.geometry.getAttribute('position');
      const colAttr = this.lidarLines.geometry.getAttribute('color');
      const originY = 0.28;

      for (let i = 0; i < robot.lidarRays.length; i++) {
        const ray = robot.lidarRays[i];
        const worldAngle = robot.heading + ray.angleOffset;
        const ex = robot.x + Math.cos(worldAngle) * ray.dist;
        const ez = robot.z + Math.sin(worldAngle) * ray.dist;

        posAttr.setXYZ(i * 2, robot.x, originY, robot.z);
        posAttr.setXYZ(i * 2 + 1, ex, originY, ez);

        let r = 0.15;
        let g = 0.88;
        let b = 0.45;
        if (ray.hitType === 'obstacle' || ray.hitType === 'rival') {
          if (ray.dist < 1.0) {
            r = 0.96;
            g = 0.25;
            b = 0.25;
          } else {
            r = 0.96;
            g = 0.72;
            b = 0.12;
          }
        } else if (ray.hitType === 'wall' && ray.dist < 1.1) {
          r = 0.96;
          g = 0.72;
          b = 0.12;
        }
        colAttr.setXYZ(i * 2, r, g, b);
        colAttr.setXYZ(i * 2 + 1, r, g, b);
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }

    // Update A* path
    this.pathLine.visible = showPath && robot.path.length > 0 && robot.state !== 'RETRY_COOLDOWN';
    if (this.pathLine.visible) {
      const posAttr = this.pathLine.geometry.getAttribute('position');
      const count = Math.min(63, robot.path.length + 1);
      posAttr.setXYZ(0, robot.x, 0.05, robot.z);
      for (let i = 0; i < count - 1; i++) {
        posAttr.setXYZ(i + 1, robot.path[i].x, 0.05, robot.path[i].z);
      }
      posAttr.needsUpdate = true;
      this.pathLine.geometry.setDrawRange(0, count);
    }
  }
}
