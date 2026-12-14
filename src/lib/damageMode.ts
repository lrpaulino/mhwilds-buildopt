// Modo "dano contra monstro": configuração, contexto do motor de dano, armas candidatas e a
// escolha das builds da tabela comparativa.
import {
  ATTACK_MULTIPLIER,
  DEFAULT_MOTION_VALUE,
  SKILL_EFFECTS,
  defaultPartWeights,
  expectedDamage,
  physicalKind,
  type DamageBreakdown,
  type DamageContext,
} from './damage.ts';
import type { GameData, Monster, OptimizeResult, Weapon } from './types.ts';

export interface DamageSettings {
  monsterId: number | null;
  /** Peso de cada parte (na ordem de `monster.parts`); null = automático. */
  partWeights: number[] | null;
  /** Motion value do golpe de referência; null = padrão do tipo de arma. */
  motionValue: number | null;
  /** Fração dos golpes em feridas (0..1). */
  woundRate: number;
  /** % de tempo ativo (0..1) por skill condicional; ausente = padrão. */
  uptime: Record<number, number>;
  /** Quantas armas do tipo testar (sem arma fixa). */
  weaponCount: number;
  /** Usar só a arma escolhida no passo da arma. */
  fixedWeapon: boolean;
}

export const DEFAULT_WOUND_RATE = 0.3;
export const DEFAULT_WEAPON_COUNT = 5;
export const MAX_WEAPON_COUNT = 12;
/** Tempo máximo do modelo exato por arma. */
export const EXACT_BUDGET_MS = 10_000;

export const defaultDamageSettings = (): DamageSettings => ({
  monsterId: null,
  partWeights: null,
  motionValue: null,
  woundRate: DEFAULT_WOUND_RATE,
  uptime: {},
  weaponCount: DEFAULT_WEAPON_COUNT,
  fixedWeapon: false,
});

/** Tipos de arma do modo dano (corpo a corpo). */
export const isMeleeKind = (kind: string) => kind in ATTACK_MULTIPLIER;

/** Skills condicionais, com o % de tempo ativo padrão. */
export const CONDITIONAL_SKILLS = Object.entries(SKILL_EFFECTS)
  .filter(([, e]) => e.uptime !== undefined)
  .map(([id, e]) => ({ id: Number(id), name: e.name, uptime: e.uptime! }));

export const motionValueFor = (s: DamageSettings, kind: string) => s.motionValue ?? DEFAULT_MOTION_VALUE[kind] ?? 30;

/** Pesos das partes: os escolhidos ou os automáticos para o tipo de dano da arma. */
export function partWeightsFor(s: DamageSettings, monster: Monster, weaponKind: string): number[] {
  if (s.partWeights && s.partWeights.length === monster.parts.length) return s.partWeights;
  return defaultPartWeights(
    physicalKind(weaponKind),
    monster.parts.map((p) => p.hitzones),
  );
}

export function damageContext(weapon: Weapon, monster: Monster, s: DamageSettings): DamageContext {
  const weights = partWeightsFor(s, monster, weapon.kind);
  return {
    weapon,
    parts: monster.parts.map((p, i) => ({ hitzones: p.hitzones, weight: weights[i] ?? 0 })),
    motionValue: motionValueFor(s, weapon.kind),
    woundRate: s.woundRate,
    uptime: s.uptime,
  };
}

/** Armas a testar: a fixa, ou as `weaponCount` do tipo com mais dano só com as próprias skills. */
export function candidateWeapons(
  data: GameData,
  kind: string,
  monster: Monster,
  s: DamageSettings,
  fixedWeaponId: number | null,
): Weapon[] {
  if (s.fixedWeapon && fixedWeaponId != null) {
    const w = data.weapons.find((x) => x.id === fixedWeaponId);
    return w && isMeleeKind(w.kind) ? [w] : [];
  }
  if (!isMeleeKind(kind)) return [];
  return data.weapons
    .filter((w) => w.kind === kind)
    .map((w) => ({ w, d: expectedDamage(damageContext(w, monster, s), new Map(w.skills)).total }))
    .sort((a, b) => b.d - a.d || a.w.name.localeCompare(b.w.name, 'pt-BR'))
    .slice(0, Math.max(1, Math.min(MAX_WEAPON_COUNT, s.weaponCount)))
    .map(({ w }) => w);
}

/** Build avaliada, como sai do worker. */
export interface DamageCandidate {
  result: OptimizeResult;
  levels: Map<number, number>;
  damage: DamageBreakdown;
  origin: string;
}

/** Busca de uma arma, como sai do worker. */
export interface WeaponSearch {
  weaponId: number;
  best: DamageCandidate;
  /** Outras builds distintas encontradas pela heurística (maiores primeiro). */
  candidates: DamageCandidate[];
  upperBound: number | null;
  gap: number | null;
  proven: boolean;
  ms: number;
}

export interface ComparisonRow {
  key: string;
  label: string;
  weaponId: number;
  candidate: DamageCandidate;
  /** Dano em relação à melhor build (1 = a melhor). */
  relative: number;
  /** Ótimo comprovado para essa arma (só nas melhores de cada arma). */
  proven: boolean | null;
  gap: number | null;
}

const share = (c: DamageCandidate, k: 'physical' | 'elemental') =>
  c.damage.total > 0 ? c.damage[k] / c.damage.total : 0;
const keyOf = (w: number, c: DamageCandidate) => `${w}:${[...c.levels.values()].join(',')}`;

/** Tolerância das variações físico/elemental em relação à melhor build. */
const PROFILE_FLOOR = 0.9;
/** Diferença mínima na fatia do dano físico para contar como outra variação. */
const MIN_SHIFT = 0.02;

/**
 * Linhas da tabela: a melhor build, a melhor de cada outra arma e, quando forem diferentes, as
 * variações com mais peso físico e mais peso elemental (até 10% abaixo da melhor).
 */
export function comparisonRows(searches: WeaponSearch[], weaponName: (id: number) => string): ComparisonRow[] {
  const sorted = [...searches].sort((a, b) => b.best.damage.total - a.best.damage.total);
  if (sorted.length === 0) return [];
  const top = sorted[0].best.damage.total;
  const used = new Set<string>();
  const row = (label: string, s: WeaponSearch, c: DamageCandidate, isBest: boolean): ComparisonRow | null => {
    const key = keyOf(s.weaponId, c);
    if (used.has(key)) return null;
    used.add(key);
    return {
      key,
      label,
      weaponId: s.weaponId,
      candidate: c,
      relative: top > 0 ? c.damage.total / top : 1,
      proven: isBest ? s.proven : null,
      gap: isBest ? s.gap : null,
    };
  };
  const bests = sorted.map((s, i) =>
    row(i === 0 ? 'Melhor geral' : `Melhor com ${weaponName(s.weaponId)}`, s, s.best, true),
  );

  // Variações: mais peso físico ou mais peso elemental que a melhor, até 10% abaixo dela
  const near = sorted
    .flatMap((s) => [s.best, ...s.candidates].map((c) => ({ s, c })))
    .filter(({ c }) => c.damage.total >= top * PROFILE_FLOOR);
  const bestPhysical = share(sorted[0].best, 'physical');
  const profiles = (
    [
      ['Foco físico', 'physical'],
      ['Foco elemental', 'elemental'],
    ] as const
  ).map(([label, k]) => {
    const more = (c: DamageCandidate) =>
      k === 'physical' ? share(c, 'physical') - bestPhysical : bestPhysical - share(c, 'physical');
    // Só vale se nenhuma melhor-por-arma já tem mais dano com pelo menos o mesmo foco
    const dominated = (c: DamageCandidate) =>
      sorted.some(
        (s) => s.best !== c && s.best.damage.total >= c.damage.total && more(s.best) >= more(c) - MIN_SHIFT / 2,
      );
    const pick = near
      .filter(({ c }) => more(c) > MIN_SHIFT && !dominated(c))
      .sort((x, y) => share(y.c, k) - share(x.c, k) || y.c.damage.total - x.c.damage.total)[0];
    return pick ? row(label, pick.s, pick.c, false) : null;
  });
  return [bests[0], ...profiles, ...bests.slice(1)].filter((r): r is ComparisonRow => r !== null);
}
