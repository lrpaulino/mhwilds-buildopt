// Aura animada de elemento atrás da arma ampliada (WebGL).
//
// A aura é preparada quando a arma é escolhida, não quando o zoom abre: prepareAura() cria o
// canvas e o contexto WebGL, compila o shader do elemento e faz a máscara (num worker). Quando o
// zoom abre, auraSlot() só move esse canvas já pronto para dentro do modal e desenha um quadro na
// hora, então a aura já aparece na animação hero, junto com a arma.
//
// O canvas deve ser maior que a imagem: AURA_PAD de cada lado (o CSS do WeaponZoom usa o mesmo valor).
//
// Para pesar pouco:
// - o shader tem só o código do elemento da arma e compila sem bloquear a página quando o
//   navegador permite (KHR_parallel_shader_compile);
// - pixels onde o efeito não chega são pulados (canal de alcance da máscara);
// - os estouros da explosão são sorteados aqui, uma vez por ciclo, e não em cada pixel;
// - efeitos lentos (névoas) rodam a 30 quadros por segundo e em resolução menor;
// - o canvas tem resolução menor que a tela (a aura é suave, a diferença não aparece).
import type { Attachment } from 'svelte/attachments';
import type { WeaponSpecial } from '../types.ts';
import { loadMask, MASK_SIZE } from './mask.ts';
import { AURA_MODES, fragmentShader, VERTEX_SHADER } from './shader.ts';

/** Fração do lado do canvas que sobra de cada lado da imagem da arma. */
export const AURA_PAD = 0.15;
/** Maior lado do canvas em pixels reais (poupa GPU em telas grandes e no celular). */
const MAX_PX = 640;

const { fire, thunder, paralysis, blastblight } = AURA_MODES;
/** Efeitos com movimento rápido ou detalhes finos (raios, fagulhas): 60 fps e mais resolução. */
const SHARP = new Set([fire, thunder, paralysis, blastblight]);
/** Pixels do canvas por pixel CSS. */
const resScale = (modes: number[]) => (modes.some((m) => SHARP.has(m)) ? 0.75 : 0.6);
/** Intervalo mínimo entre quadros, em ms (30 fps nas névoas, que mudam devagar). */
const frameGap = (modes: number[]) => (modes.some((m) => SHARP.has(m)) ? 0 : 1000 / 30 - 4);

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
/** Roda quando a página estiver ociosa (ou em até 500 ms), para não pesar na troca de arma. */
const whenIdle = (fn: () => void) =>
  window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 500 }) : setTimeout(fn, 50);
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// ---------- estouros da explosão ----------

const BLAST_EVENTS = 4;
const BLAST_PERIOD = 2.6; // segundos entre estouros de um mesmo "canhão"

/** Sorteia, a cada ciclo, onde cada estouro acontece: logo fora da silhueta da arma. */
class BlastEvents {
  readonly uniform = new Float32Array(BLAST_EVENTS * 4);
  private cycles = new Array<number>(BLAST_EVENTS).fill(NaN);
  private offsets = Array.from({ length: BLAST_EVENTS }, (_, i) => i * 0.29 + Math.random() * 0.2);

  constructor(private mask: Uint8Array) {}

  update(t: number) {
    for (let i = 0; i < BLAST_EVENTS; i++) {
      const cyc = t / BLAST_PERIOD + this.offsets[i];
      const n = Math.floor(cyc);
      if (n !== this.cycles[i]) {
        this.cycles[i] = n;
        const [x, y] = this.pickSpot();
        this.uniform[i * 4] = x;
        this.uniform[i * 4 + 1] = y;
      }
      this.uniform[i * 4 + 2] = (cyc - n) * BLAST_PERIOD;
      this.uniform[i * 4 + 3] = n + i * 101; // semente das fagulhas e da forma da bola de fogo
    }
  }

  /** Um ponto fora da arma (contorno fino ~0) mas perto dela (halo largo forte); -10 se não achar. */
  private pickSpot(): [number, number] {
    for (let tries = 0; tries < 40; tries++) {
      const x = 0.15 + Math.random() * 0.7;
      const y = 0.15 + Math.random() * 0.7;
      const px = Math.floor(x * MASK_SIZE);
      const py = Math.floor((1 - y) * MASK_SIZE); // linha 0 da máscara é o topo
      const at = (py * MASK_SIZE + px) * 4;
      const r = this.mask[at] / 255;
      const b = this.mask[at + 2] / 255;
      if (r < 0.05 && b > 0.3 && b < 0.85) return [x, y];
    }
    return [-10, -10];
  }
}

// ---------- renderizador ----------

class AuraRenderer {
  readonly canvas = document.createElement('canvas');
  private gl: WebGLRenderingContext | null;
  private uTime: WebGLUniformLocation | null = null;
  private uBlast: WebGLUniformLocation | null = null;
  private blast: BlastEvents | null = null;
  private ready = false;
  private started = false;
  private disposed = false;
  private slot: HTMLElement | null = null;
  private frame = 0;
  private lastDraw = 0;
  private readonly t0 = performance.now();
  private readonly modes: number[];

  constructor(
    readonly src: string,
    readonly layers: AuraLayer[],
  ) {
    this.modes = layers.map((l) => l.mode);
    this.canvas.className = 'aura-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.gl = this.canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    whenIdle(() => this.setup());
  }

  /** Compila (sem bloquear, onde o navegador permite) e carrega a máscara; depois disso a aura desenha na hora. */
  private async setup() {
    const gl = this.gl;
    if (!gl || this.started || this.disposed) return;
    this.started = true;
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX_SHADER],
      [gl.FRAGMENT_SHADER, fragmentShader(this.modes)],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);

    const mask = loadMask(this.src, AURA_PAD).catch(() => null);
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    if (ext) {
      while (!this.disposed && !gl.getProgramParameter(program, ext.COMPLETION_STATUS_KHR)) {
        await new Promise(requestAnimationFrame);
      }
    }
    const data = await mask;
    if (this.disposed || !data) return;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const logs = (gl.getAttachedShaders(program) ?? []).map((s) => gl.getShaderInfoLog(s)).filter(Boolean);
      console.warn('Shader da aura:', gl.getProgramInfoLog(program), ...logs);
      return;
    }

    gl.useProgram(program);
    // Um triângulo que cobre a tela toda
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(program, name);
    this.uTime = u('uTime');
    gl.uniform1i(u('uMask'), 0);
    gl.uniform1f(u('uK'), this.layers[0].intensity);
    gl.uniform1f(u('uK2'), this.layers[1]?.intensity ?? 0);
    if (this.modes.includes(AURA_MODES.blastblight)) {
      this.blast = new BlastEvents(data);
      this.uBlast = u('uBlast[0]');
    }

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

    this.ready = true;
    // Se o zoom abriu antes de a aura ficar pronta, ela entra com um fade
    if (this.slot) {
      this.canvas.classList.add('aura-fade-in');
      this.start();
    }
  }

  private resize() {
    const css = this.slot?.clientWidth ?? 0;
    const side = Math.max(1, Math.min(MAX_PX, Math.round(css * resScale(this.modes))));
    if (this.canvas.width !== side) {
      this.canvas.width = this.canvas.height = side;
      this.gl?.viewport(0, 0, side, side);
    }
  }

  private draw(seconds: number) {
    const gl = this.gl;
    if (!gl || !this.ready) return;
    if (this.blast && this.uBlast) {
      this.blast.update(seconds);
      gl.uniform4fv(this.uBlast, this.blast.uniform);
    }
    gl.uniform1f(this.uTime, seconds);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private start() {
    if (!this.ready || !this.slot) return;
    this.resize();
    if (reducedMotion()) {
      this.draw(2);
      return;
    }
    // Primeiro quadro já, dentro do mesmo quadro em que o zoom abre: entra na foto da animação hero
    const now = performance.now();
    this.draw((now - this.t0) / 1000);
    this.lastDraw = now;
    const gap = frameGap(this.modes);
    const loop = (t: number) => {
      if (t - this.lastDraw >= gap) {
        this.draw((t - this.t0) / 1000);
        this.lastDraw = t;
      }
      this.frame = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(loop);
  }

  /** Põe o canvas no slot do zoom e anima; devolve a função que tira de lá (o renderizador continua pronto). */
  mount(slot: HTMLElement): () => void {
    this.slot = slot;
    void this.setup(); // se o zoom abriu antes de a página ficar ociosa
    slot.append(this.canvas);
    const observer = new ResizeObserver(() => {
      this.resize();
      if (reducedMotion()) this.draw(2);
    });
    observer.observe(slot);
    this.start();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(this.frame);
      this.canvas.classList.remove('aura-fade-in');
      this.canvas.remove();
      this.slot = null;
    };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.canvas.remove();
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
  }
}

// ---------- uso nos componentes ----------

/** Só um renderizador vivo por vez: o da arma escolhida (cada contexto WebGL custa memória de GPU). */
let current: { key: string; renderer: AuraRenderer } | null = null;

/**
 * Prepara a aura da arma escolhida (compila e faz a máscara), para o zoom abrir com ela pronta.
 * Chamar de novo com a mesma arma devolve o mesmo renderizador; com outra, descarta o anterior.
 */
export function prepareAura(src: string, layers: AuraLayer[]): AuraRenderer | null {
  if (layers.length === 0 || !supportsWebGL()) return null;
  const key = `${src}|${layers.map((l) => `${l.mode}:${l.intensity}`).join(',')}`;
  if (current?.key !== key) {
    current?.renderer.dispose();
    current = { key, renderer: new AuraRenderer(src, layers) };
  }
  return current.renderer;
}

/** Attachment do slot da aura no zoom: <div {@attach auraSlot(src, layers)}></div> */
export function auraSlot(src: string, layers: AuraLayer[]): Attachment<HTMLElement> {
  return (slot) => prepareAura(src, layers)?.mount(slot);
}
