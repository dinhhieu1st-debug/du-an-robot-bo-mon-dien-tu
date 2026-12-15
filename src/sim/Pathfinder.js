import { ARENA, OBSTACLE_SIZE } from '../config/arenaConfig.js';

/**
 * 2D Grid A* Pathfinder with octile heuristic, line-of-sight smoothing,
 * and dynamic obstacle inflation for smooth autonomous AGV navigation.
 */
export class Pathfinder {
  constructor(cellSize = 0.2) {
    this.cellSize = cellSize;
    this.cols = Math.round(ARENA.width / cellSize); // 70
    this.rows = Math.round(ARENA.depth / cellSize); // 50
    this.grid = new Uint8Array(this.cols * this.rows); // 0 = walkable, 1 = blocked
    this.costGrid = new Float32Array(this.cols * this.rows); // soft proximity cost
  }

  worldToGrid(x, z) {
    const col = Math.max(0, Math.min(this.cols - 1, Math.floor((x + ARENA.halfW) / this.cellSize)));
    const row = Math.max(0, Math.min(this.rows - 1, Math.floor((z + ARENA.halfD) / this.cellSize)));
    return { col, row };
  }

  gridToWorld(col, row) {
    return {
      x: -ARENA.halfW + (col + 0.5) * this.cellSize,
      z: -ARENA.halfD + (row + 0.5) * this.cellSize,
    };
  }

  isWalkable(col, row) {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return false;
    return this.grid[row * this.cols + col] === 0;
  }

  /**
   * Rebuild walkability and proximity penalty grid from walls, shelving racks, and current obstacle positions.
   */
  rebuildGrid(staticRects, obstacles, robotRadius = 0.34) {
    this.grid.fill(0);
    this.costGrid.fill(1.0);

    const wallMargin = 0.4;
    const rackInflate = robotRadius + 0.08;
    const obsInflate = robotRadius + OBSTACLE_SIZE * 0.5 + 0.14;
    const softRadius = obsInflate + 0.45;

    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const idx = row * this.cols + col;
        const { x, z } = this.gridToWorld(col, row);

        // Perimeter walls
        if (
          x < -ARENA.halfW + wallMargin ||
          x > ARENA.halfW - wallMargin ||
          z < -ARENA.halfD + wallMargin ||
          z > ARENA.halfD - wallMargin
        ) {
          this.grid[idx] = 1;
          continue;
        }

        // Static depot shelving racks
        let blocked = false;
        for (let i = 0; i < staticRects.length; i++) {
          const r = staticRects[i];
          if (
            x >= r.minX - rackInflate &&
            x <= r.maxX + rackInflate &&
            z >= r.minZ - rackInflate &&
            z <= r.maxZ + rackInflate
          ) {
            blocked = true;
            break;
          }
        }
        if (blocked) {
          this.grid[idx] = 1;
          continue;
        }

        // Dynamic obstacles + soft steering margin
        for (let i = 0; i < obstacles.length; i++) {
          const obs = obstacles[i];
          const dx = Math.abs(x - obs.x);
          const dz = Math.abs(z - obs.z);
          const cheb = Math.max(dx, dz);
          if (cheb <= obsInflate) {
            blocked = true;
            break;
          }
          if (cheb < softRadius) {
            const penalty = 1.0 + (softRadius - cheb) * 3.5;
            if (penalty > this.costGrid[idx]) this.costGrid[idx] = penalty;
          }
        }
        if (blocked) {
          this.grid[idx] = 1;
        }
      }
    }
  }

  /**
   * Snap a grid coordinate to the nearest walkable cell via BFS ring search.
   */
  findNearestWalkable(startCol, startRow, maxRadius = 12) {
    if (this.isWalkable(startCol, startRow)) return { col: startCol, row: startRow };
    for (let r = 1; r <= maxRadius; r++) {
      let best = null;
      let bestDist = Infinity;
      for (let dr = -r; dr <= r; dr++) {
        for (let dc = -r; dc <= r; dc++) {
          if (Math.abs(dr) !== r && Math.abs(dc) !== r) continue;
          const nc = startCol + dc;
          const nr = startRow + dr;
          if (this.isWalkable(nc, nr)) {
            const d2 = dc * dc + dr * dr;
            if (d2 < bestDist) {
              bestDist = d2;
              best = { col: nc, row: nr };
            }
          }
        }
      }
      if (best) return best;
    }
    return { col: startCol, row: startRow };
  }

  hasLineOfSight(colA, rowA, colB, rowB) {
    const steps = Math.max(Math.abs(colB - colA), Math.abs(rowB - rowA)) * 2;
    if (steps === 0) return true;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const c = Math.round(colA + (colB - colA) * t);
      const r = Math.round(rowA + (rowB - rowA) * t);
      if (!this.isWalkable(c, r)) return false;
      // Avoid brushing right against high-cost cells during smoothing
      if (this.costGrid[r * this.cols + c] > 2.2) return false;
    }
    return true;
  }

  /**
   * Find smooth world-space path from (startX, startZ) to (goalX, goalZ).
   */
  findPath(startX, startZ, goalX, goalZ) {
    const rawStart = this.worldToGrid(startX, startZ);
    const rawGoal = this.worldToGrid(goalX, goalZ);
    const start = this.findNearestWalkable(rawStart.col, rawStart.row);
    const goal = this.findNearestWalkable(rawGoal.col, rawGoal.row);

    const total = this.cols * this.rows;
    const startIdx = start.row * this.cols + start.col;
    const goalIdx = goal.row * this.cols + goal.col;

    if (startIdx === goalIdx) {
      return [{ x: goalX, z: goalZ }];
    }

    const gScore = new Float32Array(total);
    const fScore = new Float32Array(total);
    const cameFrom = new Int32Array(total);
    const closed = new Uint8Array(total);
    gScore.fill(Infinity);
    fScore.fill(Infinity);
    cameFrom.fill(-1);

    const open = [startIdx];
    const inOpen = new Uint8Array(total);
    inOpen[startIdx] = 1;
    gScore[startIdx] = 0;
    fScore[startIdx] = this.#heuristic(start.col, start.row, goal.col, goal.row);

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, Math.SQRT2],
      [1, -1, Math.SQRT2],
      [-1, 1, Math.SQRT2],
      [-1, -1, Math.SQRT2],
    ];

    let found = false;
    while (open.length > 0) {
      // Pop lowest fScore
      let bestPos = 0;
      let current = open[0];
      let bestF = fScore[current];
      for (let i = 1; i < open.length; i++) {
        const idx = open[i];
        if (fScore[idx] < bestF) {
          bestF = fScore[idx];
          current = idx;
          bestPos = i;
        }
      }
      open[bestPos] = open[open.length - 1];
      open.pop();
      inOpen[current] = 0;

      if (current === goalIdx) {
        found = true;
        break;
      }

      closed[current] = 1;
      const cCol = current % this.cols;
      const cRow = (current - cCol) / this.cols;

      for (let d = 0; d < dirs.length; d++) {
        const dc = dirs[d][0];
        const dr = dirs[d][1];
        const stepCost = dirs[d][2];
        const nCol = cCol + dc;
        const nRow = cRow + dr;

        if (!this.isWalkable(nCol, nRow)) continue;
        // Prevent diagonal corner cutting
        if (dc !== 0 && dr !== 0) {
          if (!this.isWalkable(cCol + dc, cRow) || !this.isWalkable(cCol, cRow + dr)) {
            continue;
          }
        }

        const nIdx = nRow * this.cols + nCol;
        if (closed[nIdx]) continue;

        const tentativeG = gScore[current] + stepCost * this.costGrid[nIdx];
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = current;
          gScore[nIdx] = tentativeG;
          fScore[nIdx] = tentativeG + this.#heuristic(nCol, nRow, goal.col, goal.row);
          if (!inOpen[nIdx]) {
            open.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    if (!found) {
      return [{ x: goalX, z: goalZ }];
    }

    // Reconstruct grid cells
    const cellPath = [];
    let cur = goalIdx;
    while (cur !== -1) {
      const col = cur % this.cols;
      const row = (cur - col) / this.cols;
      cellPath.push({ col, row });
      if (cur === startIdx) break;
      cur = cameFrom[cur];
    }
    cellPath.reverse();

    // Smooth via line-of-sight
    const smoothed = [];
    let anchor = 0;
    while (anchor < cellPath.length - 1) {
      let furthest = anchor + 1;
      for (let probe = cellPath.length - 1; probe > anchor + 1; probe--) {
        if (
          this.hasLineOfSight(
            cellPath[anchor].col,
            cellPath[anchor].row,
            cellPath[probe].col,
            cellPath[probe].row
          )
        ) {
          furthest = probe;
          break;
        }
      }
      smoothed.push(cellPath[furthest]);
      anchor = furthest;
    }

    const worldPath = smoothed.map((cell) => this.gridToWorld(cell.col, cell.row));
    // Replace final point with exact goal if goal itself wasn't blocked
    if (this.isWalkable(rawGoal.col, rawGoal.row)) {
      if (worldPath.length > 0) {
        worldPath[worldPath.length - 1] = { x: goalX, z: goalZ };
      } else {
        worldPath.push({ x: goalX, z: goalZ });
      }
    }
    return worldPath;
  }

  #heuristic(colA, rowA, colB, rowB) {
    const dx = Math.abs(colA - colB);
    const dy = Math.abs(rowA - rowB);
    const min = Math.min(dx, dy);
    const max = Math.max(dx, dy);
    return min * Math.SQRT2 + (max - min);
  }
}
