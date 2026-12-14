// Modelo exato do dano esperado (o mesmo de damage.ts) como MILP.
//
// Com as binárias g_{s,l} ("skill s no nível ≥ l"), ataque, afinidade e elemento são lineares em g.
// Os produtos (ataque × crítico, Reforço Crítico × afinidade, fio × dano...) são sempre
// "binária × expressão limitada" e entram como z ≤ Y e z ≤ Y_max·g. Num problema de maximização,
// com coeficientes positivos, o solver leva z a min(Y, Y_max·g) = g·Y: o objetivo coincide com o
// dano em toda build. O teto de afinidade em 100% vira u ≤ a e u ≤ 1. Afinidade que pode ser
// negativa se divide em a = a⁺ − a⁻, com uma binária escolhendo o lado (a⁻ tira 25% do crítico).
import {
  BASE_CRIT,
  NEGATIVE_CRIT,
  effectAt,
  physicalKind,
  SHARPNESS_ELEMENT,
  SHARPNESS_RAW,
  SKILL_EFFECTS,
  skillUptime,
  topSharpness,
  WEAK_POINT_HITZONE,
  weaponElement,
  ATTACK_MULTIPLIER,
  type DamageContext,
  type ElementKind,
  type SkillEffect,
} from './damage.ts';
import { addTerm, serializeModel, type BuildOptimizer, type Linear } from './optimizer.ts';
import type { OptimizeRequest } from './types.ts';

/** Skill de dano e seu nível máximo nesta busca. */
export interface DamageSkill {
  id: number;
  max: number;
}

/** Expressão afim: constante + termo linear. */
interface Affine {
  c: number;
  lin: Linear;
}

const g = (id: number, l: number) => `g${id}_${l}`;

/** Σ_l Δ_l·g_{s,l}, com Δ_l = valor(l) − valor(l−1), para as skills dadas. */
function levelSum(skills: DamageSkill[], value: (eff: SkillEffect, id: number, level: number) => number): Affine {
  const lin: Linear = new Map();
  for (const { id, max } of skills) {
    const eff = SKILL_EFFECTS[id];
    if (!eff) continue;
    for (let l = 1; l <= max; l++) addTerm(lin, g(id, l), value(eff, id, l) - value(eff, id, l - 1));
  }
  return { c: 0, lin };
}

const plus = (a: Affine, b: Affine, k = 1): Affine => {
  const lin: Linear = new Map(a.lin);
  b.lin.forEach((v, n) => addTerm(lin, n, k * v));
  return { c: a.c + k * b.c, lin };
};

/** Maior valor possível (todas as binárias com coeficiente positivo em 1). */
const maxOf = (a: Affine) => a.c + [...a.lin.values()].reduce((s, v) => s + Math.max(0, v), 0);

/** Incrementos por nível de uma skill que multiplica (Reforço Crítico, Artesanato...). */
function steps(skill: DamageSkill | undefined, value: (level: number) => number): { name: string; delta: number }[] {
  if (!skill) return [];
  const out: { name: string; delta: number }[] = [];
  for (let l = 1; l <= skill.max; l++) {
    const delta = value(l) - value(l - 1);
    if (Math.abs(delta) > 1e-12) out.push({ name: g(skill.id, l), delta });
  }
  return out;
}

/**
 * Monta o LP do modelo exato. As skills de dano precisam estar em `skills` (cria as variáveis g);
 * as habilidades alvo de `base` continuam como níveis mínimos.
 */
export function buildDamageModel(
  optimizer: BuildOptimizer,
  ctx: DamageContext,
  base: OptimizeRequest,
  skills: DamageSkill[],
): string {
  const levelWeights: Record<number, number[]> = {};
  for (const s of skills) levelWeights[s.id] = Array<number>(s.max).fill(0);
  // Sem critérios de desempate: o limite do solver vale direto para o dano
  const parts = optimizer.buildParts({ ...base, levelWeights }, { tieBreakers: false });
  const { row, bounds, objective } = parts;
  let nv = 0;
  const cont = (prefix: string, hi: number) => {
    const name = `${prefix}${nv++}`;
    bounds.push(` 0 <= ${name} <= ${Math.max(0, hi)}`);
    return name;
  };
  /** Variável contínua em [0, hi] igual a uma expressão afim. */
  const define = (prefix: string, e: Affine, hi: number) => {
    const name = cont(prefix, hi);
    const expr: Linear = new Map([[name, 1]]);
    e.lin.forEach((v, n) => addTerm(expr, n, -v));
    row(expr, '=', e.c);
    return name;
  };
  /** z = gvar·Y (Y variável em [0, yMax]): z ≤ Y, z ≤ yMax·gvar. */
  const product = (prefix: string, gvar: string, y: string, yMax: number) => {
    const z = cont(prefix, yMax);
    row(
      new Map([
        [z, 1],
        [y, -1],
      ]),
      '<=',
      0,
    );
    row(
      new Map([
        [z, 1],
        [gvar, -yMax],
      ]),
      '<=',
      0,
    );
    return z;
  };
  /** base·Y + Σ Δ·(g·Y): multiplicador em degraus aplicado a Y. */
  const scaled = (prefix: string, y: string, yMax: number, base0: number, st: { name: string; delta: number }[]) => {
    const e: Affine = { c: 0, lin: new Map([[y, base0]]) };
    for (const { name, delta } of st) addTerm(e.lin, product(prefix, name, y, yMax), delta);
    return e;
  };

  const { weapon } = ctx;
  const byId = new Map(skills.map((s) => [s.id, s]));
  const find = (pred: (eff: SkillEffect) => unknown) => skills.find((s) => pred(SKILL_EFFECTS[s.id]));
  const up = (id: number) => skillUptime(ctx, id);

  const baseRaw = weapon.attack / (ATTACK_MULTIPLIER[weapon.kind] ?? 1);
  const raw = plus(
    { c: baseRaw, lin: new Map() },
    levelSum(skills, (eff, id, l) => (effectAt(eff.attack, l) + (baseRaw * effectAt(eff.attackPct, l)) / 100) * up(id)),
  );
  const aff = plus(
    { c: weapon.affinity / 100, lin: new Map() },
    levelSum(skills, (eff, id, l) => (effectAt(eff.affinity, l) / 100) * up(id)),
  );
  const weakAff = levelSum(skills, (eff, _id, l) => effectAt(eff.weakPoint?.affinity, l) / 100);
  const woundAff = levelSum(skills, (eff, _id, l) => effectAt(eff.weakPoint?.wound, l) / 100);
  const cb = find((e) => e.critMultiplier);
  const ce = find((e) => e.critElement);
  const me = find((e) => e.hardPct);
  const hc = byId.get(119);
  const cbSteps = steps(cb, (l) => (l === 0 ? BASE_CRIT : effectAt(SKILL_EFFECTS[cb!.id].critMultiplier, l)));
  const ceSteps = steps(ce, (l) => (l === 0 ? 1 : effectAt(SKILL_EFFECTS[ce!.id].critElement, l)));
  const meSteps = steps(me, (l) => effectAt(SKILL_EFFECTS[me!.id].hardPct, l) / 100);
  const sharp = (table: number[]) => (l: number) => table[topSharpness(weapon, l)];
  const sRaw = sharp(SHARPNESS_RAW);
  const sElem = sharp(SHARPNESS_ELEMENT);
  const hcRaw = steps(hc, sRaw);
  const hcElem = steps(hc, sElem);

  const pk = physicalKind(weapon.kind);
  const element = weaponElement(weapon);
  const wound = Math.max(0, Math.min(1, ctx.woundRate));
  const mv = ctx.motionValue / 100;
  const totalWeight = ctx.parts.reduce((s, p) => s + Math.max(0, p.weight), 0);
  if (totalWeight === 0) throw new Error('Defina o peso de pelo menos uma parte do monstro.');

  /**
   * u = min(1, max(a, 0)) e neg = max(−a, 0) (só quando a pode ser negativa). Com a ≥ 0 basta
   * u ≤ a; senão a = a⁺ − a⁻ com a⁺ ≤ M·b e a⁻ ≤ M·(1 − b), b binária.
   */
  const clampedAffinity = (a: Affine): { u: string; neg: string | null } => {
    const lo = a.c;
    const hi = maxOf(a);
    const u = cont('u', 1);
    if (lo >= 0) {
      const expr: Linear = new Map([[u, 1]]);
      a.lin.forEach((v, n) => addTerm(expr, n, -v));
      row(expr, '<=', lo);
      return { u, neg: null };
    }
    const big = Math.max(-lo, hi, 1);
    const pos = cont('ap', Math.max(hi, 0));
    const neg = cont('an', -lo);
    const b = `b${nv++}`;
    parts.binaries.push(b);
    const split: Linear = new Map([
      [pos, 1],
      [neg, -1],
    ]);
    a.lin.forEach((v, n) => addTerm(split, n, -v));
    row(split, '=', lo);
    row(
      new Map([
        [pos, 1],
        [b, -big],
      ]),
      '<=',
      0,
    );
    row(
      new Map([
        [neg, 1],
        [b, big],
      ]),
      '<=',
      big,
    );
    row(
      new Map([
        [u, 1],
        [pos, -1],
      ]),
      '<=',
      0,
    );
    return { u, neg };
  };

  const soft: Affine = { c: 0, lin: new Map() };
  const hard: Affine = { c: 0, lin: new Map() };
  const elemCrit: Affine = { c: 0, lin: new Map() };
  let physMax = 0;
  let hardMax = 0;
  let elemCritMax = 0;
  const cbMax = cb ? effectAt(SKILL_EFFECTS[cb.id].critMultiplier, cb.max) : BASE_CRIT;
  const ceMax = ce ? effectAt(SKILL_EFFECTS[ce.id].critElement, ce.max) : 1;
  for (const part of ctx.parts) {
    if (part.weight <= 0) continue;
    const k = part.weight / totalWeight;
    const hz = part.hitzones[pk];
    const ehz = element ? part.hitzones[element.type as ElementKind] : 0;
    const weak = hz >= WEAK_POINT_HITZONE;
    const branches: { share: number; u: string; neg: string | null }[] = [];
    if (wound < 1) branches.push({ share: 1 - wound, ...clampedAffinity(weak ? plus(aff, weakAff) : aff) });
    if (wound > 0) branches.push({ share: wound, ...clampedAffinity(plus(plus(aff, weakAff), woundAff)) });

    // Crítico físico da parte: 1 + Σ_ramos share·(cm − 1)·u, com cm = 1,25 + degraus de Reforço Crítico
    const crit: Affine = { c: 1, lin: new Map() };
    const critE: Affine = { c: 1, lin: new Map() };
    for (const { share, u, neg } of branches) {
      addTerm(crit.lin, u, share * (BASE_CRIT - 1));
      if (neg) addTerm(crit.lin, neg, -share * (1 - NEGATIVE_CRIT));
      for (const st of cbSteps) addTerm(crit.lin, product('v', st.name, u, 1), share * st.delta);
      for (const st of ceSteps) addTerm(critE.lin, product('q', st.name, u, 1), share * st.delta);
    }
    const c = k * mv * hz;
    const target = hz < WEAK_POINT_HITZONE && me ? hard : soft;
    const scaledCrit = plus({ c: 0, lin: new Map() }, crit, c);
    Object.assign(target, plus(target, scaledCrit));
    physMax += c * cbMax;
    if (target === hard) hardMax += c * cbMax;
    if (element && ehz > 0) {
      Object.assign(elemCrit, plus(elemCrit, critE, k * ehz));
      elemCritMax += k * ehz * ceMax;
    }
  }

  // Físico = fio × (bruto × (macio + duro × (1 + Olho da Mente)))
  const meMax = meSteps.reduce((s, x) => s + x.delta, 0);
  const t: Affine =
    me && hard.lin.size + hard.c > 0
      ? plus(soft, scaled('t', define('h', hard, hardMax), hardMax, 1, meSteps))
      : plus(soft, hard);
  const tMax = physMax * (1 + meMax);
  const tVar = define('T', t, tMax);
  const rawSteps = [...raw.lin].map(([name, delta]) => ({ name, delta }));
  const pMax = maxOf(raw) * tMax;
  const pVar = define('P', scaled('z', tVar, tMax, raw.c, rawSteps), pMax);
  const physical = scaled('y', pVar, pMax, sRaw(0), hcRaw);
  physical.lin.forEach((v, n) => addTerm(objective, n, v));

  // Elemental = fio elemental × (elemento × crítico elemental)
  if (element && elemCritMax > 0) {
    const elem = plus(
      { c: element.value / 10, lin: new Map() },
      levelSum(skills, (eff, _id, l) =>
        eff.element?.kind === element.type
          ? (effectAt(eff.element.flat, l) + (element.value * effectAt(eff.element.pct, l)) / 100) / 10
          : 0,
      ),
    );
    const cVar = define('C', elemCrit, elemCritMax);
    const qMax = maxOf(elem) * elemCritMax;
    const elemSteps = [...elem.lin].map(([name, delta]) => ({ name, delta }));
    const qVar = define('Q', scaled('e', cVar, elemCritMax, elem.c, elemSteps), qMax);
    const elemental = scaled('x', qVar, qMax, sElem(0), hcElem);
    elemental.lin.forEach((v, n) => addTerm(objective, n, v));
  }

  return serializeModel(parts);
}
