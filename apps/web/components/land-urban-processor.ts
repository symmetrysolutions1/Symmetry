import { urbanColors } from "./land-urban-colors";

// Use the same colour algorithm on older browsers, yielding before reading a
// tile. The normal path does fetch, decode and pixel processing in a worker.
async function fallback(url: string, zoom: number, signal: AbortSignal) {
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  signal.throwIfAborted();
  const response = await fetch(url, { signal, cache: "force-cache" });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  if (response.ok && response.status !== 204) {
    const image = await createImageBitmap(await response.blob());
    try {
      signal.throwIfAborted();
      ctx.drawImage(image, 0, 0, 256, 256);
    } finally {
      image.close();
    }
    const pixels = ctx.getImageData(0, 0, 256, 256).data;
    urbanColors(pixels, zoom);
    return pixels;
  }
  ctx.fillStyle = "#a8aaad";
  ctx.fillRect(0, 0, 256, 256);
  return ctx.getImageData(0, 0, 256, 256).data;
}

export function createUrbanProcessor() {
  let worker: Worker | undefined;
  let sequence = 0;
  let disposed = false;
  const pending = new Map<number, {
    resolve: (pixels: Uint8ClampedArray<ArrayBuffer>) => void;
    reject: (error: Error) => void;
    cleanup: () => void;
  }>();
  function fail(error: Error) {
    worker?.terminate();
    worker = undefined;
    for (const task of pending.values()) {
      task.cleanup();
      task.reject(error);
    }
    pending.clear();
  }
  try {
    if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined") {
      worker = new Worker(new URL("./land-urban.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<{ id: number; pixels?: ArrayBuffer; error?: string }>) => {
        const task = pending.get(data.id);
        if (!task) return;
        pending.delete(data.id);
        task.cleanup();
        if (data.pixels) task.resolve(new Uint8ClampedArray(data.pixels));
        else task.reject(new Error(data.error ?? "No se pudo procesar la imagen urbana"));
      };
      worker.onerror = event => {
        event.preventDefault();
        fail(new Error("No se pudo iniciar el procesador del mapa"));
      };
      worker.onmessageerror = () => fail(new Error("No se pudo leer la imagen procesada"));
    }
  } catch {
    worker = undefined;
  }
  return {
    async read(url: string, zoom: number, signal: AbortSignal) {
      signal.throwIfAborted();
      if (disposed) throw new DOMException("Visor cerrado", "AbortError");
      if (!worker) return fallback(url, zoom, signal);
      try {
        return await new Promise<Uint8ClampedArray<ArrayBuffer>>((resolve, reject) => {
          const id = ++sequence;
          const cancel = () => {
            pending.delete(id);
            worker?.postMessage({ cancel: id });
            reject(new DOMException("Imagen cancelada", "AbortError"));
          };
          signal.addEventListener("abort", cancel, { once: true });
          pending.set(id, { resolve, reject, cleanup: () => signal.removeEventListener("abort", cancel) });
          try {
            worker!.postMessage({ id, url, zoom });
          } catch (error) {
            pending.delete(id);
            signal.removeEventListener("abort", cancel);
            reject(error);
          }
        });
      } catch (error) {
        signal.throwIfAborted();
        if (disposed || worker) throw error;
        return fallback(url, zoom, signal);
      }
    },
    dispose() {
      disposed = true;
      fail(new DOMException("Visor cerrado", "AbortError"));
    },
  };
}
