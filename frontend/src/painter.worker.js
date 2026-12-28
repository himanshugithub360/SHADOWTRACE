import { hurry, rest, startPainter } from './painter.js';

let painter = null;
let size = null; // a new size that arrives while loading
onmessage = async ({ data }) => {
  if (data.canvas) {
    try {
      painter = await startPainter(data.canvas, {
        ...data.options,
        onStarted: () => postMessage({ started: true }),
        onReady: (info) => postMessage({ ready: info }),
        onPaint: () => postMessage({ painted: true }),
      });
      if (size) painter.resize(size);
    } catch (error) {
      postMessage({ error: String(error) });
    }
  } else if (data.size) {
    size = data.size;
    painter?.resize(size);
  } else if (data.rest) rest();
  else if (data.hurry) hurry();
  else if (data.moment) painter?.draw(...data.moment);
};
