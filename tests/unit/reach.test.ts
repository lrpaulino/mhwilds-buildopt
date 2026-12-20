import { readFileSync } from 'node:fs';
import loadHighs, { type Highs } from 'highs';
import { beforeAll, describe, expect, it } from 'vitest';
import { BuildOptimizer } from '../../src/lib/optimizer.ts';
import { SkillReach, type ReachRules } from '../../src/lib/reach.ts';
import type { GameData, Skill } from '../../src/lib/types.ts';

const skill = (id: number, name: string, kind: Skill['kind'], maxLevel: number): Skill => ({
  id,
  name,
  description: '',
  iconKind: 'attack',
  kind,
  maxLevel,
  levels: [],
});

// 1: só arma/gemas de arma (gema nv 2) · 2: só arma (sem gema) · 3: armadura e amuleto · 4: gema de arma nv 1
const data: GameData = {
  schema: 3,
  version: 'x',
  source: 'x',
  fetchedAt: 'x',
  skills: [
    skill(1, 'Ataque de Fogo', 'weapon', 3),
    skill(2, 'Embutida', 'weapon', 1),
    skill(3, 'Abafadores', 'armor', 3),
    skill(4, 'Olho Crítico', 'weapon', 5),
  ],
  weapons: [
    {
      id: 10,
      name: 'Sem Encaixe',
      kind: 'bow',
      rarity: 8,
      attack: 1,
      affinity: 0,
      specials: [],
      slots: [],
      skills: [],
    },
    {
      id: 11,
      name: 'Um Encaixe',
      kind: 'bow',
      rarity: 8,
      attack: 1,
      affinity: 0,
      specials: [],
      slots: [1],
      skills: [],
    },
    {
      id: 12,
      name: 'Dois Encaixes',
      kind: 'bow',
      rarity: 8,
      attack: 1,
      affinity: 0,
      specials: [],
      slots: [2, 1],
      skills: [
        [1, 1],
        [2, 1],
      ],
    },
  ],
  armor: [
    { id: 20, name: 'Elmo A', kind: 'head', slots: [], skills: [[3, 1]] },
    { id: 21, name: 'Elmo B', kind: 'head', slots: [], skills: [] },
  ],
  charms: [{ id: 30, name: 'Amuleto', skills: [[3, 1]] }],
  decorations: [
    { id: 40, name: 'Joia Fogo', kind: 'weapon', slot: 2, skills: [[1, 1]] },
    { id: 41, name: 'Joia Crítica', kind: 'weapon', slot: 1, skills: [[4, 1]] },
  ],
  monsters: [],
};

const rules = (over: Partial<ReachRules> = {}): ReachRules => ({
  weapon: null,
  charm: null,
  lockedArmor: [],
  excludedArmor: new Set(),
  excludedCharms: new Set(),
  ...over,
});
const weapon = (id: number) => data.weapons.find((w) => w.id === id)!;

describe('SkillReach', () => {
  const reach = new SkillReach(data);

  it('sem arma, não julga as habilidades de arma', () => {
    expect([...reach.unreachable(rules()).keys()]).toEqual([]);
  });

  it('habilidade de arma sem encaixe compatível fica inalcançável, com o motivo', () => {
    const r = rules({ weapon: weapon(11) });
    const un = reach.unreachable(r);
    expect(un.get(1)?.message).toMatch(/Um Encaixe não tem a habilidade.*\(nv 1\).*pede encaixe nv 2/);
    expect(un.get(2)?.message).toBe('Só vem embutida em algumas armas, e Um Encaixe não tem.');
    expect(un.has(4)).toBe(false);
    expect(reach.unreachable(rules({ weapon: weapon(10) })).get(4)?.message).toMatch(/nem encaixes/);
  });

  it('soma arma e gemas e avisa nível exigido acima do alcance', () => {
    const r = rules({ weapon: weapon(12) });
    expect(reach.limits(r).get(1)).toMatchObject({ weapon: 1, weaponDecos: 1, max: 2 });
    const w = reach.check(r, [{ id: 1, minLevel: 3 }]);
    expect(w.get(1)).toMatchObject({ kind: 'level', max: 2 });
    expect(w.get(1)?.message).toContain('arma +1, gemas de arma +1');
  });

  it('habilidades de arma disputam os mesmos encaixes, na ordem da lista', () => {
    const r = rules({ weapon: weapon(12) });
    // Fogo nv 2 exigido usa o encaixe nv 2; Olho Crítico ainda cabe no nv 1
    expect(
      reach.check(r, [
        { id: 4, minLevel: null },
        { id: 1, minLevel: 2 },
      ]).size,
    ).toBe(0);
    // Olho Crítico nv 2 exigido ocupa os dois encaixes: Fogo (sem mínimo) fica só com o nível da arma
    const w = reach.check(r, [
      { id: 1, minLevel: null },
      { id: 4, minLevel: 2 },
    ]);
    expect(w.size).toBe(0); // a arma já dá Fogo nv 1
    const w2 = reach.check(r, [
      { id: 1, minLevel: 2 },
      { id: 4, minLevel: 2 },
    ]);
    expect(w2.get(4)).toMatchObject({ kind: 'level', max: 1 });
    expect(w2.get(4)?.message).toContain('junto com Ataque de Fogo');
  });

  it('amuleto aleatório conta as habilidades e as gemas dos encaixes dele', () => {
    const custom = {
      id: -1,
      name: 'Aleatório',
      skills: [[2, 1]] as [number, number][],
      slots: [{ kind: 'weapon' as const, size: 2 }],
    };
    const r = rules({ weapon: weapon(10), customCharm: custom });
    expect(reach.limits(r).get(1)).toMatchObject({ charm: 1, max: 1 });
    expect(reach.unreachable(r).has(1)).toBe(false);
    expect(reach.unreachable(r).has(2)).toBe(false);
    expect(reach.unreachable(rules({ ...r, excludedCharms: new Set([-1]) })).has(1)).toBe(true);
  });

  it('peças travadas e amuleto fixo podem cortar as fontes de armadura', () => {
    const blocked = rules({ lockedArmor: [21], charm: { id: 31, name: 'Outro', skills: [] } });
    expect(reach.unreachable(blocked).get(3)?.message).toBe(
      'Habilidade de armadura: só vem de armaduras e amuletos, e as peças travadas e o amuleto fixo (Outro) não deixam nenhuma fonte livre.',
    );
    expect(reach.limits(rules()).get(3)?.max).toBe(2);
    expect(reach.check(rules({ excludedCharms: new Set([30]) }), [{ id: 3, minLevel: 2 }]).get(3)?.kind).toBe('level');
  });
});

describe('SkillReach com bônus de conjunto e de grupo', () => {
  const bonus = (id: number, name: string, kind: 'set' | 'group', pieces: number[]): Skill => ({
    ...skill(id, name, kind, pieces.length),
    levels: pieces.map((n, i) => ({ level: i + 1, description: '', pieces: n })),
  });
  const kinds = ['head', 'chest', 'arms', 'waist', 'legs'] as const;
  // Uma peça de cada tipo com o conjunto (5) e o grupo (6), e uma peça comum de cada tipo
  const setData: GameData = {
    ...data,
    skills: [bonus(5, 'Força de Teste', 'set', [2, 4]), bonus(6, 'Pelica de Teste', 'group', [3])],
    armor: kinds.flatMap((kind, i) => [
      {
        id: 100 + i,
        name: `Peça ${kind}`,
        kind,
        slots: [],
        skills: [
          [5, 1],
          [6, 1],
        ] as [number, number][],
      },
      { id: 200 + i, name: `Comum ${kind}`, kind, slots: [], skills: [] },
    ]),
    charms: [],
    decorations: [],
    monsters: [],
  };
  const reach = new SkillReach(setData);
  /** Exclui as peças do conjunto além das `n` primeiras. */
  const withPieces = (n: number) => rules({ excludedArmor: new Set(kinds.slice(n).map((_, i) => 100 + n + i)) });

  it('o nível vem das peças, não da soma: 1, 2 e 4 peças', () => {
    expect(reach.limits(rules()).get(5)).toMatchObject({ armor: 5, max: 2 });
    expect(reach.limits(rules()).get(6)).toMatchObject({ armor: 5, max: 1 });
    expect(reach.limits(withPieces(4)).get(5)).toMatchObject({ armor: 4, max: 2 });
    expect(reach.limits(withPieces(3)).get(5)).toMatchObject({ armor: 3, max: 1 });
    expect(reach.limits(withPieces(3)).get(6)).toMatchObject({ armor: 3, max: 1 });
    expect(reach.limits(withPieces(2)).get(5)).toMatchObject({ armor: 2, max: 1 });
    expect(reach.limits(withPieces(2)).get(6)).toMatchObject({ armor: 2, max: 0 });
    expect(reach.limits(withPieces(1)).get(5)).toMatchObject({ armor: 1, max: 0 });
  });

  it('avisa quando as peças livres não bastam', () => {
    expect(reach.check(withPieces(4), [{ id: 5, minLevel: 2 }]).size).toBe(0);
    const level = reach.check(withPieces(3), [{ id: 5, minLevel: 2 }]).get(5);
    expect(level).toMatchObject({ kind: 'level', max: 1 });
    expect(level?.message).toContain('exige 4 peças, mas só 3 peças do conjunto cabem na build');

    expect(reach.unreachable(withPieces(2)).get(6)?.message).toBe(
      'Bônus de grupo: o nível 1 pede 3 peças, e as peças excluídas só deixam 2 peças livres.',
    );
    expect(reach.unreachable(withPieces(2)).has(5)).toBe(false);
    expect(reach.check(withPieces(1), [{ id: 5, minLevel: null }]).get(5)).toMatchObject({ kind: 'none', max: 0 });

    // Peças comuns travadas em quatro tipos: sobra uma peça do conjunto
    const locked = rules({ lockedArmor: [200, 201, 202, 203] });
    expect(reach.unreachable(locked).get(5)?.message).toBe(
      'Bônus de conjunto: o nível 1 pede 2 peças, e as peças travadas só deixam 1 peça livre.',
    );
    expect(reach.limits(rules({ lockedArmor: [200] })).get(5)?.max).toBe(2);
  });
});

describe('SkillReach com os dados reais', () => {
  const real: GameData = JSON.parse(readFileSync(new URL('../../public/data/gamedata.json', import.meta.url), 'utf8'));
  let highs: Highs;
  beforeAll(async () => {
    highs = await loadHighs();
  });

  it('nunca avisa de algo que o otimizador consegue', () => {
    const reach = new SkillReach(real);
    const optimizer = new BuildOptimizer(real);
    const weaponSkills = real.skills.filter((s) => s.kind === 'weapon').map((s) => s.id);
    const weapons = [
      real.weapons.find((w) => w.slots.length === 0)!,
      real.weapons.find((w) => w.slots.join() === '1')!,
      real.weapons.find((w) => w.slots.length === 3 && w.rarity === 8)!,
    ];
    let warned = 0;
    for (const [i, w] of weapons.entries()) {
      const targets = weaponSkills.slice(i * 4, i * 4 + 4).map((id) => ({ id, minLevel: null }));
      const warnings = reach.check(rules({ weapon: w }), targets);
      const result = optimizer.optimize(highs, { weaponId: w.id, charmId: null, targets });
      for (const [id, warn] of warnings) {
        warned++;
        const got = result.skills.find((s) => s.id === id)?.level ?? 0;
        expect(got, `${w.name}: ${warn.message}`).toBeLessThanOrEqual(warn.max);
      }
    }
    expect(warned).toBeGreaterThan(0);
  }, 60_000);

  it('o limite dos bônus de conjunto e de grupo bate com o otimizador', () => {
    const reach = new SkillReach(real);
    const optimizer = new BuildOptimizer(real);
    const weapon = real.weapons.find((w) => w.rarity === 8)!;
    for (const kind of ['set', 'group'] as const) {
      const s = real.skills.find((x) => x.kind === kind)!;
      const carriers = real.armor.filter((a) => a.skills.some(([sid]) => sid === s.id));
      for (const n of [1, 2, 4, 5]) {
        // Mantém as peças do bônus em `n` tipos de armadura
        const keptKinds = [...new Set(carriers.map((a) => a.kind))].slice(0, n);
        const excluded = carriers.filter((a) => !keptKinds.includes(a.kind)).map((a) => a.id);
        const r = rules({ weapon, excludedArmor: new Set(excluded) });
        const max = reach.limits(r).get(s.id)?.max ?? 0;
        const result = optimizer.optimize(highs, {
          weaponId: weapon.id,
          charmId: null,
          targets: [{ id: s.id, minLevel: null }],
          excludedArmor: excluded,
        });
        expect(result.skills.find((x) => x.id === s.id)?.level ?? 0, `${s.name} com ${n} peça(s)`).toBe(max);
      }
    }
  }, 60_000);
});
