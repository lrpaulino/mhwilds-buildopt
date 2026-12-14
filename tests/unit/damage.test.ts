import { readFileSync } from 'node:fs';
import loadHighs, { type Highs } from 'highs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseBuild, serializeBuild } from '../../src/lib/build.svelte.ts';
import { sanitizeBuild } from '../../src/lib/buildHash.ts';
import {
  defaultPartWeights,
  expectedDamage,
  topSharpness,
  type DamageContext,
  type Hitzones,
} from '../../src/lib/damage.ts';
import { buildDamageModel } from '../../src/lib/damageModel.ts';
import {
  candidateWeapons,
  comparisonRows,
  damageContext,
  defaultDamageSettings,
  type DamageCandidate,
  type WeaponSearch,
} from '../../src/lib/damageMode.ts';
import { DamageSearch } from '../../src/lib/damageSearch.ts';
import { transformMonsters } from '../../src/lib/gamedata.ts';
import { analyzeLoadout, fmt, loadoutKey } from '../../src/lib/loadout.ts';
import { BuildOptimizer, SOLVER_OPTIONS } from '../../src/lib/optimizer.ts';
import type { GameData, Weapon } from '../../src/lib/types.ts';

const data: GameData = JSON.parse(readFileSync(new URL('../../public/data/gamedata.json', import.meta.url), 'utf8'));

const hz = (slash: number, fire = 0): Hitzones => ({
  slash,
  blunt: slash,
  pierce: slash,
  fire,
  water: 0,
  thunder: 0,
  ice: 0,
  dragon: 0,
});

/** Espadão de 100 de ataque real (480 / 4,8), fio azul e 300 de fogo (30 real). */
const weapon: Weapon = {
  id: -1,
  name: 'Teste',
  kind: 'great-sword',
  rarity: 8,
  attack: 480,
  affinity: 0,
  specials: [{ type: 'fire', value: 300, hidden: false }],
  slots: [],
  skills: [],
  sharpness: [10, 10, 10, 10, 10, 0, 0],
  handicraft: [2, 3],
};

const ctx = (over: Partial<DamageContext> = {}): DamageContext => ({
  weapon,
  parts: [{ hitzones: hz(0.6, 0.2), weight: 1 }],
  motionValue: 100,
  woundRate: 0,
  ...over,
});

const lv = (...pairs: [number, number][]) => new Map(pairs);

describe('motor de dano', () => {
  it('sem skills: ataque real × hitzone × fio', () => {
    const d = expectedDamage(ctx(), lv());
    expect(d.physical).toBeCloseTo(100 * 0.6 * 1.2, 9); // azul: 1,2
    expect(d.elemental).toBeCloseTo(30 * 0.2 * 1.0625, 9);
    expect(d.total).toBeCloseTo(d.physical + d.elemental, 12);
  });

  it('Reforço de Ataque soma o fixo e o percentual', () => {
    // nível 5: +9 e +4%
    expect(expectedDamage(ctx(), lv([72, 5])).physical).toBeCloseTo((100 * 1.04 + 9) * 0.72, 9);
  });

  it('Exploração de Fraqueza só vale em ponto fraco e cresce nas feridas', () => {
    const weak = expectedDamage(ctx(), lv([57, 5])).physical;
    expect(weak).toBeCloseTo(72 * (1 + 0.3 * 0.25), 9);
    const hard = ctx({ parts: [{ hitzones: hz(0.3), weight: 1 }] });
    expect(expectedDamage(hard, lv([57, 5])).physical).toBeCloseTo(expectedDamage(hard, lv()).physical, 12);
    // ferida: +30% do ponto fraco +20% da ferida
    expect(expectedDamage(ctx({ woundRate: 1 }), lv([57, 5])).physical).toBeCloseTo(72 * (1 + 0.5 * 0.25), 9);
  });

  it('afinidade negativa reduz o físico e não o elemento', () => {
    const neg = expectedDamage(ctx({ weapon: { ...weapon, affinity: -20 } }), lv());
    expect(neg.physical).toBeCloseTo(72 * 0.95, 9);
    expect(neg.elemental).toBeCloseTo(30 * 0.2 * 1.0625, 9);
  });

  it('afinidade passa de 100% sem ganhar mais crítico', () => {
    const capped = expectedDamage(ctx({ weapon: { ...weapon, affinity: 100 } }), lv([3, 5])).physical;
    expect(capped).toBeCloseTo(72 * 1.25, 9);
  });

  it('skill condicional entra pelo tempo ativo', () => {
    // Agitador 5: +20 de ataque e +15% de afinidade
    const half = expectedDamage(ctx({ uptime: { 144: 0.5 } }), lv([144, 5])).physical;
    expect(half).toBeCloseTo(110 * 0.6 * 1.2 * (1 + 0.075 * 0.25), 9);
    expect(expectedDamage(ctx({ uptime: { 144: 0 } }), lv([144, 5])).physical).toBeCloseTo(72, 9);
  });

  it('Ataque de Fogo só vale em arma de fogo', () => {
    const fire = expectedDamage(ctx(), lv([50, 3])).elemental;
    expect(fire).toBeCloseTo(((300 * 1.2 + 60) / 10) * 0.2 * 1.0625, 9);
    expect(expectedDamage(ctx(), lv([91, 3])).elemental).toBeCloseTo(30 * 0.2 * 1.0625, 9);
  });

  it('Artesanato sobe o fio na ordem da arma', () => {
    expect(topSharpness(weapon, 0)).toBe(4);
    expect(topSharpness(weapon, 2)).toBe(4); // os 2 primeiros níveis estendem o azul
    expect(topSharpness(weapon, 3)).toBe(5); // o terceiro chega ao branco
    expect(expectedDamage(ctx(), lv([119, 3])).physical).toBeCloseTo(100 * 0.6 * 1.32, 9);
  });

  it('média ponderada das partes', () => {
    const c = ctx({
      parts: [
        { hitzones: hz(0.6), weight: 3 },
        { hitzones: hz(0.3), weight: 1 },
        { hitzones: hz(0.9), weight: 0 },
      ],
    });
    expect(expectedDamage(c, lv()).physical).toBeCloseTo(((3 * 0.6 + 0.3) / 4) * 120, 9);
  });

  it('pesos automáticos: 50/30/20 nas partes mais fracas', () => {
    expect(defaultPartWeights('slash', [hz(0.3), hz(0.6), hz(0.45), hz(0.5)])).toEqual([0, 50, 20, 30]);
  });
});

describe('monstros', () => {
  it('nome em português, partes numeradas e fraquezas sem condição', () => {
    const multipliers = { slash: 0.5, blunt: 0.5, pierce: 0.5, fire: 0.1, water: 0, thunder: 0, ice: 0, dragon: 0 };
    const [m] = transformMonsters(
      [
        {
          game_id: 7,
          names: { 'pt-BR': 'Bicho', en: 'Beast' },
          species: 'flying-wyvern',
          weaknesses: [
            { kind: 'element', element: 'fire', level: 2, condition: null },
            { kind: 'element', element: 'ice', level: 1, condition: 'enraged' },
          ],
          parts: [
            { part: 'hide', multipliers },
            { part: 'hide', multipliers },
            { part: 'head', multipliers },
          ],
        },
      ] as never,
      [{ part: 'head', names: { 'pt-BR': 'Cabeça', en: 'Head' } }] as never,
    );
    expect(m.name).toBe('Bicho');
    expect(m.parts.map((p) => p.name)).toEqual(['Couro 1', 'Couro 2', 'Cabeça']);
    expect(m.weaknesses).toEqual([{ element: 'fire', level: 2 }]);
  });

  it('os dados empacotados têm monstros com hitzones', () => {
    expect(data.monsters.length).toBeGreaterThan(20);
    for (const m of data.monsters) {
      expect(m.parts.length).toBeGreaterThan(0);
      for (const p of m.parts) expect(p.hitzones.slash).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('hash do modo dano', () => {
  it('ida e volta preserva as configurações', () => {
    const monster = data.monsters[0];
    const snap = {
      weaponId: null,
      charmId: null,
      targets: [{ id: 80, minLevel: 3 }],
      lockedArmor: [],
      excludedArmor: [],
      excludedCharms: [],
      mode: 'damage' as const,
      weaponKind: 'long-sword',
      damage: {
        ...defaultDamageSettings(),
        monsterId: monster.id,
        partWeights: monster.parts.map((_, i) => (i === 0 ? 100 : 0)),
        motionValue: 42,
        woundRate: 0.5,
        uptime: { 144: 0.25 },
        weaponCount: 3,
        fixedWeapon: true,
      },
    };
    const back = sanitizeBuild(parseBuild(`#${serializeBuild(snap)}`), data);
    expect(back.mode).toBe('damage');
    expect(back.weaponKind).toBe('long-sword');
    expect(back.damage).toEqual(snap.damage);
  });

  it('modo habilidades não muda o link antigo', () => {
    const hash = serializeBuild({
      weaponId: 12,
      charmId: null,
      targets: [{ id: 72, minLevel: null }],
      lockedArmor: [],
      excludedArmor: [],
      excludedCharms: [],
    });
    expect(hash).toBe('w=12&s=72');
  });
});

describe('tabela comparativa', () => {
  const cand = (physical: number, elemental: number, levels: [number, number][]): DamageCandidate => ({
    result: null as never,
    levels: new Map(levels),
    damage: { physical, elemental, total: physical + elemental },
    origin: 'teste',
  });
  const search = (weaponId: number, best: DamageCandidate, candidates: DamageCandidate[] = []): WeaponSearch => ({
    weaponId,
    best,
    candidates,
    upperBound: best.damage.total,
    gap: 0,
    proven: true,
    ms: 1,
  });

  it('melhor geral primeiro, depois variações e as outras armas', () => {
    const rows = comparisonRows(
      [
        search(2, cand(80, 10, [[72, 5]])),
        search(1, cand(95, 5, [[72, 5]]), [cand(80, 15, [[50, 3]]), cand(60, 5, [[3, 1]])]),
      ],
      (id) => `Arma ${id}`,
    );
    expect(rows.map((r) => r.label)).toEqual(['Melhor geral', 'Foco elemental', 'Melhor com Arma 2']);
    expect(rows[0].weaponId).toBe(1);
    expect(rows[0].relative).toBe(1);
    expect(rows[1].candidate.damage.elemental).toBe(15);
    expect(rows[2].relative).toBeCloseTo(0.9, 12);
  });

  it('não repete variação que outra arma já cobre melhor', () => {
    const rows = comparisonRows(
      [search(1, cand(95, 5, [])), search(2, cand(80, 18, [])), search(3, cand(60, 0, []), [])],
      (id) => `Arma ${id}`,
    );
    // A Arma 2 já é a de mais elemento: não sai de novo como "Foco elemental"
    expect(rows.map((r) => r.label)).toEqual(['Melhor geral', 'Melhor com Arma 2', 'Melhor com Arma 3']);
  });
});

describe('otimização por dano', () => {
  let highs: Highs;
  let optimizer: BuildOptimizer;
  const reyDau = () => data.monsters.find((m) => m.name === 'Rey Dau')!;

  beforeAll(async () => {
    highs = await loadHighs();
    optimizer = new BuildOptimizer(data);
  });

  it('candidatas: as melhores do tipo, a arma fixa, nada para armas à distância', () => {
    const s = { ...defaultDamageSettings(), monsterId: reyDau().id, weaponCount: 3 };
    const ws = candidateWeapons(data, 'hammer', reyDau(), s, null);
    expect(ws).toHaveLength(3);
    expect(ws.every((w) => w.kind === 'hammer')).toBe(true);
    expect(candidateWeapons(data, 'bow', reyDau(), s, null)).toEqual([]);
    expect(candidateWeapons(data, 'hammer', reyDau(), { ...s, fixedWeapon: true }, ws[2].id)).toEqual([ws[2]]);
  });

  it('o objetivo do modelo exato é o dano da build', { timeout: 60_000 }, () => {
    const s = { ...defaultDamageSettings(), monsterId: reyDau().id };
    for (const kind of ['long-sword', 'hammer']) {
      const w = candidateWeapons(data, kind, reyDau(), s, null)[0];
      const c = damageContext(w, reyDau(), s);
      const base = { targets: [], weaponId: w.id, charmId: null };
      const search = new DamageSearch(highs, optimizer, c, base);
      const sol = highs.solve(buildDamageModel(optimizer, c, base, search.skills), SOLVER_OPTIONS);
      expect(sol.Status).toBe('Optimal');
      const cols = sol.Columns as Record<string, { Primal: number }>;
      const levels = new Map(
        search.skills.map(({ id, max }) => {
          let l = 0;
          for (let k = 1; k <= max; k++) l += Math.round(cols[`g${id}_${k}`]?.Primal ?? 0);
          return [id, l];
        }),
      );
      expect(sol.ObjectiveValue).toBeCloseTo(expectedDamage(c, levels).total, 6);
    }
  });

  it('acha a build ótima respeitando as skills obrigatórias', { timeout: 60_000 }, () => {
    const s = { ...defaultDamageSettings(), monsterId: reyDau().id };
    const w = candidateWeapons(data, 'great-sword', reyDau(), s, null)[0];
    const c = damageContext(w, reyDau(), s);
    const r = new DamageSearch(highs, optimizer, c, {
      targets: [{ id: 80, minLevel: 3 }],
      weaponId: w.id,
      charmId: null,
    }).run({ exactBudgetMs: 20_000 });
    expect(r.proven).toBe(true);
    expect(r.upperBound!).toBeGreaterThanOrEqual(r.best.damage.total - 1e-6);
    expect(r.best.damage.total).toBeCloseTo(expectedDamage(c, r.best.levels).total, 9);
    expect(r.best.result.skills.find((x) => x.id === 80)?.level).toBeGreaterThanOrEqual(3);
    for (const other of r.candidates) expect(other.damage.total).toBeLessThanOrEqual(r.best.damage.total + 1e-9);
    // Sem skills, a mesma arma dá menos dano
    expect(r.best.damage.total).toBeGreaterThan(expectedDamage(c, new Map()).total);
  });
});

describe('ficha de loadout', () => {
  let highs: Highs;
  let optimizer: BuildOptimizer;
  beforeAll(async () => {
    highs = await loadHighs();
    optimizer = new BuildOptimizer(data);
  });

  it('dados estruturados batem com o resultado e o texto sai deles', { timeout: 60_000 }, () => {
    const monster = data.monsters.find((m) => m.name === 'Rey Dau')!;
    const s = { ...defaultDamageSettings(), monsterId: monster.id };
    const weapon = candidateWeapons(data, 'long-sword', monster, s, null)[0];
    const ctx = damageContext(weapon, monster, s);
    const { best } = new DamageSearch(highs, optimizer, ctx, {
      targets: [{ id: 80, minLevel: 3 }],
      weaponId: weapon.id,
      charmId: null,
    }).run({ exactBudgetMs: 0 });
    const skillsById = new Map(data.skills.map((x) => [x.id, x]));
    const decoById = new Map(data.decorations.map((x) => [x.id, x]));
    const sheet = analyzeLoadout({
      ctx,
      levels: best.levels,
      result: best.result,
      weapon,
      monsterName: monster.name,
      partNames: monster.parts.map((p) => p.name),
      skillsById,
      decoById,
      relative: 1,
      proven: true,
      gap: 0,
    });

    // Stats efetivos e dano por parte fecham com o motor
    expect(sheet.details.total).toBeCloseTo(best.damage.total, 9);
    const weighted = sheet.details.parts.reduce((acc, p) => acc + p.share * (p.physical + p.elemental), 0);
    expect(weighted).toBeCloseTo(best.damage.total, 9);
    expect(sheet.details.parts.reduce((acc, p) => acc + p.share, 0)).toBeCloseTo(1, 12);

    // Trade-offs: perdas entre 0 e 1, da maior para a menor
    expect(sheet.impacts.length).toBeGreaterThan(0);
    for (const i of sheet.impacts) {
      expect(i.loss).toBeGreaterThan(0);
      expect(i.loss).toBeLessThan(1);
      expect(i.lossOneLevel).toBeLessThanOrEqual(i.loss + 1e-12);
    }
    expect(sheet.impacts.map((i) => i.loss)).toEqual([...sheet.impacts.map((i) => i.loss)].sort((a, b) => b - a));

    // Matriz: os pontos por origem somam o nível bruto; obrigatória marcada; sem bônus de conjunto
    for (const r of sheet.matrix) {
      expect(Object.values(r.cells).reduce((a, b) => a + (b ?? 0), 0)).toBe(r.info.rawLevel);
      expect(['set', 'group']).not.toContain(skillsById.get(r.info.id)?.kind);
    }
    expect(sheet.matrix.find((r) => r.info.id === 80)?.required).toBe(true);

    // Encaixes: total e gemas batem com as peças
    const slots = [best.result.weapon, ...best.result.armor].flatMap((e) => e.slots);
    expect(sheet.slots.total).toBe(slots.length);
    expect(sheet.slots.decos.reduce((a, d) => a + d.count, 0)).toBe(sheet.slots.used);
    expect(sheet.slots.freeBySize.reduce((a, b) => a + b, 0)).toBe(sheet.slots.total - sheet.slots.used);

    // Texto: frase-resumo com monstro, arma e total; descrição cita a skill que mais pesa e a obrigatória
    expect(sheet.summary).toContain(monster.name);
    expect(sheet.summary).toContain(weapon.name);
    expect(sheet.summary).toContain(fmt(best.damage.total));
    expect(sheet.description.join(' ')).toContain(sheet.impacts[0].name);
    expect(sheet.description.join(' ')).toContain('obrigatória');
    expect(loadoutKey(best.result)).toBe(loadoutKey(structuredClone(best.result)));
  });
});
