import { GameController } from './engine/gameController.js';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (canvas) {
  const controller = new GameController(canvas);
  controller.init();
}
