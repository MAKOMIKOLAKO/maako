// Lightweight, zero-dependency prefetcher for the SO-101 binary model so the
// download overlaps with the dynamic import of three.js and ArmScene.

export const MODEL_URL = "/models/so101";

let inflight: Promise<ArrayBuffer> | null = null;

async function fetchModelBinary(): Promise<ArrayBuffer> {
  if (typeof DecompressionStream === "function") {
    const res = await fetch(`${MODEL_URL}/so101.bin.gz`);
    if (res.ok && res.body) {
      const ds = new DecompressionStream("gzip");
      return new Response(res.body.pipeThrough(ds)).arrayBuffer();
    }
  }
  const res = await fetch(`${MODEL_URL}/so101.bin`);
  if (!res.ok) throw new Error(`so101.bin: ${res.status}`);
  return res.arrayBuffer();
}

export function prefetchArmBinary(): Promise<ArrayBuffer> {
  if (!inflight) {
    inflight = fetchModelBinary().catch((err) => {
      inflight = null;
      throw err;
    });
  }
  return inflight;
}
