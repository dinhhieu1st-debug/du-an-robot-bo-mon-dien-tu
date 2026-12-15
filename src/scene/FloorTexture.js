import * as THREE from 'three';
import { ARENA, DEPOTS, TEAMS } from '../config/arenaConfig.js';

const W = 2800;
const H = 2000;

function toPx(x, z) {
  return {
    x: ((x + ARENA.halfW) / ARENA.width) * W,
    y: ((z + ARENA.halfD) / ARENA.depth) * H,
  };
}

function worldScale(len) {
  return (len / ARENA.width) * W; // 200 px per world unit
}

function drawHazardRect(ctx, x, y, w, h, stripePitch = 28) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#e5b822';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#1b1f26';
  ctx.lineWidth = stripePitch * 0.52;
  const span = w + h;
  for (let d = -h; d < span; d += stripePitch) {
    ctx.beginPath();
    ctx.moveTo(x + d, y + h + 10);
    ctx.lineTo(x + d + h + 20, y - 10);
    ctx.stroke();
  }
  ctx.restore();
}

function drawChevrons(ctx, points, count = 4) {
  // Sample points along polyline/curve and draw white chevrons pointing toward depot
  const segs = [];
  let totalLen = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const len = Math.hypot(dx, dy);
    segs.push({ p0: points[i], p1: points[i + 1], len, angle: Math.atan2(dy, dx) });
    totalLen += len;
  }

  for (let c = 1; c <= count; c++) {
    const targetDist = (c / (count + 1)) * totalLen;
    let acc = 0;
    for (const s of segs) {
      if (acc + s.len >= targetDist) {
        const t = (targetDist - acc) / s.len;
        const cx = s.p0.x + (s.p1.x - s.p0.x) * t;
        const cy = s.p0.y + (s.p1.y - s.p0.y) * t;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(s.angle);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-14, -14);
        ctx.lineTo(6, 0);
        ctx.lineTo(-14, 14);
        ctx.stroke();
        ctx.restore();
        break;
      }
      acc += s.len;
    }
  }
}

/**
 * Generates high-resolution procedural floor texture matching the reference arena layout.
 */
export function createArenaFloorTexture(maxAnisotropy = 8) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Concrete base
  ctx.fillStyle = '#aeb3ba';
  ctx.fillRect(0, 0, W, H);

  // Subtle concrete tile noise
  for (let i = 0; i < 4500; i++) {
    const rx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const ry = (Math.sin(i * 78.233) * 23421.631) % 1;
    const x = Math.abs(rx) * W;
    const y = Math.abs(ry) * H;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(20,25,30,0.04)';
    ctx.fillRect(x, y, 5, 5);
  }

  // 2. Concrete expansion tile grid (every 1.0 world unit = 200px)
  const step = worldScale(1.0);
  ctx.strokeStyle = 'rgba(65, 72, 82, 0.34)';
  ctx.lineWidth = 3;
  for (let gx = 0; gx <= W; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 0; gy <= H; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // 3. Guided colored lanes from Hub to each of the 7 depots
  const laneWidthPx = worldScale(0.38);
  for (const depot of DEPOTS) {
    const pts = depot.lanePoints.map((p) => toPx(p.x, p.z));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle dark border for contrast
    ctx.strokeStyle = 'rgba(20, 24, 30, 0.32)';
    ctx.lineWidth = laneWidthPx + 10;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 3) {
      ctx.quadraticCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y);
    } else {
      ctx.lineTo(pts[1].x, pts[1].y);
    }
    ctx.stroke();

    // Main colored lane
    ctx.strokeStyle = depot.color;
    ctx.lineWidth = laneWidthPx;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 3) {
      ctx.quadraticCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y);
    } else {
      ctx.lineTo(pts[1].x, pts[1].y);
    }
    ctx.stroke();
    ctx.restore();

    // Sample curve for chevrons
    if (pts.length === 3) {
      const sampled = [];
      for (let t = 0; t <= 1.001; t += 0.1) {
        const u = 1 - t;
        sampled.push({
          x: u * u * pts[0].x + 2 * u * t * pts[1].x + t * t * pts[2].x,
          y: u * u * pts[0].y + 2 * u * t * pts[1].y + t * t * pts[2].y,
        });
      }
      drawChevrons(ctx, sampled, 4);
    } else {
      drawChevrons(ctx, pts, 3);
    }
  }

  // 4. Depot floor aprons, docking boxes & yellow-black hazard entry pads
  for (const depot of DEPOTS) {
    const tl = toPx(depot.apron.minX, depot.apron.minZ);
    const br = toPx(depot.apron.maxX, depot.apron.maxZ);
    const aw = br.x - tl.x;
    const ah = br.y - tl.y;

    // Apron fill + colored perimeter outline
    ctx.fillStyle = 'rgba(205, 210, 216, 0.35)';
    ctx.fillRect(tl.x, tl.y, aw, ah);
    ctx.strokeStyle = depot.color;
    ctx.lineWidth = 10;
    ctx.strokeRect(tl.x, tl.y, aw, ah);

    // Docking bay target box
    const bayPx = toPx(depot.bay.x, depot.bay.z);
    const bayBoxSize = worldScale(0.84);
    ctx.save();
    ctx.fillStyle = 'rgba(28, 34, 42, 0.2)';
    ctx.fillRect(bayPx.x - bayBoxSize / 2, bayPx.y - bayBoxSize / 2, bayBoxSize, bayBoxSize);
    ctx.strokeStyle = depot.color;
    ctx.lineWidth = 8;
    ctx.strokeRect(bayPx.x - bayBoxSize / 2, bayPx.y - bayBoxSize / 2, bayBoxSize, bayBoxSize);
    ctx.fillStyle = '#18202a';
    ctx.font = '900 30px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(depot.code, bayPx.x, bayPx.y);

    // Hazard strip right at the bay threshold
    if (depot.wall === 'top') {
      drawHazardRect(ctx, bayPx.x - bayBoxSize / 2, tl.y + 6, bayBoxSize, 26);
    } else if (depot.wall === 'bottom') {
      drawHazardRect(ctx, bayPx.x - bayBoxSize / 2, br.y - 32, bayBoxSize, 26);
    } else if (depot.wall === 'left') {
      drawHazardRect(ctx, tl.x + 6, bayPx.y - bayBoxSize / 2, 26, bayBoxSize);
    } else {
      drawHazardRect(ctx, br.x - 32, bayPx.y - bayBoxSize / 2, 26, bayBoxSize);
    }
    ctx.restore();
  }

  // 5. Robot starting positions and Retry labels
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const teamKey of ['A', 'B']) {
    const tCfg = TEAMS[teamKey];
    const pos = toPx(tCfg.startX, tCfg.startZ - 0.48);
    ctx.fillStyle = tCfg.accent;
    ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`ĐỘI ${teamKey} · XUẤT PHÁT / RETRY`, pos.x, pos.y);
  }

  // 6. Central Collection Hub
  const center = toPx(0, 0);
  const outerR = worldScale(ARENA.hubRadius);
  const innerR = worldScale(ARENA.hubRadius - 0.16);
  const startCoreR = worldScale(ARENA.hubInnerStartRadius);

  // Outer hazard ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(center.x, center.y, outerR, 0, Math.PI * 2);
  ctx.arc(center.x, center.y, innerR, 0, Math.PI * 2, true);
  ctx.clip();
  drawHazardRect(ctx, center.x - outerR, center.y - outerR, outerR * 2, outerR * 2, 34);
  ctx.restore();

  // Ring outlines
  ctx.strokeStyle = '#1b1f26';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(center.x, center.y, outerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(center.x, center.y, innerR, 0, Math.PI * 2);
  ctx.stroke();

  // Hub bright concrete disc
  ctx.fillStyle = '#c8cdd4';
  ctx.beginPath();
  ctx.arc(center.x, center.y, innerR - 3, 0, Math.PI * 2);
  ctx.fill();

  // Inner start zone ring (separating start pads from cargo annulus)
  ctx.strokeStyle = 'rgba(40, 48, 58, 0.35)';
  ctx.setLineDash([16, 12]);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(center.x, center.y, startCoreR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Team A & Team B Start Pads inside inner core
  for (const teamKey of ['A', 'B']) {
    const tCfg = TEAMS[teamKey];
    const p = toPx(tCfg.startX, tCfg.startZ);
    const padR = worldScale(0.32);
    ctx.fillStyle = 'rgba(22, 28, 35, 0.12)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, padR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = tCfg.accent;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(p.x, p.y, padR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#1b2028';
    ctx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(teamKey, p.x, p.y);
  }

  // Center Hub Text matching reference image
  ctx.fillStyle = '#1a1f26';
  ctx.font = '900 44px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KHU VỰC THU GOM', center.x, center.y - 68);
  ctx.fillStyle = '#3c434d';
  ctx.font = '700 28px "Segoe UI", Arial, sans-serif';
  ctx.fillText('CENTRAL COLLECTION HUB', center.x, center.y + 68);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}
