// Runs the prediction off the main thread (it replays the game's start-up and map code).
import { predict } from '../src/predict.js';

self.onmessage = (e) => {
  const { id, seed, settings } = e.data;
  try {
    self.postMessage({ id, ok: true, result: predict(seed, settings) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.stack) || err) });
  }
};
