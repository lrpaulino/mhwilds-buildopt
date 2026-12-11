// Máscara da arma para o shader: a silhueta (canal alfa da imagem) borrada em três raios,
// guardada nos canais R (contorno), G (halo médio) e B (halo largo) de uma textura N×N,
// e no canal A o alcance máximo da aura (fora dele o shader não desenha nada).
// O canvas da aura é maior que a imagem (sobra `pad` de cada lado), então a arma fica no centro.
//
// O trabalho pesado roda num worker (mask.worker.ts): decodificar a imagem de 2048 px e borrar a
// silhueta levava ~40 ms na thread principal, bem no meio da animação de abertura do zoom.

export const MASK_SIZE = 256;
const N = MASK_SIZE;

/** Desfoque de caixa separável (3 passadas ≈ gaussiano), sobre um campo N×N. */
function blur(src: Float32Array, radius: number): Float32Array {
  let a = src.slice();
  let b = new Float32Array(src.length);
  const norm = 1 / (2 * radius + 1);
  const last = N - 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let dir = 0; dir < 2; dir++) {
      // horizontal: percorre a linha `line` de 1 em 1; vertical: a coluna `line` de N em N
      const step = dir === 0 ? 1 : N;
      const base0 = dir === 0 ? N : 1;
      for (let line = 0; line < N; line++) {
        const base = line * base0;
        const at = (i: number) => base + (i < 0 ? 0 : i > last ? last : i) * step;
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += a[at(i)];
        for (let i = 0; i < N; i++) {
          b[base + i * step] = sum * norm;
          sum += a[at(i + radius + 1)] - a[at(i - radius)];
        }
      }
      [a, b] = [b, a];
    }
  }
  return a;
}

/** O borrão espalha e enfraquece o halo; armas finas (arcos, lanças) ficariam quase sem halo,
 * então o ganho normaliza pelo pico para todas brilharem parecido. */
function normalize(field: Float32Array, target: number, maxGain: number) {
  let peak = 0;
  for (const v of field) peak = Math.max(peak, v);
  return { field, gain: peak > 0 ? Math.min(maxGain, Math.max(1, target / peak)) : 1 };
}

/** Monta a máscara (RGBA N×N) a partir dos pixels RGBA N×N da arma já centralizada. */
export function maskFromPixels(rgba: Uint8ClampedArray): Uint8Array {
  const alpha = new Float32Array(N * N);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3] / 255;
  const layers = [
    { field: blur(alpha, 1), gain: 1 },
    normalize(blur(alpha, 5), 1.5, 4),
    normalize(blur(alpha, 14), 1.9, 7),
  ];
  // Alcance (canal A): halo bem largo, com a cauda reforçada, que só fica zero onde nenhum efeito
  // chega; o shader pula esses pixels sem calcular nada
  const reach = blur(alpha, 22);
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    for (let c = 0; c < 3; c++) {
      const { field, gain } = layers[c];
      data[i * 4 + c] = Math.min(255, Math.round(field[i] * gain * 255));
    }
    data[i * 4 + 3] = Math.min(255, Math.round(Math.sqrt(reach[i]) * 3 * 255));
  }
  return data;
}

/** Lado da imagem dentro da máscara e o deslocamento até ela ficar centralizada. */
export function maskPlacement(pad: number) {
  const inner = Math.round(N * (1 - 2 * pad));
  return { inner, off: Math.round((N - inner) / 2) };
}

// ---------- lado da página ----------

/** Máscaras prontas por imagem: reabrir a mesma arma não refaz o trabalho (256 KB cada). */
const cache = new Map<string, Promise<Uint8Array>>();
const CACHE_MAX = 12;

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (d: Uint8Array) => void; reject: (e: unknown) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./mask.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; data?: Uint8Array; error?: string }>) => {
      const job = pending.get(e.data.id);
      pending.delete(e.data.id);
      if (e.data.data) job?.resolve(e.data.data);
      else job?.reject(new Error(e.data.error));
    };
  }
  return worker;
}

/** Máscara da imagem `src`, feita fora da thread principal e guardada em cache. */
export function loadMask(src: string, pad: number): Promise<Uint8Array> {
  const url = new URL(src, location.href).href;
  const key = `${url}|${pad}`;
  let job = cache.get(key);
  if (!job) {
    job = new Promise<Uint8Array>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      getWorker().postMessage({ id, url, pad });
    });
    job.catch(() => cache.delete(key));
    cache.set(key, job);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return job;
}
