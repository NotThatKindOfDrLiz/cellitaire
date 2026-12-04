// Module Web Worker: runs layout generation off the main thread.
// Receives { id, params } and posts { id, result }. The UI cancels by terminating the worker.
import { generateLayout } from './generate.js';

self.onmessage = ({ data: { id, params } }) => {
  postMessage({ id, result: generateLayout({ ...params, now: () => performance.now() }) });
};
