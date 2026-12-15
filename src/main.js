import './style.css';
import { SimulationEngine } from './sim/SimulationEngine.js';
import { SceneManager } from './scene/SceneManager.js';
import { UIManager } from './ui/UIManager.js';

const canvasContainer = document.getElementById('canvas-container');
const popupLayer = document.getElementById('popup-layer');

const sim = new SimulationEngine();
let ui = null;

const sceneMgr = new SceneManager(canvasContainer, popupLayer, sim, (editResult) => {
  if (!ui) return;
  if (editResult.action === 'added' && !editResult.ok) {
    ui.showToast(editResult.reason);
  }
});

ui = new UIManager(sim, sceneMgr);

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  sim.step(dt);
  sceneMgr.update(dt);
  ui.render();
}

requestAnimationFrame(animate);
