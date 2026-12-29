import { urbanColors } from "./land-urban-colors";

type Job = { id: number; url: string; zoom: number };
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Job | { cancel: number }>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};
const cache = new Map<string, Uint8ClampedArray<ArrayBuffer>>();
const jobs: Job[] = [];
const active = new Map<number, AbortController>();
const side = 256;

function drain() {
  // Overlap network waits, with one worker doing CPU work and at most three
  // outstanding tiles. This bounds memory without serialising all downloads.
  while (active.size < 3 && jobs.length) void process(jobs.shift()!);
}

async function process(job: Job) {
  const abort = new AbortController();
  active.set(job.id, abort);
  const key = job.zoom + ":" + job.url;
  try {
    let data = cache.get(key);
    if (data) {
      cache.delete(key);
      cache.set(key, data);
    } else {
      const response = await fetch(job.url, { signal: abort.signal, cache: "force-cache" });
      const canvas = new OffscreenCanvas(side, side);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("No hay contexto para procesar el mapa");
      if (response.ok && response.status !== 204) {
        const image = await createImageBitmap(await response.blob());
        try {
          abort.signal.throwIfAborted();
          ctx.drawImage(image, 0, 0, side, side);
        } finally {
          image.close();
        }
        data = ctx.getImageData(0, 0, side, side).data;
        urbanColors(data, job.zoom);
        // 32 RGBA tiles take at most 8 MiB. Keep pixels in the worker and
        // transfer a copy so revisiting a sector does not repeat classification.
        if (cache.size >= 32) cache.delete(cache.keys().next().value!);
        cache.set(key, data);
      } else {
        ctx.fillStyle = "#a8aaad";
        ctx.fillRect(0, 0, side, side);
        data = ctx.getImageData(0, 0, side, side).data;
      }
    }
    if (!abort.signal.aborted) {
      const copy = data.slice();
      scope.postMessage({ id: job.id, pixels: copy.buffer }, [copy.buffer]);
    }
  } catch (error) {
    if (!abort.signal.aborted) scope.postMessage({ id: job.id, error: String(error) });
  } finally {
    active.delete(job.id);
    drain();
  }
}

scope.onmessage = ({ data }) => {
  if ("cancel" in data) {
    const index = jobs.findIndex(job => job.id === data.cancel);
    if (index >= 0) jobs.splice(index, 1);
    active.get(data.cancel)?.abort();
    return;
  }
  jobs.push(data);
  drain();
};
