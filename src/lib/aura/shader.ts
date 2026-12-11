// Shaders das auras de elemento (WebGL 1 / GLSL ES 1.0).
//
// A textura uMask é a silhueta da arma, já borrada em três raios (ver mask.ts):
//   r = contorno fino, g = halo médio, b = halo largo.
// Cada elemento distorce a amostragem dessa máscara com ruído animado (a chama sobe, a névoa
// desce, a água ondula...) e pinta com a sua paleta, somando partículas, raios ou estouros.
// A saída é em alfa pré-multiplicado e a aura fica atrás da imagem da arma.

/** Índice de cada elemento/status no shader (ver fragmentShader). */
export const AURA_MODES: Record<string, number> = {
  fire: 0,
  water: 1,
  thunder: 2,
  ice: 3,
  dragon: 4,
  poison: 5,
  paralysis: 6,
  sleep: 7,
  blastblight: 8,
};

export const VERTEX_SHADER = /* glsl */ `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Corpo do shader de fragmento. Cada elemento fica num #ifdef: fragmentShader() liga só o(s)
// da arma, então o driver compila um shader pequeno em vez de todos os efeitos juntos.
const FRAGMENT_BODY = /* glsl */ `
precision highp float;

varying vec2 vUv;
uniform sampler2D uMask;
uniform float uTime;
uniform float uK;        // intensidade do 1º elemento
uniform float uK2;       // intensidade do 2º elemento

// ---------- ruído ----------
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  // 4 camadas: a 5ª (1/32 da amplitude) não aparecia e custava 20% do ruído
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}

// Crista estreita do ruído: linhas finas e tortas, como raios
float ridge(vec2 p, float sharp) {
  return pow(1.0 - abs(fbm(p) * 2.0 - 1.0), sharp);
}

// Máscara da arma; uv com y para cima
vec3 mask(vec2 uv) {
  return texture2D(uMask, vec2(uv.x, 1.0 - uv.y)).rgb;
}

// Alcance da aura (canal alfa da máscara): zero onde nenhum efeito chega, para pular o pixel
float reach(vec2 uv) {
  return texture2D(uMask, vec2(uv.x, 1.0 - uv.y)).a;
}

// Partículas: numa grade que se move com vel, ~density% das células têm um ponto que pisca
float particles(vec2 uv, vec2 vel, float grid, float size, float density, float t, float seed) {
  vec2 p = uv * grid - vel * t;
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float h = hash(cell + seed);
  if (h > density) return 0.0;
  vec2 c = vec2(hash(cell + seed + 1.7), hash(cell + seed + 3.1)) * 0.6 + 0.2;
  float d = length(f - c);
  float life = sin(fract(h * 7.3 + t * 0.6) * 3.1416);
  return smoothstep(size, 0.0, d) * life;
}

// Cada função devolve vec4(cor pré-multiplicada, alfa)

#ifdef USE_FIRE
vec4 fire(vec2 uv, float t, float k) {
  float n = fbm(vec2(uv.x * 5.0, uv.y * 3.5 - t * 1.6));
  // línguas de fogo: ruído esticado na vertical, subindo rápido
  float tongues = fbm(vec2(uv.x * 11.0 + 3.0, uv.y * 4.5 - t * 2.8));
  // amostra a máscara abaixo do ponto: a chama "sobe" a partir da arma
  vec3 m = mask(uv + vec2((n - 0.5) * 0.08, -(0.02 + 0.12 * tongues)));
  float f = (m.b * 0.95 + m.g * 0.4) * (0.15 + 1.35 * tongues * tongues * 1.6) * k;
  float a = smoothstep(0.18, 0.75, f);
  vec3 col = mix(vec3(0.55, 0.05, 0.0), vec3(1.0, 0.36, 0.04), smoothstep(0.2, 0.65, f));
  col = mix(col, vec3(1.0, 0.78, 0.35), smoothstep(0.9, 1.4, f));
  float e = particles(uv, vec2(0.15, 1.4), 26.0, 0.1, 0.2, t, 1.0)
          * smoothstep(0.02, 0.25, mask(uv - vec2(0.0, 0.1)).b) * k;
  return vec4(col * a * 0.9 + vec3(1.0, 0.6, 0.2) * e * 1.4, max(a * 0.9, e));
}
#endif

#ifdef USE_WATER
vec4 water(vec2 uv, float t, float k) {
  vec2 d = vec2(sin(uv.y * 16.0 + t * 1.8), cos(uv.x * 14.0 - t * 1.5)) * 0.012
         + (vec2(fbm(uv * 4.0 + t * 0.2), fbm(uv * 4.0 - t * 0.2)) - 0.5) * 0.05;
  vec3 m = mask(uv + d);
  float f = (m.b * 1.15 + m.g * 0.4) * k;
  float a = smoothstep(0.12, 0.9, f);
  float caus = pow(1.0 - abs(fbm(uv * 7.0 + vec2(t * 0.25, -t * 0.2)) * 2.0 - 1.0), 8.0);
  vec3 col = mix(vec3(0.02, 0.16, 0.48), vec3(0.1, 0.58, 0.98), smoothstep(0.2, 0.8, f));
  col += vec3(0.6, 0.9, 1.0) * caus * 1.3;
  float b = particles(uv, vec2(0.0, 0.5), 22.0, 0.12, 0.15, t, 5.0) * smoothstep(0.03, 0.3, m.b) * k;
  return vec4(col * a + vec3(0.7, 0.95, 1.0) * b, max(a, b));
}
#endif

#ifdef USE_ELECTRIC
// Raio e paralisia: brilho que treme + arcos que mudam várias vezes por segundo
vec4 electric(vec2 uv, float t, float k, vec3 glowCol, vec3 boltCol, float rate, float boltAmt) {
  float tq = floor(t * rate) / rate;
  vec3 m = mask(uv);
  float f = (m.b * 1.1 + m.g * 0.6) * k;
  float flicker = 0.75 + 0.25 * hash(vec2(tq, 9.0));
  float glow = smoothstep(0.12, 0.9, f) * flicker * 0.8;
  vec2 p = uv * 7.0 + vec2(hash(vec2(tq, 1.0)), hash(vec2(tq, 2.0))) * 10.0;
  float bolt = ridge(p, 30.0) * smoothstep(0.05, 0.4, m.b) * step(0.3, hash(vec2(tq, 3.0)));
  bolt += ridge(p * 1.7 + 5.0, 36.0) * smoothstep(0.1, 0.5, m.g) * 0.8;
  bolt = min(bolt * boltAmt * k, 1.0);
  float s = particles(uv, vec2(hash(vec2(tq, 4.0)) - 0.5, 0.6) * 2.0, 34.0, 0.07, 0.12, t * 2.0, 8.0)
          * smoothstep(0.05, 0.3, m.b) * k;
  return vec4(glowCol * glow + boltCol * (bolt + s), max(glow, max(bolt, s)));
}
#endif

#ifdef USE_ICE
vec4 ice(vec2 uv, float t, float k) {
  // amostra acima: a névoa fria escorre para baixo
  vec3 m = mask(uv + vec2(0.0, 0.02 + 0.05 * fbm(uv * 5.0 + vec2(0.0, t * 0.25))));
  float mist = fbm(uv * vec2(5.0, 4.0) + vec2(t * 0.05, t * 0.3));
  float f = (m.b * 1.15 + m.g * 0.5) * (0.55 + 0.75 * mist) * k;
  float a = smoothstep(0.12, 0.9, f) * 0.9;
  vec3 col = mix(vec3(0.2, 0.5, 0.85), vec3(0.8, 0.95, 1.0), smoothstep(0.4, 1.0, f));
  vec2 g = uv * 40.0;
  float h = hash(floor(g));
  float tw = step(0.9, h) * pow(0.5 + 0.5 * sin(t * 3.0 + h * 40.0), 14.0)
           * smoothstep(0.35, 0.0, length(fract(g) - 0.5)) * smoothstep(0.1, 0.5, m.g);
  float fl = particles(uv, vec2(0.06, -0.35), 20.0, 0.08, 0.12, t, 3.0) * smoothstep(0.03, 0.3, m.b) * k;
  float s = min(tw * 1.5 + fl, 1.0);
  return vec4(col * a + vec3(0.9, 0.98, 1.0) * s, max(a, s));
}
#endif

#ifdef USE_DRAGON
vec4 dragon(vec2 uv, float t, float k) {
  vec2 c = uv - 0.5;
  float ang = atan(c.y, c.x);
  float rad = length(c);
  vec2 w = uv + (vec2(fbm(uv * 3.0 + vec2(t * 0.3, 0.0)), fbm(uv * 3.0 + vec2(0.0, -t * 0.3))) - 0.5) * 0.08;
  float swirl = fbm(vec2(ang * 2.0 + t * 0.4 + rad * 6.0, rad * 5.0 - t * 0.6));
  vec3 m = mask(w);
  float f = (m.b * 1.25 + m.g * 0.4) * (0.45 + 0.95 * swirl) * k;
  float a = smoothstep(0.12, 0.9, f);
  vec3 col = mix(vec3(0.16, 0.0, 0.05), vec3(0.78, 0.04, 0.12), smoothstep(0.25, 0.8, f));
  col = mix(col, vec3(1.0, 0.4, 0.4), smoothstep(0.9, 1.25, f));
  float s = particles(uv, vec2(0.0, 0.6), 24.0, 0.08, 0.14, t, 11.0) * smoothstep(0.03, 0.3, m.b) * k;
  return vec4(col * a + vec3(1.0, 0.2, 0.25) * s, max(a, s));
}
#endif

#ifdef USE_POISON
vec4 poison(vec2 uv, float t, float k) {
  vec2 d = (vec2(fbm(uv * 4.0 + t * 0.3), fbm(uv * 4.0 + 5.0 - t * 0.3)) - 0.5) * 0.06 - vec2(0.0, 0.02);
  vec3 m = mask(uv + d);
  float f = (m.b * 1.15 + m.g * 0.4) * (0.55 + 0.65 * fbm(uv * 6.0 + vec2(0.0, -t * 0.5))) * k;
  float a = smoothstep(0.12, 0.9, f);
  vec3 col = mix(vec3(0.28, 0.02, 0.38), vec3(0.72, 0.22, 0.92), smoothstep(0.3, 0.9, f));
  // bolhas: anel em vez de ponto
  vec2 p = uv * 18.0 - vec2(0.0, t * 1.35);
  vec2 cell = floor(p);
  float h = hash(cell + 13.0);
  vec2 cc = vec2(hash(cell + 2.3), hash(cell + 4.1)) * 0.5 + 0.25;
  float r = length(fract(p) - cc);
  float ring = step(h, 0.16) * smoothstep(0.05, 0.0, abs(r - 0.18)) * smoothstep(0.03, 0.3, m.b) * k;
  return vec4(col * a + vec3(0.9, 0.6, 1.0) * ring, max(a, ring));
}
#endif

#ifdef USE_SLEEP
// Sono: névoa azul suave que "respira" e partículas pequenas subindo devagar
vec4 sleep(vec2 uv, float t, float k) {
  float breath = 0.75 + 0.25 * sin(t * 1.3);
  vec2 d = vec2(0.0, -0.02) + (vec2(fbm(uv * 3.0 + t * 0.1), fbm(uv * 3.0 - t * 0.1)) - 0.5) * 0.06;
  vec3 m = mask(uv + d);
  float f = (m.b * 1.15 + m.g * 0.3) * breath * (0.6 + 0.6 * fbm(uv * 3.0 + vec2(t * 0.08, t * 0.12))) * k;
  float a = smoothstep(0.12, 0.95, f) * 0.85;
  vec3 col = mix(vec3(0.16, 0.2, 0.52), vec3(0.62, 0.66, 1.0), smoothstep(0.3, 0.9, f));
  float s = particles(uv, vec2(0.05, 0.12), 14.0, 0.18, 0.12, t, 17.0) * smoothstep(0.03, 0.3, m.b) * 0.6 * k;
  return vec4(col * a + vec3(0.75, 0.78, 1.0) * s, max(a, s));
}
#endif

#ifdef USE_BLAST
// Explosão: pó volátil grudado na arma que se carrega e detona em pontos dela.
const float BLAST_CHARGE = 0.85; // segundos de carga antes de estourar
const float BLAST_LIFE = 1.15;   // segundos do estouro
// Estouros sorteados no JS a cada ciclo (elementAura.ts): x, y, segundos desde o início do ciclo, nº do ciclo.
// Sortear aqui custaria 48 leituras da máscara por pixel, todas com o mesmo resultado.
uniform vec4 uBlast[4];

// Alcance dos estouros: as fagulhas voam para longe da arma, além do alcance da máscara
float blastReach(vec2 uv) {
  float near = 0.0;
  for (int i = 0; i < 4; i++) near = max(near, step(length(uv - uBlast[i].xy), 0.36));
  return max(reach(uv), near);
}

// Um estouro: carga (ponto pulsando cada vez mais rápido), clarão, bola de fogo irregular que
// esfria do branco ao vermelho, onda de choque, fagulhas que caem e fumaça subindo.
// light = quanto o estouro ilumina o halo da arma.
vec4 blastEvent(vec2 uv, float t, float i, vec4 ev, out float light) {
  light = 0.0;
  vec2 c = ev.xy;
  float ph = ev.z;
  float n = ev.w;
  vec2 d = uv - c;
  float r = length(d);
  if (c.x < -1.0 || r > 0.32) return vec4(0.0);

  if (ph < BLAST_CHARGE) {
    float q = ph / BLAST_CHARGE;
    float pulse = 0.55 + 0.45 * sin(ph * (8.0 + 40.0 * q));
    float g = smoothstep(0.012 + 0.03 * q, 0.0, r) * q * q * pulse;
    light = g * 0.3;
    return vec4(vec3(1.0, 0.78, 0.32) * g, g);
  }
  float p = (ph - BLAST_CHARGE) / BLAST_LIFE;
  if (p > 1.0) return vec4(0.0);
  float ang = atan(d.y, d.x);

  // bola de fogo: cresce rápido, turbulenta por dentro, núcleo quente e borda esfarrapada que esfria
  float grow = 1.0 - pow(1.0 - min(p * 2.4, 1.0), 3.0);
  float rr = 0.13 * grow * (0.75 + 0.5 * fbm(vec2(ang * 1.6 + i * 3.0, p * 2.5 + n))) + 1e-3;
  float turb = fbm(d * 26.0 + vec2(n * 7.1 + i, -p * 3.0));
  float body = (1.0 - r / rr) + (turb - 0.5) * 0.9;
  float fade = 1.0 - smoothstep(0.35, 0.9, p);
  float ball = smoothstep(0.0, 0.3, body) * fade;
  float temp = clamp(body * 1.3, 0.0, 1.0) * (1.0 - p * 0.85);
  vec3 ballCol = mix(vec3(0.45, 0.05, 0.02), vec3(1.0, 0.45, 0.06), smoothstep(0.1, 0.45, temp));
  ballCol = mix(ballCol, vec3(1.0, 0.85, 0.4), smoothstep(0.45, 0.75, temp));
  ballCol = mix(ballCol, vec3(1.0, 0.98, 0.88), smoothstep(0.8, 1.0, temp));
  float heat = temp;

  // clarão branco curto
  float flash = smoothstep(0.16, 0.0, r) * (1.0 - smoothstep(0.0, 0.12, p));

  // onda de choque fina, mais rápida que a bola
  float wp = min(p * 1.8, 1.0);
  float wave = smoothstep(0.016, 0.0, abs(r - wp * 0.19)) * (1.0 - wp) * (1.0 - wp) * smoothstep(0.0, 0.05, p);

  // fagulhas: traços finos voando para fora e caindo
  float sparks = 0.0;
  for (int s = 0; s < 9; s++) {
    float fs = float(s);
    float a = hash(vec2(n * 3.0 + fs, i + 0.5)) * 6.2832;
    float sp = 0.12 + 0.16 * hash(vec2(fs + 0.7, n + i));
    vec2 dir = vec2(cos(a), sin(a));
    float dist = sp * (1.0 - (1.0 - p) * (1.0 - p));
    vec2 head = dir * dist - vec2(0.0, 0.06 * p * p);
    vec2 tail = head - dir * 0.03 * (1.0 - p);
    vec2 pa = d - tail;
    vec2 ba = head - tail;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    sparks += smoothstep(0.004, 0.0, length(pa - ba * h)) * (1.0 - p) * h;
  }
  sparks = min(sparks, 1.0);

  // fumaça: nuvem que sobe depois do estouro
  vec2 sd = d - vec2(0.0, 0.07 * p);
  float sr = 0.11 * grow * (0.7 + 0.6 * fbm(sd * 18.0 + vec2(0.0, -t)));
  float smoke = smoothstep(sr, sr * 0.3, length(sd)) * smoothstep(0.2, 0.5, p) * (1.0 - p) * 0.45;

  light = flash + ball * heat * 0.6;
  vec3 col = ballCol * ball + vec3(1.0, 0.97, 0.85) * flash + vec3(1.0, 0.72, 0.35) * wave
           + vec3(1.0, 0.82, 0.4) * sparks + vec3(0.32, 0.26, 0.22) * smoke;
  return vec4(col, max(max(ball, flash), max(max(wave, sparks), smoke)));
}

vec4 blast(vec2 uv, float t, float k) {
  vec4 pops = vec4(0.0);
  float light = 0.0;
  for (int i = 0; i < 4; i++) {
    float l;
    vec4 e = blastEvent(uv, t, float(i), uBlast[i], l);
    pops = pops + e * (1.0 - pops.a); // "por cima" em alfa pré-multiplicado
    light += l;
  }
  // halo da arma: brasa baixa que tremula e acende com os estouros
  vec3 m = mask(uv);
  float f = (m.b * 1.05 + m.g * 0.4) * (0.5 + 0.45 * fbm(uv * 6.0 + vec2(0.0, -t * 0.45)) + light * 0.9) * k;
  float a = smoothstep(0.15, 0.9, f) * 0.85;
  vec3 col = mix(vec3(0.42, 0.07, 0.0), vec3(0.95, 0.42, 0.08), smoothstep(0.35, 1.0, f));
  // pó dourado cintilando junto da arma
  float dust = particles(uv, vec2(0.01, 0.05), 48.0, 0.07, 0.28, t * 1.8, 21.0) * smoothstep(0.15, 0.6, m.g) * k;
  vec4 base = vec4(col * a + vec3(1.0, 0.86, 0.45) * dust, max(a, dust));
  pops *= clamp(k + 0.15, 0.0, 1.0);
  return pops + base * (1.0 - pops.a);
}
#endif

void main() {
  vec2 uv = vUv;
#ifdef CULL
  if (CULL(uv) < 0.004) {
    gl_FragColor = vec4(0.0);
    return;
  }
#endif
  vec4 c = AURA_A(uv, uTime, uK);
#ifdef AURA_B
  // dois elementos: cada um de um lado, com a divisa ondulando
  float w = smoothstep(0.38, 0.62, uv.x + 0.06 * sin(uv.y * 6.0 + uTime * 0.8));
  c = mix(c, AURA_B(uv, uTime + 7.0, uK2), w);
#endif
  // some perto das bordas do canvas, sem corte seco
  float edge = smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  gl_FragColor = c * edge;
}
`;

/** Função GLSL que desenha cada elemento, o #define que a liga e onde o efeito pode chegar. */
const ELEMENT_CALLS: Record<number, { flag: string; call: string; cull?: string }> = {
  // as chamas sobem: o pixel também acende se houver arma logo abaixo dele
  0: { flag: 'USE_FIRE', call: 'fire(uv, t, k)', cull: 'max(reach(uv), reach(uv - vec2(0.0, 0.12)))' },
  1: { flag: 'USE_WATER', call: 'water(uv, t, k)' },
  2: { flag: 'USE_ELECTRIC', call: 'electric(uv, t, k, vec3(1.0, 0.82, 0.2), vec3(0.95, 0.97, 1.0), 14.0, 2.2)' },
  3: { flag: 'USE_ICE', call: 'ice(uv, t, k)' },
  4: { flag: 'USE_DRAGON', call: 'dragon(uv, t, k)' },
  5: { flag: 'USE_POISON', call: 'poison(uv, t, k)' },
  6: { flag: 'USE_ELECTRIC', call: 'electric(uv, t, k, vec3(0.95, 0.75, 0.1), vec3(1.0, 0.92, 0.5), 20.0, 1.1)' },
  7: { flag: 'USE_SLEEP', call: 'sleep(uv, t, k)' },
  8: { flag: 'USE_BLAST', call: 'blast(uv, t, k)', cull: 'blastReach(uv)' },
};

/** Shader de fragmento só com o(s) elemento(s) pedido(s) (um ou dois índices de AURA_MODES). */
export function fragmentShader(modes: number[]): string {
  const [a, b] = modes.map((m) => ELEMENT_CALLS[m]);
  const defines = [...new Set([a, b].filter(Boolean).map((e) => `#define ${e!.flag}`))];
  defines.push(`#define AURA_A(uv, t, k) ${a.call}`);
  if (b) defines.push(`#define AURA_B(uv, t, k) ${b.call}`);
  // Com um elemento só, pula os pixels onde ele não chega (com dois, a divisa complica: desenha tudo)
  else defines.push(`#define CULL(uv) ${a.cull ?? 'reach(uv)'}`);
  return defines.join('\n') + '\n' + FRAGMENT_BODY;
}
