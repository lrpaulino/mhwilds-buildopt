// Busca da build de maior dano para uma arma fixa, em duas etapas:
//   1. Heurística (estratégia A): o MILP recebe pesos por nível (ganho marginal de dano num ponto) a
//      partir de cinco perfis (sem skills, físico, crítico, elemental, equilibrado) e é resolvido de
//      novo no ponto encontrado enquanto o dano real melhorar.
//   2. Margem: o modelo exato (damageModel.ts) parte da melhor build da etapa 1 e devolve o limite
//      superior provado do dano. Se ele termina, a build é ótima; se o tempo acaba, a margem diz
//      quanto, no máximo, falta para o ótimo.
import type { Highs } from 'highs';
import {
  DAMAGE_SKILL_IDS,
  expectedDamage,
  SKILL_GROUP,
  type DamageBreakdown,
  type DamageContext,
  type Levels,
} from './damage.ts';
import { buildDamageModel, type DamageSkill } from './damageModel.ts';
import { SOLVER_OPTIONS, type BuildOptimizer } from './optimizer.ts';
import type { OptimizeRequest, OptimizeResult } from './types.ts';

export interface Candidate {
  result: OptimizeResult;
  levels: Map<number, number>;
  damage: DamageBreakdown;
  /** Perfil de partida que levou a esta build (etapa 1), ou "exato". */
  origin: string;
}

export interface SearchOptions {
  /** Rodadas máximas de refinamento por perfil. */
  maxRefine?: number;
  /** Tempo máximo do modelo exato (ms); 0 = sem margem. */
  exactBudgetMs?: number;
}

export interface SearchResult {
  best: Candidate;
  /** Builds distintas encontradas, da maior para a menor. */
  candidates: Candidate[];
  /** Limite superior provado do dano (null sem a etapa 2). */
  upperBound: number | null;
  /** (limite − melhor) / limite; 0 = ótimo comprovado. */
  gap: number | null;
  proven: boolean;
  /** A etapa 2 achou build melhor que a heurística. */
  improvedByExact: boolean;
  heuristicDamage: number;
  heuristicMs: number;
  exactMs: number;
  solves: number;
}

const EPS = 1e-9;

export class DamageSearch {
  readonly skills: DamageSkill[];
  private solves = 0;
  private seen = new Map<string, Candidate>();
  private highs: Highs;
  private optimizer: BuildOptimizer;
  private ctx: DamageContext;
  private base: OptimizeRequest;

  constructor(highs: Highs, optimizer: BuildOptimizer, ctx: DamageContext, base: OptimizeRequest) {
    this.highs = highs;
    this.optimizer = optimizer;
    this.ctx = ctx;
    this.base = base;
    // Só as skills que mudam o dano desta arma neste monstro
    const d0 = this.dmg(new Map());
    this.skills = DAMAGE_SKILL_IDS.map((id) => ({ id, max: this.maxLevel(id) })).filter(
      ({ id, max }) => max > 0 && this.dmg(new Map([[id, max]])) > d0 + EPS,
    );
  }

  private maxLevel(id: number) {
    const t = this.optimizer.thresholds(id);
    return t ? Math.min(t.length, this.optimizer.maxLevel(id)) : this.optimizer.maxLevel(id);
  }

  private dmg(levels: Levels) {
    return expectedDamage(this.ctx, levels).total;
  }

  private levelsOf(r: OptimizeResult): Map<number, number> {
    const out = new Map<number, number>();
    for (const { id } of this.skills) out.set(id, r.skills.find((s) => s.id === id)?.level ?? 0);
    return out;
  }

  /** Ganho marginal de cada nível com as demais skills no ponto `x`. */
  private weightsAt(x: Levels): Record<number, number[]> {
    const out: Record<number, number[]> = {};
    for (const { id, max } of this.skills) {
      const y = new Map(x);
      const w: number[] = [];
      y.set(id, 0);
      let prev = this.dmg(y);
      for (let l = 1; l <= max; l++) {
        y.set(id, l);
        const cur = this.dmg(y);
        w.push(Math.max(0, cur - prev));
        prev = cur;
      }
      out[id] = w;
    }
    return out;
  }

  private remember(result: OptimizeResult, origin: string): Candidate {
    const levels = this.levelsOf(result);
    const key = [...levels.values()].join(',');
    const known = this.seen.get(key);
    if (known) return known;
    const cand = { result, levels, damage: expectedDamage(this.ctx, levels), origin };
    this.seen.set(key, cand);
    return cand;
  }

  private solve(levelWeights: Record<number, number[]>, origin: string): Candidate {
    this.solves++;
    return this.remember(this.optimizer.optimize(this.highs, { ...this.base, levelWeights }), origin);
  }

  private refine(start: Candidate, maxRefine: number): Candidate {
    let best = start;
    for (let i = 0; i < maxRefine; i++) {
      const next = this.solve(this.weightsAt(best.levels), start.origin);
      if (next.damage.total <= best.damage.total + EPS) break;
      best = next;
    }
    return best;
  }

  private point(pick: (id: number) => boolean, frac = 1): Map<number, number> {
    return new Map(this.skills.map(({ id, max }) => [id, pick(id) ? Math.round(max * frac) : 0]));
  }

  /** Etapa 2: modelo exato com partida a quente; devolve a build achada e o limite provado. */
  private exact(best: Candidate, budgetMs: number) {
    const lp = buildDamageModel(this.optimizer, this.ctx, this.base, this.skills);
    const model = this.highs.createModel({ format: 'lp', data: lp });
    try {
      model.options.set({ ...SOLVER_OPTIONS, time_limit: budgetMs / 1000 });
      const start = this.optimizer.encode(best.result, this.base);
      const indices: number[] = [];
      const values: number[] = [];
      for (const [name, v] of start) {
        try {
          indices.push(model.getColByName(name));
          values.push(v);
        } catch {
          // Variável eliminada do LP (sem nenhum termo): não precisa de valor inicial
        }
      }
      try {
        model.setSolution({ indices, values });
      } catch {
        // Partida a quente recusada: o solver segue sem ela
      }
      model.run();
      const status = model.getModelStatus();
      const codes = this.highs.constants.modelStatus;
      const dual = Number(model.info.get('mip_dual_bound'));
      const optimal = status === codes.optimal;
      let found: OptimizeResult | null = null;
      if (optimal || status === codes.timeLimit) {
        const cols = model.getSolution().colValue;
        const index = new Map<string, number>();
        for (let i = 0; i < cols.length; i++) index.set(model.getColName(i), cols[i]);
        if (cols.length > 0) found = this.optimizer.decode(this.base, (n) => index.get(n) ?? 0, 'Exact', 0);
      }
      return { found, upperBound: Number.isFinite(dual) ? dual : null, optimal };
    } finally {
      model.dispose();
    }
  }

  /** Mesmos níveis de dano, agora com os critérios de desempate (menos gemas desperdiçadas). */
  private polish(c: Candidate): Candidate {
    const targets = new Map(this.base.targets.map((t) => [t.id, t.minLevel]));
    for (const [id, lv] of c.levels) if (lv > 0) targets.set(id, Math.max(lv, targets.get(id) ?? 0));
    this.solves++;
    const result = this.optimizer.optimize(this.highs, {
      ...this.base,
      targets: [...targets].map(([id, minLevel]) => ({ id, minLevel })),
      levelWeights: {},
    });
    this.seen.delete([...c.levels.values()].join(','));
    return this.remember(result, c.origin);
  }

  run(opts: SearchOptions = {}): SearchResult {
    const maxRefine = opts.maxRefine ?? 6;
    const t0 = performance.now();
    const starts: [string, Map<number, number>][] = [
      ['sem skills', this.point(() => false)],
      ['físico', this.point((id) => SKILL_GROUP[id] === 'raw')],
      ['crítico', this.point((id) => SKILL_GROUP[id] === 'crit')],
      ['elemental', this.point((id) => SKILL_GROUP[id] === 'element')],
      ['equilibrado', this.point(() => true, 0.5)],
    ];
    let best: Candidate | null = null;
    for (const [origin, p] of starts) {
      const r = this.refine(this.solve(this.weightsAt(p), origin), maxRefine);
      if (!best || r.damage.total > best.damage.total + EPS) best = r;
    }
    const heuristicMs = performance.now() - t0;
    const heuristicDamage = best!.damage.total;

    let upperBound: number | null = null;
    let proven = false;
    let improved = false;
    const t1 = performance.now();
    const budget = opts.exactBudgetMs ?? 0;
    if (budget > 0 && this.skills.length > 0) {
      this.solves++;
      const ex = this.exact(best!, budget);
      if (ex.found) {
        const c = this.remember(ex.found, 'exato');
        if (c.damage.total > best!.damage.total + 1e-6) {
          best = this.polish(c);
          improved = true;
        }
      }
      upperBound = ex.upperBound === null ? null : Math.max(ex.upperBound, best!.damage.total);
      // Com afinidade base negativa o modelo superestima: só o limite decide se é ótimo
      proven = upperBound !== null && upperBound - best!.damage.total <= 1e-6 * upperBound;
    } else if (this.skills.length === 0) {
      upperBound = best!.damage.total;
      proven = true;
    }
    const gap = upperBound === null ? null : proven ? 0 : (upperBound - best!.damage.total) / upperBound;

    return {
      best: best!,
      candidates: [...this.seen.values()].sort((a, b) => b.damage.total - a.damage.total),
      upperBound,
      gap,
      proven,
      improvedByExact: improved,
      heuristicDamage,
      heuristicMs,
      exactMs: performance.now() - t1,
      solves: this.solves,
    };
  }
}
