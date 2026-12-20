// Port do backend/optimizer.py: monta o MILP em formato CPLEX LP, resolve com
// HiGHS (WebAssembly) e converte a solução numa build legível.
import type { Highs, HighsOptions } from 'highs';
import type {
  Armor,
  ArmorKind,
  Charm,
  Decoration,
  EquipResult,
  GameData,
  NamedLevel,
  OptimizeRequest,
  OptimizeResult,
  SkillPair,
  SkillSource,
  SkillSummary,
  SlotEntry,
  Weapon,
} from './types.ts';
import { levelFromPieces, pieceThresholds } from './bonus.ts';

const ARMOR_KINDS: ArmorKind[] = ['head', 'chest', 'arms', 'waist', 'legs'];
const KIND_LABEL: Record<string, string> = {
  head: 'Cabeça',
  chest: 'Peito',
  arms: 'Braços',
  waist: 'Cintura',
  legs: 'Pernas',
};
const SLOT_LEVELS = [1, 2, 3];
/** Chave dos encaixes do amuleto nas distribuições de gemas. */
const CHARM_KEY = -1;
const DEFAULT_MAX_LEVEL = 7;

/** Peso da hierarquia: com níveis ≤ 7, um nível da prioridade k vale mais que todos os de prioridade menor. */
const BASE_WEIGHT = 8;
const NATIVE_BONUS = 0.01;
const FREE_SLOT_BONUS = 0.001;
const OVERFLOW_PENALTY = 0.005;

export const SOLVER_OPTIONS: Partial<HighsOptions> = {
  output_flag: false,
  // Gap zero: o objetivo é uma soma ponderada lexicográfica, e o gap relativo
  // padrão (1e-4) deixaria as prioridades mais baixas sem garantia de ótimo.
  mip_rel_gap: 0,
  mip_abs_gap: 1e-6,
  time_limit: 60,
};

const countSlotsAtLeast = (slots: number[], level: number) => slots.filter((s) => s >= level).length;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const toMap = (pairs: SkillPair[]) => new Map(pairs);
/** Tamanhos dos encaixes de um tipo no amuleto (os amuletos do jogo não têm). */
const charmSlots = (c: Charm | null, kind: 'weapon' | 'armor') =>
  (c?.slots ?? []).filter((s) => s.kind === kind).map((s) => s.size);

/** Expressão linear: variável → coeficiente. */
export type Linear = Map<string, number>;

export function addTerm(expr: Linear, name: string, coef: number) {
  if (coef === 0) return;
  expr.set(name, (expr.get(name) ?? 0) + coef);
}

function fmtNum(n: number): string {
  // Evita ruído de ponto flutuante (ex.: 0.030000000000000002)
  return String(Number(n.toPrecision(15)));
}

/** Serializa uma expressão linear em LP, quebrando linhas longas. */
function fmtLinear(expr: Linear): string {
  const parts: string[] = [];
  let first = true;
  for (const [name, coef] of expr) {
    if (coef === 0) continue;
    const sign = coef < 0 ? '-' : first ? '' : '+';
    const abs = Math.abs(coef);
    const term = abs === 1 ? name : `${fmtNum(abs)} ${name}`;
    parts.push(sign ? `${sign} ${term}` : term);
    first = false;
  }
  if (parts.length === 0) return '0 dummy';
  const lines: string[] = [];
  for (let i = 0; i < parts.length; i += 12) lines.push(parts.slice(i, i + 12).join(' '));
  return lines.join('\n    ');
}

/** Partes de um modelo antes da serialização. */
export interface ModelParts {
  objective: Linear;
  constraints: string[];
  bounds: string[];
  binaries: string[];
  generals: string[];
  /** Acrescenta uma restrição. */
  row: (expr: Linear, op: '<=' | '>=' | '=', rhs: number) => void;
}

const wrapNames = (names: string[]) => {
  const out: string[] = [];
  for (let i = 0; i < names.length; i += 20) out.push(' ' + names.slice(i, i + 20).join(' '));
  return out.join('\n');
};

/** Serializa as partes em formato CPLEX LP. */
export function serializeModel(p: ModelParts): string {
  return [
    'Maximize',
    ` obj: ${fmtLinear(p.objective)}`,
    'Subject To',
    ...p.constraints,
    'Bounds',
    ...p.bounds,
    'Binary',
    wrapNames(p.binaries),
    'General',
    wrapNames(p.generals),
    'End',
    '',
  ].join('\n');
}

/** Erro de modelo sem solução: sugere afrouxar mínimos, travas e exclusões. */
export function infeasibleError(req: OptimizeRequest, status: string): Error {
  const hasPieceRules = !!(req.lockedArmor?.length || req.excludedArmor?.length || req.excludedCharms?.length);
  return new Error(
    `Não foi possível encontrar uma combinação que atinja as restrições mínimas exigidas (${status}). ` +
      (hasPieceRules
        ? 'Tente diminuir os níveis mínimos exigidos ou liberar peças travadas e excluídas.'
        : 'Tente diminuir os níveis mínimos exigidos.'),
  );
}

export class BuildOptimizer {
  readonly data: GameData;
  private skillById = new Map<number, GameData['skills'][number]>();
  private weaponById = new Map<number, Weapon>();
  private weaponDecos: Decoration[];
  private armorDecos: Decoration[];
  private armorSkills: Map<number, number>[];
  private wdecoSkills: Map<number, number>[];
  private adecoSkills: Map<number, number>[];

  constructor(data: GameData) {
    this.data = data;
    for (const s of data.skills) this.skillById.set(s.id, s);
    for (const w of data.weapons) this.weaponById.set(w.id, w);
    this.weaponDecos = data.decorations.filter((d) => d.kind === 'weapon');
    this.armorDecos = data.decorations.filter((d) => d.kind === 'armor');
    this.armorSkills = data.armor.map((a) => toMap(a.skills));
    this.wdecoSkills = this.weaponDecos.map((d) => toMap(d.skills));
    this.adecoSkills = this.armorDecos.map((d) => toMap(d.skills));
  }

  maxLevel(skillId: number): number {
    return this.skillById.get(skillId)?.maxLevel ?? DEFAULT_MAX_LEVEL;
  }

  /** Peças exigidas por nível, nos bônus de conjunto e de grupo (null nas demais habilidades). */
  thresholds(skillId: number): number[] | null {
    return pieceThresholds(this.skillById.get(skillId));
  }

  skillName(skillId: number): string {
    return this.skillById.get(skillId)?.name ?? `Habilidade ${skillId}`;
  }

  /** Amuletos do pedido: os do jogo e, no fim, o aleatório do jogador. */
  private charms(req: OptimizeRequest): Charm[] {
    return req.customCharm ? [...this.data.charms, req.customCharm] : this.data.charms;
  }

  /** Monta o modelo em formato CPLEX LP. */
  buildModel(req: OptimizeRequest): string {
    return serializeModel(this.buildParts(req));
  }

  /** Partes do modelo, para quem precisa acrescentar variáveis e restrições (modo dano). */
  buildParts(req: OptimizeRequest, { tieBreakers = true }: { tieBreakers?: boolean } = {}): ModelParts {
    const weapon = this.weaponById.get(req.weaponId);
    if (!weapon) throw new Error(`Arma com ID ${req.weaponId} não foi encontrada.`);
    const damageMode = req.levelWeights != null;
    if (req.targets.length === 0 && !damageMode) throw new Error('Selecione pelo menos uma habilidade desejada.');
    const charms = this.charms(req);
    let fixedCharm: Charm | null = null;
    if (req.charmId != null) {
      fixedCharm = charms.find((c) => c.id === req.charmId) ?? null;
      if (!fixedCharm) throw new Error('Amuleto selecionado inválido ou não encontrado.');
    }

    const { armor } = this.data;
    const constraints: string[] = [];
    let rowId = 0;
    const row = (expr: Linear, op: '<=' | '>=' | '=', rhs: number) => {
      constraints.push(` r${rowId++}: ${fmtLinear(expr)} ${op} ${fmtNum(rhs)}`);
    };

    // C1. Uma peça por tipo de armadura (x_a → a{i})
    for (const kind of ARMOR_KINDS) {
      const expr: Linear = new Map();
      armor.forEach((a, i) => a.kind === kind && addTerm(expr, `a${i}`, 1));
      if (expr.size > 0) row(expr, '=', 1);
    }

    // Peças travadas (x_a = 1) e excluídas (x_a = 0)
    const locked = new Set(req.lockedArmor ?? []);
    const excluded = new Set(req.excludedArmor ?? []);
    const lockedKinds = new Set<string>();
    armor.forEach((a, i) => {
      if (locked.has(a.id)) {
        if (lockedKinds.has(a.kind)) throw new Error('Só é possível travar uma peça de cada tipo.');
        lockedKinds.add(a.kind);
        row(new Map([[`a${i}`, 1]]), '=', 1);
      } else if (excluded.has(a.id)) {
        row(new Map([[`a${i}`, 1]]), '=', 0);
      }
    });

    // C2. Amuleto: fixo vira constante; senão, no máximo um (y_c → c{j})
    if (!fixedCharm) {
      const expr: Linear = new Map();
      charms.forEach((_, j) => addTerm(expr, `c${j}`, 1));
      if (expr.size > 0) row(expr, '<=', 1);
      const excludedCharms = new Set(req.excludedCharms ?? []);
      charms.forEach((c, j) => excludedCharms.has(c.id) && row(new Map([[`c${j}`, 1]]), '=', 0));
    }

    // Encaixes do amuleto de um tipo: constante no fixo, −encaixes·c{j} nos candidatos
    const charmCapacity = (expr: Linear, kind: 'weapon' | 'armor', L: number) => {
      if (fixedCharm) return countSlotsAtLeast(charmSlots(fixedCharm, kind), L);
      charms.forEach((c, j) => addTerm(expr, `c${j}`, -countSlotsAtLeast(charmSlots(c, kind), L)));
      return 0;
    };

    // C3. Encaixes da arma, mais os de arma do amuleto (u_d → w{k})
    for (const L of SLOT_LEVELS) {
      const expr: Linear = new Map();
      this.weaponDecos.forEach((d, k) => d.slot >= L && addTerm(expr, `w${k}`, 1));
      if (expr.size === 0) continue;
      row(expr, '<=', countSlotsAtLeast(weapon.slots, L) + charmCapacity(expr, 'weapon', L));
    }

    // C4. Encaixes agregados das armaduras, mais os de armadura do amuleto (v_d → d{m})
    for (const L of SLOT_LEVELS) {
      const expr: Linear = new Map();
      this.armorDecos.forEach((d, m) => d.slot >= L && addTerm(expr, `d${m}`, 1));
      if (expr.size === 0) continue;
      armor.forEach((a, i) => addTerm(expr, `a${i}`, -countSlotsAtLeast(a.slots, L)));
      row(expr, '<=', charmCapacity(expr, 'armor', L));
    }

    // Nível bruto r_s = constante (arma, amuleto fixo) + termo linear
    const rawConst = new Map<number, number>();
    const rawExpr = new Map<number, Linear>();
    const addRaw = (sid: number, name: string, lv: number) => {
      let e = rawExpr.get(sid);
      if (!e) rawExpr.set(sid, (e = new Map()));
      addTerm(e, name, lv);
    };
    for (const [sid, lv] of weapon.skills) rawConst.set(sid, (rawConst.get(sid) ?? 0) + lv);
    if (fixedCharm) {
      for (const [sid, lv] of fixedCharm.skills) rawConst.set(sid, (rawConst.get(sid) ?? 0) + lv);
    } else {
      charms.forEach((c, j) => c.skills.forEach(([sid, lv]) => addRaw(sid, `c${j}`, lv)));
    }
    this.armorSkills.forEach((m, i) => m.forEach((lv, sid) => addRaw(sid, `a${i}`, lv)));
    this.wdecoSkills.forEach((m, k) => m.forEach((lv, sid) => addRaw(sid, `w${k}`, lv)));
    this.adecoSkills.forEach((m, n) => m.forEach((lv, sid) => addRaw(sid, `d${n}`, lv)));

    const objective: Linear = new Map();
    const bounds: string[] = [];
    const thresholdVars: string[] = [];
    const n = req.targets.length;

    // C5/C6. Nível efetivo das habilidades alvo: 0 ≤ e_s ≤ L_s, e_s ≤ r_s, e_s ≥ m_s
    req.targets.forEach((t, rank) => {
      const sid = t.id;
      const thresholds = this.thresholds(sid);
      let maxLv = this.maxLevel(sid);
      if (thresholds) {
        // Bônus de conjunto/grupo: r_s conta as peças, e o nível k só vale com P_k peças.
        // z_{s,k} binária: P_k·z_{s,k} ≤ r_s, z_{s,k+1} ≤ z_{s,k}; e_s ≤ Σ_k z_{s,k}
        maxLv = Math.min(maxLv, thresholds.length);
        const level: Linear = new Map([[`e${sid}`, 1]]);
        thresholds.forEach((pieces, k) => {
          const z = `z${sid}_${k}`;
          thresholdVars.push(z);
          addTerm(level, z, -1);
          const reach: Linear = new Map([[z, pieces]]);
          rawExpr.get(sid)?.forEach((coef, name) => addTerm(reach, name, -coef));
          row(reach, '<=', rawConst.get(sid) ?? 0);
          if (k > 0)
            row(
              new Map([
                [z, 1],
                [`z${sid}_${k - 1}`, -1],
              ]),
              '<=',
              0,
            );
        });
        row(level, '<=', 0);
      } else {
        const expr: Linear = new Map([[`e${sid}`, 1]]);
        rawExpr.get(sid)?.forEach((coef, name) => addTerm(expr, name, -coef));
        row(expr, '<=', rawConst.get(sid) ?? 0);
      }

      const minReq = t.minLevel != null ? Math.min(t.minLevel, maxLv) : 0;
      bounds.push(` ${minReq > 0 ? minReq : 0} <= e${sid} <= ${maxLv}`);
      // No modo dano, as habilidades alvo são só níveis mínimos: quem pontua são os pesos por nível
      if (!damageMode) addTerm(objective, `e${sid}`, BASE_WEIGHT ** (n - 1 - rank));
    });

    // Modo dano: g_{s,l} binária = "a habilidade s chega ao nível l". g_{s,l} ≤ g_{s,l−1} e
    // Σ_l g_{s,l} ≤ r_s (nos bônus de conjunto/grupo, P_l·g_{s,l} ≤ r_s). Cada nível vale seu peso,
    // em qualquer formato de curva; o modelo exato de dano (damageModel.ts) também usa essas variáveis.
    const levelVars = new Set<string>();
    for (const sid of Object.keys(req.levelWeights ?? {}).map(Number)) {
      const thresholds = this.thresholds(sid);
      const maxLv = thresholds ? Math.min(this.maxLevel(sid), thresholds.length) : this.maxLevel(sid);
      const weights = req.levelWeights?.[sid] ?? [];
      const total: Linear = new Map();
      for (let l = 1; l <= maxLv; l++) {
        const g = `g${sid}_${l}`;
        levelVars.add(g);
        addTerm(objective, g, weights[l - 1] ?? 0);
        if (l > 1)
          row(
            new Map([
              [g, 1],
              [`g${sid}_${l - 1}`, -1],
            ]),
            '<=',
            0,
          );
        if (thresholds) {
          const reach: Linear = new Map([[g, thresholds[l - 1]]]);
          rawExpr.get(sid)?.forEach((coef, name) => addTerm(reach, name, -coef));
          row(reach, '<=', rawConst.get(sid) ?? 0);
        } else {
          addTerm(total, g, 1);
        }
      }
      if (!thresholds && maxLv > 0) {
        rawExpr.get(sid)?.forEach((coef, name) => addTerm(total, name, -coef));
        row(total, '<=', rawConst.get(sid) ?? 0);
      }
    }

    // C7. Excedente acima do teto: o_s ≥ r_s − L_s (só onde r_s depende de variáveis).
    // Peças a mais de um conjunto não são pontos desperdiçados: os bônus ficam de fora.
    for (const [sid, lin] of rawExpr) {
      if (lin.size === 0 || this.thresholds(sid)) continue;
      const expr: Linear = new Map([[`o${sid}`, 1]]);
      lin.forEach((coef, name) => addTerm(expr, name, -coef));
      row(expr, '>=', (rawConst.get(sid) ?? 0) - this.maxLevel(sid));
      if (tieBreakers) addTerm(objective, `o${sid}`, -OVERFLOW_PENALTY);
    }

    // Bônus secundário: habilidades alvo nativas nas armaduras
    const targetIds = new Set(req.targets.map((t) => t.id));
    if (tieBreakers)
      this.armorSkills.forEach((m, i) =>
        m.forEach((lv, sid) => targetIds.has(sid) && addTerm(objective, `a${i}`, NATIVE_BONUS * lv)),
      );

    // Bônus terciário: encaixes de armadura livres
    if (tieBreakers) {
      armor.forEach((a, i) => addTerm(objective, `a${i}`, FREE_SLOT_BONUS * sum(a.slots)));
      this.armorDecos.forEach((d, m) => addTerm(objective, `d${m}`, -FREE_SLOT_BONUS * d.slot));
    }

    const binaries = [
      ...armor.map((_, i) => `a${i}`),
      ...(fixedCharm ? [] : charms.map((_, j) => `c${j}`)),
      ...thresholdVars,
      ...levelVars,
    ];
    const generals = [...this.weaponDecos.map((_, k) => `w${k}`), ...this.armorDecos.map((_, m) => `d${m}`)];

    return { objective, constraints, bounds, binaries, generals, row };
  }

  optimize(highs: Highs, req: OptimizeRequest): OptimizeResult {
    const lp = this.buildModel(req);
    const t0 = performance.now();
    const sol = highs.solve(lp, SOLVER_OPTIONS);
    const solveMs = performance.now() - t0;

    if (sol.Status !== 'Optimal') throw infeasibleError(req, sol.Status);
    const columns = sol.Columns as Record<string, { Primal: number }>;
    return this.decode(req, (name) => columns[name]?.Primal ?? 0, sol.Status, solveMs);
  }

  /** Valores das variáveis de decisão de uma build (partida a quente de outro modelo). */
  encode(r: OptimizeResult, req: OptimizeRequest): Map<string, number> {
    const out = new Map<string, number>();
    const chosen = new Set(r.armor.map((a) => a.id));
    this.data.armor.forEach((a, i) => out.set(`a${i}`, chosen.has(a.id) ? 1 : 0));
    if (req.charmId == null) this.charms(req).forEach((c, j) => out.set(`c${j}`, r.charm?.id === c.id ? 1 : 0));
    const count = (slots: SlotEntry[], decos: Decoration[], prefix: string) =>
      decos.forEach((d, k) => out.set(`${prefix}${k}`, slots.filter((s) => s.decoration?.id === d.id).length));
    const charm = r.charm?.slots ?? [];
    count([...r.weapon.slots, ...charm], this.weaponDecos, 'w');
    count([...r.armor.flatMap((a) => a.slots), ...charm], this.armorDecos, 'd');
    return out;
  }

  /** Converte os valores das variáveis numa build legível. */
  decode(req: OptimizeRequest, value: (name: string) => number, status: string, solveMs: number): OptimizeResult {
    const weapon = this.weaponById.get(req.weaponId)!;
    const selectedArmor = this.data.armor
      .filter((_, i) => value(`a${i}`) > 0.5)
      .sort((a, b) => ARMOR_KINDS.indexOf(a.kind) - ARMOR_KINDS.indexOf(b.kind));
    const charms = this.charms(req);
    const selectedCharm =
      req.charmId != null
        ? charms.find((c) => c.id === req.charmId)!
        : (charms.find((_, j) => value(`c${j}`) > 0.5) ?? null);
    const expand = (decos: Decoration[], prefix: string) =>
      decos.flatMap((d, k) => Array<Decoration>(Math.max(0, Math.round(value(`${prefix}${k}`)))).fill(d));
    const selectedWdecos = expand(this.weaponDecos, 'w');
    const selectedAdecos = expand(this.armorDecos, 'd');

    // O amuleto entra como mais uma "peça" em cada distribuição, com os encaixes do tipo certo.
    // Chave negativa: ids de arma e armadura não são negativos, os de amuleto podem coincidir com eles.
    const weaponSide = assignDecosAcrossPieces(
      [weapon, { id: CHARM_KEY, slots: charmSlots(selectedCharm, 'weapon') }],
      selectedWdecos,
    );
    const armorSlots = assignDecosAcrossPieces(
      [...selectedArmor, { id: CHARM_KEY, slots: charmSlots(selectedCharm, 'armor') }],
      selectedAdecos,
    );
    const weaponSlots = weaponSide.get(weapon.id)!;
    const charmSlotEntries: SlotEntry[] = [
      ...weaponSide.get(CHARM_KEY)!.map((e) => ({ ...e, kind: 'weapon' as const })),
      ...armorSlots.get(CHARM_KEY)!.map((e) => ({ ...e, kind: 'armor' as const })),
    ];

    return {
      weapon: this.equip(weapon, weaponSlots),
      armor: selectedArmor.map((a) => this.equip(a, armorSlots.get(a.id)!)),
      charm: selectedCharm
        ? {
            id: selectedCharm.id,
            name: selectedCharm.name,
            skills: this.named(selectedCharm.skills),
            slots: charmSlotEntries,
          }
        : null,
      skills: this.summarize(req, weapon, selectedArmor, selectedCharm, weaponSlots, armorSlots, charmSlotEntries),
      status,
      solveMs,
    };
  }

  private named(pairs: SkillPair[]): NamedLevel[] {
    return pairs.map(([sid, level]) => ({ name: this.skillName(sid), level }));
  }

  private equip(item: Weapon | Armor, slots: SlotEntry[]): EquipResult {
    return { id: item.id, name: item.name, kind: item.kind, slots, skills: this.named(item.skills) };
  }

  /** Resumo com nível final, excedente e origem de cada ponto. */
  private summarize(
    req: OptimizeRequest,
    weapon: Weapon,
    armor: Armor[],
    charm: Charm | null,
    weaponSlots: SlotEntry[],
    armorSlots: Map<number, SlotEntry[]>,
    charmSlots: SlotEntry[],
  ): SkillSummary[] {
    const decoById = new Map(this.data.decorations.map((d) => [d.id, d]));
    const sources = new Map<number, SkillSummary['sources']>();
    const add = (pairs: SkillPair[], src: Omit<SkillSource, 'level'>) => {
      for (const [sid, level] of pairs) {
        if (level <= 0) continue;
        if (!sources.has(sid)) sources.set(sid, []);
        sources.get(sid)!.push({ ...src, level });
      }
    };

    add(weapon.skills, { source: `Arma: ${weapon.name}`, type: 'weapon_native', kind: weapon.kind });
    for (const a of armor) {
      add(a.skills, { source: `${KIND_LABEL[a.kind]}: ${a.name}`, type: 'armor_native', kind: a.kind });
    }
    if (charm) add(charm.skills, { source: `Amuleto: ${charm.name}`, type: 'charm_native', kind: 'charm' });
    for (const s of weaponSlots) {
      if (!s.decoration) continue;
      add(decoById.get(s.decoration.id)!.skills, {
        source: `Gema na Arma: ${s.decoration.name}`,
        type: 'decoration',
        kind: 'weapon',
        slot: s.decoration.slot,
      });
    }
    for (const s of charmSlots) {
      if (!s.decoration) continue;
      add(decoById.get(s.decoration.id)!.skills, {
        source: `Gema no Amuleto: ${s.decoration.name}`,
        type: 'decoration',
        kind: s.kind!,
        slot: s.decoration.slot,
      });
    }
    for (const a of armor) {
      for (const s of armorSlots.get(a.id)!) {
        if (!s.decoration) continue;
        add(decoById.get(s.decoration.id)!.skills, {
          source: `Gema em ${KIND_LABEL[a.kind]} (${a.name}): ${s.decoration.name}`,
          type: 'decoration',
          kind: 'armor',
          slot: s.decoration.slot,
        });
      }
    }

    const targetRank = new Map(req.targets.map((t, i) => [t.id, i]));
    const ids = new Set([...req.targets.map((t) => t.id), ...sources.keys()]);
    const summary: SkillSummary[] = [];
    for (const sid of ids) {
      const src = sources.get(sid) ?? [];
      const raw = sum(src.map((s) => s.level));
      const maxLevel = this.maxLevel(sid);
      // Bônus de conjunto/grupo: raw é o número de peças, e o nível vem dos limiares
      const thresholds = this.thresholds(sid);
      const level = thresholds ? Math.min(levelFromPieces(thresholds, raw), maxLevel) : Math.min(raw, maxLevel);
      const rank = targetRank.get(sid);
      const isTarget = rank !== undefined;
      if (!isTarget && level <= 0) continue;
      const minLevel = isTarget ? req.targets[rank].minLevel : null;
      summary.push({
        id: sid,
        name: this.skillName(sid),
        iconKind: this.skillById.get(sid)?.iconKind ?? 'utility',
        level,
        rawLevel: raw,
        maxLevel,
        overflow: thresholds ? 0 : Math.max(0, raw - maxLevel),
        minRequired: minLevel != null ? Math.min(minLevel, maxLevel) : null,
        isTarget,
        priority: isTarget ? rank + 1 : null,
        status: isTarget ? (level > 0 ? 'target_acquired' : 'target_unacquired') : 'extra_acquired',
        sources: src,
      });
    }

    const order: Record<SkillSummary['status'], number> = {
      target_acquired: 0,
      target_unacquired: 1,
      extra_acquired: 2,
    };
    return summary.sort(
      (a, b) =>
        order[a.status] - order[b.status] ||
        (a.priority ?? 999) - (b.priority ?? 999) ||
        b.level - a.level ||
        a.name.localeCompare(b.name, 'pt-BR'),
    );
  }
}

/** Coloca cada gema (maiores primeiro) no menor encaixe livre que a comporte. */
export function assignDecosToSlots(slots: number[], decos: Decoration[]): SlotEntry[] {
  const entries: SlotEntry[] = [...slots].sort((a, b) => b - a).map((s) => ({ slotSize: s, decoration: null }));
  for (const d of [...decos].sort((a, b) => b.slot - a.slot)) {
    let best: SlotEntry | null = null;
    for (const e of entries) {
      if (!e.decoration && e.slotSize >= d.slot && (!best || e.slotSize < best.slotSize)) best = e;
    }
    if (best) best.decoration = { id: d.id, name: d.name, slot: d.slot };
  }
  return entries;
}

/** Mesma regra, mas sobre o conjunto agregado de encaixes das peças escolhidas. */
export function assignDecosAcrossPieces(
  pieces: { id: number; slots: number[] }[],
  decos: Decoration[],
): Map<number, SlotEntry[]> {
  const byPiece = new Map<number, SlotEntry[]>();
  const all: SlotEntry[] = [];
  for (const p of pieces) {
    const entries: SlotEntry[] = [...p.slots].sort((a, b) => b - a).map((s) => ({ slotSize: s, decoration: null }));
    byPiece.set(p.id, entries);
    all.push(...entries);
  }
  for (const d of [...decos].sort((a, b) => b.slot - a.slot)) {
    let best: SlotEntry | null = null;
    for (const e of all) {
      if (!e.decoration && e.slotSize >= d.slot && (!best || e.slotSize < best.slotSize)) best = e;
    }
    if (best) best.decoration = { id: d.id, name: d.name, slot: d.slot };
  }
  return byPiece;
}
