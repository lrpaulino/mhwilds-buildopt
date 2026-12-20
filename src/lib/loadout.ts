// Ficha de loadout de uma build do modo dano: os dados estruturados (stats efetivos, matriz de
// skills, encaixes, bônus de conjunto, trade-offs) e, a partir deles, o texto: uma frase-resumo e
// uma descrição automática. Nada aqui resolve MILP; tudo sai do motor de dano e do resultado.
import {
  damageDetails,
  SKILL_EFFECTS,
  SKILL_GROUP,
  skillUptime,
  type DamageContext,
  type DamageDetails,
  type Levels,
  type SkillGroup,
} from './damage.ts';
import { SHARPNESS_LABEL, specialLabel, weaponKindLabel } from './labels.ts';
import type { Decoration, OptimizeResult, Skill, SkillLevel, SkillSummary, Weapon } from './types.ts';

export const fmt = (x: number, digits = 1) =>
  x.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const pct = (x: number, digits = 0) =>
  `${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: digits })}%`;

/** Colunas da matriz de skills, na ordem da ficha. */
export const MATRIX_COLUMNS = ['weapon', 'head', 'chest', 'arms', 'waist', 'legs', 'charm', 'deco'] as const;
export type MatrixColumn = (typeof MATRIX_COLUMNS)[number];

export interface MatrixRow {
  info: SkillSummary;
  cells: Partial<Record<MatrixColumn, number>>;
  damage: boolean;
  required: boolean;
}

export interface SkillImpact {
  id: number;
  name: string;
  level: number;
  /** Fração do dano perdida sem a skill. */
  loss: number;
  /** Fração perdida com um nível a menos. */
  lossOneLevel: number;
  /** % de tempo ativo usado (1 nas que não são condicionais). */
  uptime: number;
  conditional: boolean;
}

export interface SetBonus {
  id: number;
  name: string;
  kind: 'set' | 'group';
  pieces: number;
  /** Efeito ativo (o de mais peças já alcançado) e o próximo. */
  active: SkillLevel | null;
  next: SkillLevel | null;
}

export interface DecoUse {
  id: number;
  name: string;
  slot: number;
  count: number;
  skills: string;
  /** Alguma das skills da gema entra no cálculo de dano. */
  damage: boolean;
}

export interface SlotSummary {
  total: number;
  used: number;
  /** Encaixes livres por tamanho (1 a 3). */
  freeBySize: number[];
  decos: DecoUse[];
  /** Encaixes ocupados por gemas sem skill de dano (skills obrigatórias ou extras). */
  nonDamage: number;
}

export type Archetype = SkillGroup | 'balanced' | 'none';

export interface LoadoutInput {
  ctx: DamageContext;
  levels: Levels;
  result: OptimizeResult;
  weapon: Weapon;
  monsterName: string;
  partNames: string[];
  skillsById: Map<number, Skill>;
  decoById: Map<number, Decoration>;
  /** Dano em relação à melhor build da tabela. */
  relative: number;
  proven: boolean | null;
  gap: number | null;
}

export interface Loadout {
  details: DamageDetails;
  /** Crítico médio ponderado pelas partes. */
  avgCrit: number;
  impacts: SkillImpact[];
  groupLoss: Record<SkillGroup, number>;
  archetype: Archetype;
  /** Dano com as condicionais sempre desligadas e sempre ligadas. */
  conditionalRange: { off: number; on: number } | null;
  matrix: MatrixRow[];
  sets: SetBonus[];
  slots: SlotSummary;
  overflow: { name: string; points: number }[];
  summary: string;
  description: string[];
}

const ARCHETYPE_LABEL: Record<Archetype, string> = {
  crit: 'Build de crítico',
  raw: 'Build de ataque bruto',
  element: 'Build elemental',
  balanced: 'Build equilibrada',
  none: 'Build sem skills de dano',
};

const joinNames = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`;

function columnOf(src: SkillSummary['sources'][number]): MatrixColumn {
  if (src.type === 'weapon_native') return 'weapon';
  if (src.type === 'charm_native') return 'charm';
  if (src.type === 'decoration') return 'deco';
  return src.kind as MatrixColumn;
}

/** Linhas da matriz: skills de dano, depois obrigatórias, depois o resto (bônus de conjunto à parte). */
export function skillMatrix(result: OptimizeResult, skillsById: Map<number, Skill>): MatrixRow[] {
  const isSet = (id: number) => {
    const k = skillsById.get(id)?.kind;
    return k === 'set' || k === 'group';
  };
  const rank = (r: MatrixRow) => (r.damage ? 0 : r.required ? 1 : 2);
  return result.skills
    .filter((s) => !isSet(s.id) && s.rawLevel > 0)
    .map((info) => {
      const cells: MatrixRow['cells'] = {};
      for (const src of info.sources) {
        const c = columnOf(src);
        cells[c] = (cells[c] ?? 0) + src.level;
      }
      return { info, cells, damage: info.id in SKILL_EFFECTS, required: info.isTarget };
    })
    .sort((a, b) => rank(a) - rank(b) || b.info.level - a.info.level || a.info.name.localeCompare(b.info.name));
}

export function setBonuses(result: OptimizeResult, skillsById: Map<number, Skill>): SetBonus[] {
  const out: SetBonus[] = [];
  for (const info of result.skills) {
    const skill = skillsById.get(info.id);
    if (!skill || (skill.kind !== 'set' && skill.kind !== 'group') || info.rawLevel <= 0) continue;
    const steps = [...skill.levels].sort((a, b) => (a.pieces ?? a.level) - (b.pieces ?? b.level));
    const reached = steps.filter((l) => (l.pieces ?? Infinity) <= info.rawLevel);
    out.push({
      id: info.id,
      name: skill.name,
      kind: skill.kind,
      pieces: info.rawLevel,
      active: reached[reached.length - 1] ?? null,
      next: steps.find((l) => (l.pieces ?? 0) > info.rawLevel) ?? null,
    });
  }
  return out.sort((a, b) => Number(!a.active) - Number(!b.active) || b.pieces - a.pieces);
}

export function slotSummary(result: OptimizeResult, decoById: Map<number, Decoration>, skillsById: Map<number, Skill>) {
  const slots = [result.weapon, ...result.armor, ...(result.charm ? [result.charm] : [])].flatMap((e) => e.slots);
  const freeBySize = [0, 0, 0];
  const decos = new Map<number, DecoUse>();
  let nonDamage = 0;
  for (const s of slots) {
    if (!s.decoration) {
      freeBySize[Math.min(3, Math.max(1, s.slotSize)) - 1]++;
      continue;
    }
    const d = decoById.get(s.decoration.id);
    const pairs = d?.skills ?? [];
    const damage = pairs.some(([sid]) => sid in SKILL_EFFECTS);
    if (!damage) nonDamage++;
    const prev = decos.get(s.decoration.id);
    if (prev) prev.count++;
    else
      decos.set(s.decoration.id, {
        id: s.decoration.id,
        name: s.decoration.name,
        slot: s.decoration.slot,
        count: 1,
        skills: pairs.map(([sid, lv]) => `${skillsById.get(sid)?.name ?? sid} +${lv}`).join(', '),
        damage,
      });
  }
  return {
    total: slots.length,
    used: slots.filter((s) => s.decoration).length,
    freeBySize,
    decos: [...decos.values()].sort(
      (a, b) => Number(b.damage) - Number(a.damage) || b.slot - a.slot || b.count - a.count,
    ),
    nonDamage,
  } satisfies SlotSummary;
}

const without = (levels: Levels, drop: (id: number) => boolean) =>
  new Map([...levels].map(([id, lv]) => [id, drop(id) ? 0 : lv]));

export function analyzeLoadout(input: LoadoutInput): Loadout {
  const { ctx, levels, result, weapon, monsterName, partNames, skillsById } = input;
  const details = damageDetails(ctx, levels);
  const total = details.total;
  const lossOf = (lv: Levels) => (total > 0 ? 1 - damageDetails(ctx, lv).total / total : 0);
  const nameOf = (id: number) => skillsById.get(id)?.name ?? SKILL_EFFECTS[id]?.name ?? String(id);

  const impacts: SkillImpact[] = [...levels]
    .filter(([id, lv]) => lv > 0 && SKILL_EFFECTS[id])
    .map(([id, lv]) => ({
      id,
      name: nameOf(id),
      level: lv,
      loss: lossOf(without(levels, (x) => x === id)),
      lossOneLevel: lossOf(new Map([...levels].map(([x, l]) => [x, x === id ? l - 1 : l]))),
      uptime: skillUptime(ctx, id),
      conditional: SKILL_EFFECTS[id].uptime !== undefined,
    }))
    .sort((a, b) => b.loss - a.loss);

  const groupLoss = {
    raw: lossOf(without(levels, (id) => SKILL_GROUP[id] === 'raw')),
    crit: lossOf(without(levels, (id) => SKILL_GROUP[id] === 'crit')),
    element: lossOf(without(levels, (id) => SKILL_GROUP[id] === 'element')),
  };
  const ranked = (Object.entries(groupLoss) as [SkillGroup, number][]).sort((a, b) => b[1] - a[1]);
  const archetype: Archetype =
    ranked[0][1] < 0.005 ? 'none' : ranked[0][1] < ranked[1][1] * 1.3 ? 'balanced' : ranked[0][0];

  const conditionalIds = impacts.filter((i) => i.conditional).map((i) => i.id);
  const withUptime = (u: number) =>
    damageDetails(
      { ...ctx, uptime: { ...ctx.uptime, ...Object.fromEntries(conditionalIds.map((id) => [id, u])) } },
      levels,
    ).total;
  const conditionalRange = conditionalIds.length > 0 ? { off: withUptime(0), on: withUptime(1) } : null;

  const avgCrit = details.parts.reduce((s, p) => s + p.share * p.crit, 0);
  const matrix = skillMatrix(result, skillsById);
  const sets = setBonuses(result, skillsById);
  const slots = slotSummary(result, input.decoById, skillsById);
  const overflow = result.skills.filter((s) => s.overflow > 0).map((s) => ({ name: s.name, points: s.overflow }));

  // Texto: primeiro a frase-resumo, depois a descrição montada a partir dos números acima
  const elemShare = total > 0 ? details.elemental / total : 0;
  const elemName = details.elementType ? specialLabel(details.elementType).toLowerCase() : null;
  const status = input.proven
    ? 'ótimo comprovado'
    : input.gap != null
      ? `no máximo ${pct(input.gap, 1)} abaixo do ótimo`
      : null;
  const summary =
    `${ARCHETYPE_LABEL[archetype]} de ${weaponKindLabel(weapon.kind)} com ${weapon.name} contra ${monsterName}: ` +
    `${fmt(total)} de dano por golpe` +
    (elemName && elemShare >= 0.005 ? `, ${pct(1 - elemShare)} físico e ${pct(elemShare)} de ${elemName}` : '') +
    (status ? ` (${status}).` : '.');

  const description: string[] = [];
  const top = impacts.slice(0, 3);
  if (top.length > 0) {
    description.push(
      `O dano vem sobretudo de ${joinNames(top.map((i) => `${i.name} ${i.level}`))}. ` +
        `Sem ${top[0].name}, a build perde ${pct(top[0].loss, 1)} do dano.`,
    );
  }
  const crit = [
    `Afinidade efetiva de ${fmt(details.affinity, 0)}%`,
    details.weakAffinity !== details.affinity
      ? ` (${fmt(details.weakAffinity, 0)}% em pontos fracos, ${fmt(details.woundAffinity, 0)}% em feridas)`
      : '',
    `, com críticos de ×${fmt(details.critMultiplier, 2)}: em média cada golpe físico rende ×${fmt(avgCrit, 3)}.`,
  ].join('');
  description.push(crit);
  if (details.affinity < 0) {
    description.push('A afinidade negativa faz parte dos golpes fora de ponto fraco sair com dano reduzido (×0,75).');
  } else if (details.weakAffinity > 100.5) {
    description.push(
      `Em ponto fraco a afinidade passa de 100%: ${fmt(details.weakAffinity - 100, 0)} pontos não rendem nada ali, só nas partes duras.`,
    );
  }
  if (elemName) {
    description.push(
      elemShare < 0.05
        ? `O dano de ${elemName} rende só ${pct(elemShare, 1)} do dano: ${monsterName} resiste a ele nas partes escolhidas.`
        : `O dano de ${elemName} soma ${pct(elemShare, 1)} do dano (${fmt(details.elementDisplay, 0)} de elemento, fio ×${fmt(details.sharpElement, 3)}).`,
    );
  }
  const handicraft = levels.get(119) ?? 0;
  description.push(
    `Fio ${SHARPNESS_LABEL[details.sharpness].toLowerCase()} (×${fmt(details.sharpRaw, 2)} no físico)` +
      (handicraft > 0 ? `, com Artesanato ${handicraft}.` : '.'),
  );
  if (conditionalRange && total > 0 && conditionalRange.off < total * 0.98) {
    const names = impacts.filter((i) => i.conditional).map((i) => i.name);
    description.push(
      `${pct(1 - conditionalRange.off / total)} do dano depende de skills condicionais (${joinNames(names)}). ` +
        `Com elas sempre desligadas, cai para ${fmt(conditionalRange.off)}; sempre ligadas, sobe para ${fmt(conditionalRange.on)}.`,
    );
  }
  const required = result.skills.filter((s) => s.isTarget);
  if (required.length > 0) {
    description.push(
      `${joinNames(required.map((s) => `${s.name} ${s.minRequired ?? s.level}`))} ${required.length > 1 ? 'são obrigatórias' : 'é obrigatória'}` +
        (slots.nonDamage > 0
          ? ` e ocupa${required.length > 1 ? 'm' : ''} parte dos ${slots.nonDamage} encaixe(s) com gemas que não dão dano.`
          : '.'),
    );
  }
  const heaviest = details.parts
    .map((p, i) => ({ ...p, name: partNames[i] }))
    .filter((p) => p.share > 0)
    .sort((a, b) => b.share - a.share)[0];
  if (heaviest) {
    description.push(
      `Na parte com mais peso (${heaviest.name}, ${pct(heaviest.share)} dos golpes) cada golpe tira ${fmt(heaviest.physical + heaviest.elemental)}.`,
    );
  }
  if (input.relative < 0.9995) {
    description.push(`Fica ${pct(1 - input.relative, 1)} abaixo da melhor build da comparação.`);
  }

  return {
    details,
    avgCrit,
    impacts,
    groupLoss,
    archetype,
    conditionalRange,
    matrix,
    sets,
    slots,
    overflow,
    summary,
    description,
  };
}

/** Chave estável das notas de uma build (arma, armadura, amuleto e gemas). */
export function loadoutKey(result: OptimizeResult): string {
  const gems = [result.weapon, ...result.armor, ...(result.charm ? [result.charm] : [])].flatMap((e) =>
    e.slots.map((s) => s.decoration?.id ?? 0),
  );
  return [result.weapon.id, ...result.armor.map((a) => a.id), result.charm?.id ?? 0, ...gems].join('.');
}
