// Motor de dano esperado de uma build contra as partes de um monstro (armas corpo a corpo).
//
// Por golpe, em cada parte p (média ponderada pelos pesos das partes):
//   físico_p    = bruto × MV/100 × hitzone_p × fio_bruto × crítico
//   elemental_p = elemento × hitzone_elemental_p × fio_elemental × crítico_elemental
// Bruto e elemento verdadeiros vêm do valor exibido (bruto ÷ multiplicador da arma, elemento ÷ 10).
// Skills condicionais entram pela média: bônus × % de tempo ativo.
//
// Valores das skills: textos de cada nível no mhdb.io (pt-BR), salvo onde indicado `confirmed: false`.
import type { Hitzones, Weapon } from './types.ts';

export type { Hitzones };

export type PhysicalKind = 'slash' | 'blunt';
export type ElementKind = 'fire' | 'water' | 'thunder' | 'ice' | 'dragon';

export interface TargetPart {
  hitzones: Hitzones;
  /** Peso da parte na média (qualquer escala). */
  weight: number;
}

export interface DamageContext {
  weapon: Weapon;
  parts: TargetPart[];
  /** Motion value do golpe de referência, em %. */
  motionValue: number;
  /** Fração dos golpes que acertam feridas (0..1). */
  woundRate: number;
  /** % de tempo ativo (0..1) das skills condicionais, por id; ausente = padrão da tabela. */
  uptime?: Record<number, number>;
}

export interface DamageBreakdown {
  physical: number;
  elemental: number;
  total: number;
}

/** Nível de cada habilidade. */
export type Levels = ReadonlyMap<number, number>;

export interface SkillEffect {
  name: string;
  /** Ataque fixo por nível. */
  attack?: number[];
  /** Ataque em % do bruto base, por nível. */
  attackPct?: number[];
  affinity?: number[];
  /** Multiplicador de crítico por nível. */
  critMultiplier?: number[];
  /** Elemento exibido (×10) somado, por nível, só para o elemento da skill. */
  element?: { kind: ElementKind; flat: number[]; pct: number[] };
  /** Multiplicador de dano elemental em crítico. */
  critElement?: number[];
  /** Pontos de fio extras (níveis de Artesanato). */
  handicraft?: boolean;
  /** Afinidade em pontos fracos (hitzone ≥ 45) e extra em feridas. */
  weakPoint?: { affinity: number[]; wound: number[] };
  /** Ataque em % contra partes duras (hitzone < 45). */
  hardPct?: number[];
  /** Condicional: % de tempo ativo padrão. Ausente = sempre ativa. */
  uptime?: number;
  /** false = valor não confirmado nos textos do jogo. */
  confirmed?: boolean;
}

/** Hitzone a partir do qual a parte é ponto fraco (Exploração de Fraqueza). */
export const WEAK_POINT_HITZONE = 0.45;

const ELEMENT_FLAT = [40, 50, 60];
const ELEMENT_PCT = [0, 10, 20];

/** Efeitos usados no cálculo, por id de habilidade do mhdb.io. */
export const SKILL_EFFECTS: Record<number, SkillEffect> = {
  72: { name: 'Reforço de Ataque', attack: [3, 5, 7, 8, 9], attackPct: [0, 0, 0, 2, 4] },
  3: { name: 'Olho Crítico', affinity: [4, 8, 12, 16, 20] },
  22: { name: 'Reforço Crítico', critMultiplier: [1.28, 1.31, 1.34, 1.37, 1.4] },
  57: {
    name: 'Exploração de Fraqueza',
    weakPoint: { affinity: [5, 10, 15, 20, 30], wound: [3, 5, 10, 15, 20] },
  },
  119: { name: 'Artesanato', handicraft: true },
  50: { name: 'Ataque de Fogo', element: { kind: 'fire', flat: ELEMENT_FLAT, pct: ELEMENT_PCT } },
  91: { name: 'Ataque de Água', element: { kind: 'water', flat: ELEMENT_FLAT, pct: ELEMENT_PCT } },
  127: { name: 'Ataque de Raio', element: { kind: 'thunder', flat: ELEMENT_FLAT, pct: ELEMENT_PCT } },
  121: { name: 'Ataque de Gelo', element: { kind: 'ice', flat: ELEMENT_FLAT, pct: ELEMENT_PCT } },
  41: { name: 'Ataque de Dragão', element: { kind: 'dragon', flat: ELEMENT_FLAT, pct: ELEMENT_PCT } },
  // Texto só diz "aumenta muito pouco/aumenta/aumenta muito"
  82: { name: 'Elemento Crítico', critElement: [1.05, 1.1, 1.15], confirmed: false },
  // "alvos duros": limiar de hitzone não está no texto
  136: { name: 'Olho da Mente', hardPct: [10, 15, 30], confirmed: false },
  144: { name: 'Agitador', attack: [4, 8, 12, 16, 20], affinity: [3, 5, 7, 10, 15], uptime: 0.6 },
  142: { name: 'Poder Latente', affinity: [10, 20, 30, 40, 50], uptime: 0.4 },
  99: { name: 'Poder Máximo', affinity: [10, 20, 30], uptime: 0.8 },
  154: { name: 'Desempenho Máximo', attack: [3, 6, 10, 15, 20], uptime: 0.7 },
  81: { name: 'Contraofensiva', attack: [10, 15, 25], uptime: 0.3 },
  120: { name: 'Onda de Adrenalina', attack: [10, 15, 20, 25, 30], uptime: 0.4 },
  123: { name: 'Indignação', attack: [5, 10, 15, 20, 25], uptime: 0.2 },
  87: { name: 'Heroísmo', attackPct: [0, 5, 5, 10, 30], uptime: 0 },
  75: { name: 'Investida', attack: [6, 8, 10, 12, 15], affinity: [0, 5, 10, 15, 20], uptime: 0 },
  66: { name: 'Bloqueio Ofensivo', attackPct: [5, 10, 15], uptime: 0 },
  67: { name: 'Emboscada', attackPct: [5, 10, 15], uptime: 0 },
  18: { name: 'Antivírus', affinity: [3, 6, 10], uptime: 0 },
  // Bônus de conjunto: nível 1 = 2 peças, nível 2 = 4 peças
  70: { name: 'Força de Doshaguma', attack: [10, 25], uptime: 0.3 },
  25: { name: 'Vigor de Xu Wu', attack: [15, 30], uptime: 0.3 },
};

export type SkillGroup = 'raw' | 'crit' | 'element';

/** De onde vem o ganho de cada skill: ataque bruto, crítico ou elemento (Artesanato fica fora). */
export const SKILL_GROUP: Record<number, SkillGroup> = {
  ...Object.fromEntries([72, 144, 154, 81, 120, 123, 87, 75, 66, 67, 70, 25, 136].map((id) => [id, 'raw' as const])),
  ...Object.fromEntries([3, 22, 57, 142, 99, 18].map((id) => [id, 'crit' as const])),
  ...Object.fromEntries([50, 91, 127, 121, 41, 82].map((id) => [id, 'element' as const])),
};

/** Multiplicador entre o ataque exibido e o verdadeiro, por tipo de arma. */
export const ATTACK_MULTIPLIER: Record<string, number> = {
  'great-sword': 4.8,
  'long-sword': 3.3,
  'sword-shield': 1.4,
  'dual-blades': 1.4,
  hammer: 5.2,
  'hunting-horn': 4.2,
  lance: 2.3,
  gunlance: 2.3,
  'switch-axe': 3.5,
  'charge-blade': 3.6,
  'insect-glaive': 3.1,
};

/** Motion value padrão do golpe de referência, por tipo de arma (editável na tela). */
export const DEFAULT_MOTION_VALUE: Record<string, number> = {
  'great-sword': 100,
  'long-sword': 30,
  'sword-shield': 20,
  'dual-blades': 15,
  hammer: 50,
  'hunting-horn': 40,
  lance: 25,
  gunlance: 30,
  'switch-axe': 40,
  'charge-blade': 35,
  'insect-glaive': 25,
};

/** Tipo de dano físico de cada arma. */
export const physicalKind = (weaponKind: string): PhysicalKind =>
  weaponKind === 'hammer' || weaponKind === 'hunting-horn' ? 'blunt' : 'slash';

/** Modificadores de fio (vermelho → roxo). */
export const SHARPNESS_RAW = [0.5, 0.75, 1, 1.05, 1.2, 1.32, 1.39];
export const SHARPNESS_ELEMENT = [0.25, 0.5, 0.75, 1, 1.0625, 1.15, 1.25];
export const BASE_CRIT = 1.25;
export const NEGATIVE_CRIT = 0.75;
const HANDICRAFT_STEP = 10;
const ELEMENTS = new Set<string>(['fire', 'water', 'thunder', 'ice', 'dragon']);

/** Skills que entram no cálculo de dano. */
export const DAMAGE_SKILL_IDS = Object.keys(SKILL_EFFECTS).map(Number);

/** Valor de um efeito no nível dado (0 = sem a skill). */
export const effectAt = (xs: number[] | undefined, level: number) =>
  xs && level > 0 ? (xs[Math.min(level, xs.length) - 1] ?? 0) : 0;

/** Cor máxima do fio com `level` níveis de Artesanato. */
export function topSharpness(weapon: Weapon, level: number): number {
  const base = weapon.sharpness ?? [];
  if (base.length === 0) return 2;
  const pts = [...base];
  let top = pts.length - 1;
  while (top > 0 && pts[top] === 0) top--;
  let left = level;
  (weapon.handicraft ?? []).forEach((levels, i) => {
    const used = Math.min(levels, left);
    left -= used;
    const idx = Math.min(pts.length - 1, top + i);
    pts[idx] += used * HANDICRAFT_STEP;
  });
  let best = pts.length - 1;
  while (best > 0 && pts[best] === 0) best--;
  return best;
}

/** Elemento ativo da arma (elemento oculto não conta). */
export const weaponElement = (weapon: Weapon) => weapon.specials.find((s) => ELEMENTS.has(s.type) && !s.hidden);

/** % de tempo ativo de uma skill (1 nas que não são condicionais). */
export function skillUptime(ctx: DamageContext, id: number): number {
  const eff = SKILL_EFFECTS[id];
  if (!eff || eff.uptime === undefined) return 1;
  return Math.max(0, Math.min(1, ctx.uptime?.[id] ?? eff.uptime));
}

/** Fator médio de crítico físico com afinidade `aff` (%). */
function critFactor(aff: number, mult: number): number {
  const a = Math.max(-100, Math.min(100, aff)) / 100;
  return a >= 0 ? 1 + a * (mult - 1) : 1 + a * (1 - NEGATIVE_CRIT);
}

/** Fator médio de crítico elemental: afinidade negativa não reduz o elemento. */
function critElementFactor(aff: number, mult: number): number {
  const a = Math.max(0, Math.min(100, aff)) / 100;
  return 1 + a * (mult - 1);
}

/** Stats efetivos da build e dano por parte (o que a ficha de loadout mostra). */
export interface DamageDetails extends DamageBreakdown {
  /** Ataque verdadeiro (com skills, condicionais pela média) e o equivalente exibido. */
  raw: number;
  rawDisplay: number;
  /** Elemento verdadeiro e exibido (0 sem elemento ativo). */
  element: number;
  elementDisplay: number;
  elementType: ElementKind | null;
  /** Afinidade (%) fora de ponto fraco, em ponto fraco e em ferida, antes do limite de ±100%. */
  affinity: number;
  weakAffinity: number;
  woundAffinity: number;
  critMultiplier: number;
  critElement: number;
  /** Cor do fio (0 = vermelho … 6 = roxo) e modificadores. */
  sharpness: number;
  sharpRaw: number;
  sharpElement: number;
  /** % de ataque contra partes duras (Olho da Mente). */
  hardPct: number;
  motionValue: number;
  /** Por parte, na ordem de ctx.parts; dano já sem dividir pelo peso. */
  parts: { share: number; weak: boolean; crit: number; physical: number; elemental: number }[];
}

/** Dano esperado por golpe da build com os níveis dados, com os stats efetivos. */
export function damageDetails(ctx: DamageContext, levels: Levels): DamageDetails {
  const { weapon } = ctx;

  let attackFlat = 0;
  let attackPct = 0;
  let affinity = weapon.affinity;
  let critMult = BASE_CRIT;
  let critElem = 1;
  let weakAff = 0;
  let woundAff = 0;
  let hardPct = 0;
  let handicraft = 0;
  const element = weaponElement(weapon);
  let elemFlat = 0;
  let elemPct = 0;

  for (const [id, level] of levels) {
    const eff = SKILL_EFFECTS[id];
    if (!eff || level <= 0) continue;
    const u = skillUptime(ctx, id);
    attackFlat += effectAt(eff.attack, level) * u;
    attackPct += effectAt(eff.attackPct, level) * u;
    affinity += effectAt(eff.affinity, level) * u;
    if (eff.critMultiplier) critMult = effectAt(eff.critMultiplier, level);
    if (eff.critElement) critElem = effectAt(eff.critElement, level);
    if (eff.weakPoint) {
      weakAff += effectAt(eff.weakPoint.affinity, level);
      woundAff += effectAt(eff.weakPoint.wound, level);
    }
    if (eff.hardPct) hardPct += effectAt(eff.hardPct, level);
    if (eff.handicraft) handicraft = level;
    if (eff.element && element?.type === eff.element.kind) {
      elemFlat += effectAt(eff.element.flat, level);
      elemPct += effectAt(eff.element.pct, level);
    }
  }

  const multiplier = ATTACK_MULTIPLIER[weapon.kind] ?? 1;
  const raw = (weapon.attack / multiplier) * (1 + attackPct / 100) + attackFlat;
  const elemDisplay = element ? element.value * (1 + elemPct / 100) + elemFlat : 0;
  const elem = elemDisplay / 10;
  const color = topSharpness(weapon, handicraft);
  const sharpRaw = SHARPNESS_RAW[color];
  const sharpElem = SHARPNESS_ELEMENT[color];
  const pk = physicalKind(weapon.kind);
  const mv = ctx.motionValue / 100;
  const wound = Math.max(0, Math.min(1, ctx.woundRate));

  let physical = 0;
  let elemental = 0;
  let totalWeight = 0;
  const parts: DamageDetails['parts'] = [];
  for (const part of ctx.parts) {
    const hz = part.hitzones[pk];
    const weak = hz >= WEAK_POINT_HITZONE;
    // Golpes em ferida contam como ponto fraco e ganham o extra da Exploração de Fraqueza
    const affNormal = affinity + (weak ? weakAff : 0);
    const affWound = affinity + weakAff + woundAff;
    const crit = (1 - wound) * critFactor(affNormal, critMult) + wound * critFactor(affWound, critMult);
    const critE = (1 - wound) * critElementFactor(affNormal, critElem) + wound * critElementFactor(affWound, critElem);
    const hard = hz < WEAK_POINT_HITZONE ? 1 + hardPct / 100 : 1;
    const p = raw * hard * mv * hz * sharpRaw * crit;
    const e = element ? elem * part.hitzones[element.type as ElementKind] * sharpElem * critE : 0;
    parts.push({ share: part.weight, weak, crit, physical: p, elemental: e });
    if (part.weight <= 0) continue;
    physical += part.weight * p;
    elemental += part.weight * e;
    totalWeight += part.weight;
  }
  if (totalWeight > 0) {
    physical /= totalWeight;
    elemental /= totalWeight;
    for (const p of parts) p.share /= totalWeight;
  }
  return {
    physical,
    elemental,
    total: physical + elemental,
    raw,
    rawDisplay: raw * multiplier,
    element: elem,
    elementDisplay: elemDisplay,
    elementType: element ? (element.type as ElementKind) : null,
    affinity,
    weakAffinity: affinity + weakAff,
    woundAffinity: affinity + weakAff + woundAff,
    critMultiplier: critMult,
    critElement: critElem,
    sharpness: color,
    sharpRaw,
    sharpElement: sharpElem,
    hardPct,
    motionValue: ctx.motionValue,
    parts,
  };
}

/** Dano esperado por golpe da build com os níveis dados. */
export function expectedDamage(ctx: DamageContext, levels: Levels): DamageBreakdown {
  const { physical, elemental, total } = damageDetails(ctx, levels);
  return { physical, elemental, total };
}

/** Pesos iniciais: as três partes mais fracas para o tipo de dano físico recebem 50/30/20. */
export function defaultPartWeights(kind: PhysicalKind, parts: Hitzones[]): number[] {
  const order = parts.map((hz, i) => [i, hz[kind]] as const).sort((x, y) => y[1] - x[1] || x[0] - y[0]);
  const weights = parts.map(() => 0);
  [50, 30, 20].forEach((w, k) => {
    if (order[k]) weights[order[k][0]] = w;
  });
  return weights;
}
