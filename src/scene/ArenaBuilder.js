import * as THREE from 'three';
import { ARENA, DEPOTS } from '../config/arenaConfig.js';
import { createArenaFloorTexture } from './FloorTexture.js';

function createSignboardTexture(depot) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');

  // Rich colored background with subtle top highlight
  ctx.fillStyle = depot.color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, 0, canvas.width, 28);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  // Main Vietnamese title
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 72px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`${depot.code} • ${depot.nameVi}`, canvas.width / 2, 92);

  // English subtitle + point badge
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '700 34px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`${depot.nameEn}  •  +${depot.basePoints}đ`, canvas.width / 2, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildShelvingRack(box, colorHex) {
  const group = new THREE.Group();
  const w = box.maxX - box.minX;
  const d = box.maxZ - box.minZ;
  const cx = (box.minX + box.maxX) * 0.5;
  const cz = (box.minZ + box.maxZ) * 0.5;

  const rackHeight = 0.88;
  const postMat = new THREE.MeshStandardMaterial({
    color: '#2c333d',
    metalness: 0.6,
    roughness: 0.4,
  });
  const shelfMat = new THREE.MeshStandardMaterial({
    color: '#4a5360',
    metalness: 0.4,
    roughness: 0.55,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.42,
    metalness: 0.08,
  });
  const palletMat = new THREE.MeshStandardMaterial({
    color: '#9c7848',
    roughness: 0.8,
  });

  // 4 steel posts
  const postGeo = new THREE.BoxGeometry(0.05, rackHeight, 0.05);
  const pxOff = w * 0.5 - 0.04;
  const pzOff = d * 0.5 - 0.04;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(sx * pxOff, rackHeight * 0.5, sz * pzOff);
      post.castShadow = true;
      post.receiveShadow = true;
      group.add(post);
    }
  }

  // Wooden pallet base + 2 shelf tiers
  const pallet = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.05, d - 0.04), palletMat);
  pallet.position.y = 0.025;
  pallet.receiveShadow = true;
  group.add(pallet);

  const shelfGeo = new THREE.BoxGeometry(w - 0.02, 0.04, d - 0.02);
  const tierHeights = [0.42, 0.82];
  for (const ty of tierHeights) {
    const shelf = new THREE.Mesh(shelfGeo, shelfMat);
    shelf.position.y = ty;
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    group.add(shelf);
  }

  // Pre-stocked colored crates on pallet and shelves
  const crateW = Math.min(0.24, (w - 0.14) / 3);
  const crateD = Math.min(0.24, (d - 0.14) / 2);
  const crateGeo = new THREE.BoxGeometry(crateW, 0.22, crateD);
  const levelYs = [0.16, 0.55, 0.95];
  for (let l = 0; l < levelYs.length; l++) {
    const cols = l === 2 ? 2 : 3;
    for (let c = 0; c < cols; c++) {
      const ox = (c - (cols - 1) / 2) * (crateW + 0.04);
      const oz = (l % 2 === 0 ? -0.1 : 0.1) * d;
      const crate = new THREE.Mesh(crateGeo, crateMat);
      crate.position.set(ox, levelYs[l], oz);
      crate.castShadow = true;
      crate.receiveShadow = true;
      group.add(crate);
    }
  }

  group.position.set(cx, 0, cz);
  return group;
}

/**
 * Builds the entire 3D stadium: studio base, floor, perimeter walls,
 * 7 colored depots (shelving racks, signboards, bay feedback pads), and golden rush accent light.
 */
export function buildArenaScene(scene, maxAnisotropy) {
  const arenaGroup = new THREE.Group();
  const bayFeedbackMeshes = {};

  // Outer dark studio deck
  const baseDeck = new THREE.Mesh(
    new THREE.BoxGeometry(ARENA.width + 1.4, 0.35, ARENA.depth + 1.4),
    new THREE.MeshStandardMaterial({ color: '#1b2028', roughness: 0.85, metalness: 0.15 })
  );
  baseDeck.position.y = -0.18;
  baseDeck.receiveShadow = true;
  arenaGroup.add(baseDeck);

  // Arena Floor
  const floorTex = createArenaFloorTexture(maxAnisotropy);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA.width, ARENA.depth),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.78,
      metalness: 0.05,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  arenaGroup.add(floor);

  // Perimeter Concrete Walls
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#737982',
    roughness: 0.82,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#4b5159',
    roughness: 0.65,
    metalness: 0.25,
  });
  const wh = ARENA.wallHeight;
  const wt = ARENA.wallThickness;

  const addWallSegment = (x, z, lenX, lenZ) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(lenX, wh, lenZ), wallMat);
    wall.position.set(x, wh * 0.5, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    arenaGroup.add(wall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(lenX + 0.02, 0.07, lenZ + 0.02), trimMat);
    cap.position.set(x, wh + 0.035, z);
    arenaGroup.add(cap);
  };

  // Top wall (-Z)
  addWallSegment(0, -ARENA.halfD - wt * 0.5, ARENA.width + wt * 2, wt);
  // Left wall (-X)
  addWallSegment(-ARENA.halfW - wt * 0.5, 0, wt, ARENA.depth);
  // Right wall (+X)
  addWallSegment(ARENA.halfW + wt * 0.5, 0, wt, ARENA.depth);

  // Bottom wall (+Z)
  addWallSegment(0, ARENA.halfD + wt * 0.5, ARENA.width + wt * 2, wt);

  // Build 7 Depots: Racks + Signboards + Bay Feedback Pads
  for (const depot of DEPOTS) {
    for (const box of depot.rackBoxes) {
      arenaGroup.add(buildShelvingRack(box, depot.color));
    }

    // Wall signboard
    const signTex = createSignboardTexture(depot);
    const signGroup = new THREE.Group();
    const boardBack = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.68, 0.08),
      new THREE.MeshStandardMaterial({ color: '#222730', roughness: 0.5 })
    );
    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.08, 0.62),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    boardFace.position.z = 0.045;
    signGroup.add(boardBack, boardFace);

    if (depot.wall === 'top') {
      signGroup.position.set(depot.bay.x, wh + 0.42, -ARENA.halfD - 0.05);
      signGroup.rotation.y = 0;
    } else if (depot.wall === 'bottom') {
      signGroup.position.set(depot.bay.x, wh + 0.42, ARENA.halfD + 0.05);
      signGroup.rotation.y = Math.PI;
    } else if (depot.wall === 'left') {
      signGroup.position.set(-ARENA.halfW - 0.05, wh + 0.42, depot.bay.z);
      signGroup.rotation.y = Math.PI / 2;
    } else {
      signGroup.position.set(ARENA.halfW + 0.05, wh + 0.42, depot.bay.z);
      signGroup.rotation.y = -Math.PI / 2;
    }
    arenaGroup.add(signGroup);

    // Bay glow feedback plane
    const fbMat = new THREE.MeshBasicMaterial({
      color: '#22c55e',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const fbMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), fbMat);
    fbMesh.rotation.x = -Math.PI / 2;
    fbMesh.position.set(depot.bay.x, 0.015, depot.bay.z);
    arenaGroup.add(fbMesh);
    bayFeedbackMeshes[depot.id] = { mesh: fbMesh, timer: 0, ok: true };
  }

  scene.add(arenaGroup);

  return {
    arenaGroup,
    bayFeedbackMeshes,
  };
}
