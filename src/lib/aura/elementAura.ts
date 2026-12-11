// Aura animada de elemento atrás da arma ampliada (WebGL). Usada como attachment num <canvas>:
//   <canvas {@attach elementAura({ src, layers })}></canvas>
// O canvas deve ser maior que a imagem: AURA_PAD de cada lado (o CSS do WeaponZoom usa o mesmo valor).
//
// Para não travar a abertura do zoom:
// - a máscara é feita num worker (mask.ts) e fica em cache;
// - o shader tem só o código do elemento da arma e é compilado depois da animação hero,
//   sem bloquear a página quando o navegador permite (KHR_parallel_shader_compile);
// - prewarmAura() compila o mesmo shader num momento ocioso, antes do clique: o navegador
//   guarda o programa compilado e a compilação no zoom vem do cache;
// - o efeito é desenhado em resolução menor que a tela (é suave, a diferença não aparece).
import type { Attachment } from 'svelte/attachments';
import type { WeaponSpecial } from '../types.ts';
import { viewTransitionDone } from '../viewTransition.ts';
import { loadMask, MASK_SIZE } from './mask.ts';
import { AURA_MODES, fragmentShader, VERTEX_SHADER } from './shader.ts';

/** Fração do lado do canvas que sobra de cada lado da imagem da arma. */
export const AURA_PAD = 0.15;
/** Pixels do canvas por pixel CSS: a aura é suave e não precisa da resolução da tela. */
const RES_SCALE = 0.75;
/** Maior lado do canvas em pixels reais (poupa GPU em telas grandes e no celular). */
const MAX_PX = 640;

export interface AuraLayer {
  mode: number;
  /** ~0.45 (elemento oculto) a ~1.3 (elemento muito alto). */
  intensity: number;
}

/** Até dois elementos/status da arma, com intensidade pelo valor; oculto fica mais fraco. */
export function auraLayers(specials: WeaponSpecial[]): AuraLayer[] {
  return specials
    .filter((s) => s.type in AURA_MODES)
    .slice(0, 2)
    .map((s) => ({
      mode: AURA_MODES[s.type],
      intensity: s.hidden ? 0.45 : Math.min(1.3, Math.max(0.7, 0.55 + s.value / 900)),
    }));
}

const supportsWebGL = () => typeof WebGLRenderingContext !== 'undefined';

/** Cria o programa; com KHR_parallel_shader_compile o driver compila sem bloquear até ser consultado. */
function startProgram(gl: WebGLRenderingContext, modes: number[]): WebGLProgram {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, fragmentShader(modes)],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}

/** Espera o programa ficar pronto sem travar a página (consulta a cada quadro) e confere erros. */
async function programReady(gl: WebGLRenderingContext, program: WebGLProgram, alive: () => boolean) {
  const ext = gl.getExtension('KHR_parallel_shader_compile');
  if (ext) {
    while (alive() && !gl.getProgramParameter(program, ext.COMPLETION_STATUS_KHR)) {
      await new Promise(requestAnimationFrame);
    }
  }
  if (!alive()) return false;
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const shaders = gl.getAttachedShaders(program) ?? [];
    const logs = shaders.map((s) => gl.getShaderInfoLog(s)).filter(Boolean);
    console.warn('Shader da aura:', gl.getProgramInfoLog(program), ...logs);
    return false;
  }
  return true;
}

// ---------- aquecimento ----------

let warmGl: WebGLRenderingContext | null | undefined;
const warmed = new Set<string>();

/**
 * Prepara a aura de uma arma antes de o zoom abrir, num momento ocioso: faz a máscara (worker)
 * e compila o shader do elemento num contexto escondido, para o navegador guardar o programa.
 */
export function prewarmAura(src: string, layers: AuraLayer[]): void {
  if (layers.length === 0 || !supportsWebGL()) return;
  const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200));
  idle(() => {
    loadMask(src, AURA_PAD).catch(() => {});
    const modes = layers.map((l) => l.mode);
    const key = modes.join(',');
    if (warmed.has(key)) return;
    warmed.add(key);
    warmGl ??= document.createElement('canvas').getContext('webgl', { alpha: true, antialias: false });
    const gl = warmGl;
    if (!gl) return;
    const program = startProgram(gl, modes);
    // Só para o driver terminar a compilação (e o cache guardar o resultado); depois descarta
    void programReady(gl, program, () => true).then(() => gl.deleteProgram(program));
  });
}

// ---------- aura no zoom ----------

export function elementAura({ src, layers }: { src: string; layers: AuraLayer[] }): Attachment<HTMLCanvasElement> {
  return (canvas) => {
    if (layers.length === 0 || !supportsWebGL()) return;
    let disposed = false;
    let frame = 0;
    let gl: WebGLRenderingContext | null = null;
    let observer: ResizeObserver | null = null;
    const alive = () => !disposed;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    // A máscara começa já (é no worker); o resto, só depois da animação hero
    const mask = loadMask(src, AURA_PAD);

    void (async () => {
      await viewTransitionDone();
      if (disposed) return;
      gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
      if (!gl) return; // sem WebGL: fica só o brilho da raridade
      const program = startProgram(
        gl,
        layers.map((l) => l.mode),
      );
      const [ok, data] = await Promise.all([programReady(gl, program, alive), mask.catch(() => null)]);
      if (!ok || !data || disposed) return;
      start(gl, program, data);
    })();

    function start(gl: WebGLRenderingContext, program: WebGLProgram, data: Uint8Array) {
      gl.useProgram(program);

      // Um triângulo que cobre a tela toda
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(program, 'aPos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      const u = (name: string) => gl.getUniformLocation(program, name);
      const uTime = u('uTime');
      gl.uniform1i(u('uMask'), 0);
      gl.uniform1f(u('uK'), layers[0].intensity);
      gl.uniform1f(u('uK2'), layers[1]?.intensity ?? 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const [k, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ]) {
        gl.texParameteri(gl.TEXTURE_2D, k, v);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MASK_SIZE, MASK_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);

      const draw = (seconds: number) => {
        gl.uniform1f(uTime, seconds);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      const resize = () => {
        const side = Math.min(MAX_PX, Math.round(canvas.clientWidth * RES_SCALE));
        canvas.width = canvas.height = Math.max(1, side);
        gl.viewport(0, 0, canvas.width, canvas.height);
      };
      observer = new ResizeObserver(() => {
        resize();
        if (still) draw(2);
      });
      observer.observe(canvas);
      resize();

      if (still) {
        draw(2);
      } else {
        const t0 = performance.now();
        const loop = (now: number) => {
          draw((now - t0) / 1000);
          frame = requestAnimationFrame(loop);
        };
        frame = requestAnimationFrame(loop);
      }
      canvas.dataset.ready = '';
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    };
  };
}
