import { readFileSync } from 'node:fs';
import loadHighs, { type Highs } from 'highs';
import { beforeAll, describe, expect, it } from 'vitest';
import { levelFromPieces, pieceThresholds } from '../../src/lib/bonus.ts';
import { assignDecosAcrossPieces, assignDecosToSlots, BuildOptimizer } from '../../src/lib/optimizer.ts';
import type { Charm, Decoration, GameData, OptimizeRequest, OptimizeResult } from '../../src/lib/types.ts';

const data: GameData = JSON.parse(readFileSync(new URL('../../public/data/gamedata.json', import.meta.url), 'utf8'));
const parity: { cases: (OptimizeRequest & { expected: number[] | null })[] } = JSON.parse(
  readFileSync(new URL('../fixtures/python-parity.json', import.meta.url), 'utf8'),
);

let highs: Highs;
let optimizer: BuildOptimizer;

beforeAll(async () => {
  highs = await loadHighs();
  optimizer = new BuildOptimizer(data);
});

const armorById = new Map(data.armor.map((a) => [a.id, a]));
const skillById = new Map(data.skills.map((s) => [s.id, s]));
const decoById = new Map(data.decorations.map((d) => [d.id, d]));
const rarity8Weapon = data.weapons.find((w) => w.rarity === 8 && w.slots.length === 3)!;
// Reforço de Ataque, Exploração de Fraqueza, Reforço Crítico, Olho Crítico, Ataque de Fogo
const damageTargets = [72, 57, 22, 3, 50].map((id) => ({ id, minLevel: null }));

const targetLevels = (r: OptimizeResult, req: OptimizeRequest) =>
  req.targets.map((t) => r.skills.find((s) => s.id === t.id)?.level ?? 0);

/** Invariantes que toda build devolvida precisa respeitar. */
function expectValidBuild(r: OptimizeResult) {
  expect(r.armor.map((a) => a.kind)).toEqual(['head', 'chest', 'arms', 'waist', 'legs']);

  for (const equip of [r.weapon, ...r.armor]) {
    for (const slot of equip.slots) {
      if (slot.decoration) expect(slot.decoration.slot).toBeLessThanOrEqual(slot.slotSize);
    }
  }
  for (const s of r.weapon.slots) if (s.decoration) expect(decoById.get(s.decoration.id)!.kind).toBe('weapon');
  for (const a of r.armor)
    for (const s of a.slots) if (s.decoration) expect(decoById.get(s.decoration.id)!.kind).toBe('armor');

  for (const s of r.skills) {
    const raw = s.sources.reduce((acc, src) => acc + src.level, 0);
    expect(s.rawLevel).toBe(raw);
    const thresholds = pieceThresholds(skillById.get(s.id));
    if (thresholds) {
      // Bônus de conjunto/grupo: o nível vem do número de peças, nunca da soma direta
      expect(s.level).toBe(levelFromPieces(thresholds, raw));
      expect(s.overflow).toBe(0);
      if (!s.isTarget) expect(raw).toBeGreaterThanOrEqual(thresholds[0]);
    } else {
      expect(s.level).toBe(Math.min(raw, s.maxLevel));
      expect(s.overflow).toBe(Math.max(0, raw - s.maxLevel));
    }
  }
}

// O otimizador Python somava as peças dos bônus de conjunto e de grupo como níveis. Nos casos que
// pedem um bônus, só valem os alvos acima do primeiro bônus da lista, e só se nenhum bônus tiver
// nível mínimo: a prioridade lexicográfica garante que esses níveis não mudam. Os casos sem solução
// continuam valendo inteiros, porque exigir as peças só restringe o modelo.
const isBonus = (id: number) => pieceThresholds(skillById.get(id)) !== null;
const parityCases = parity.cases.flatMap((c, i) => {
  const first = c.targets.findIndex((t) => isBonus(t.id));
  if (c.expected === null || first < 0) return [[i, c, c.targets.length] as const];
  if (first === 0 || c.targets.some((t) => isBonus(t.id) && t.minLevel != null)) return [];
  return [[i, c, first] as const];
});

describe('paridade com o otimizador Python original', () => {
  it('ainda compara a maior parte dos casos', () => expect(parityCases.length).toBe(16));

  it.each(parityCases)('caso %i', (_, c, compared) => {
    if (c.expected === null) {
      expect(() => optimizer.optimize(highs, c)).toThrow(/Não foi possível/);
      return;
    }
    const r = optimizer.optimize(highs, c);
    expect(targetLevels(r, c).slice(0, compared)).toEqual(c.expected.slice(0, compared));
    expectValidBuild(r);
  });
});

describe('restrições', () => {
  const base: OptimizeRequest = { weaponId: rarity8Weapon.id, charmId: null, targets: damageTargets };

  it('respeita o nível mínimo exigido', () => {
    const req = { ...base, targets: base.targets.map((t, i) => (i === 3 ? { ...t, minLevel: 3 } : t)) };
    const r = optimizer.optimize(highs, req);
    expect(r.skills.find((s) => s.id === 3)!.level).toBeGreaterThanOrEqual(3);
    expectValidBuild(r);
  });

  it('não usa peças excluídas', () => {
    const first = optimizer.optimize(highs, base);
    const excluded = first.armor.map((a) => a.id);
    const r = optimizer.optimize(highs, { ...base, excludedArmor: excluded });
    for (const a of r.armor) expect(excluded).not.toContain(a.id);
    expectValidBuild(r);
  });

  it('usa as peças travadas', () => {
    const head = data.armor.find((a) => a.kind === 'head' && a.slots.length === 0)!;
    const legs = data.armor.find((a) => a.kind === 'legs' && a.slots.length === 0)!;
    const r = optimizer.optimize(highs, { ...base, lockedArmor: [head.id, legs.id] });
    expect(r.armor.map((a) => a.id)).toEqual(expect.arrayContaining([head.id, legs.id]));
    expectValidBuild(r);
  });

  it('recusa duas peças travadas do mesmo tipo', () => {
    const heads = data.armor.filter((a) => a.kind === 'head').slice(0, 2);
    expect(() => optimizer.optimize(highs, { ...base, lockedArmor: heads.map((a) => a.id) })).toThrow(
      /uma peça de cada tipo/,
    );
  });

  it('não escolhe amuletos excluídos e usa o amuleto fixo', () => {
    // Oniguiri (158) só existe em amuleto: o otimizador precisa escolher um
    const req = { ...base, targets: [{ id: 158, minLevel: null }] };
    const chosen = optimizer.optimize(highs, req).charm;
    expect(chosen?.skills.some((s) => s.name === 'Oniguiri')).toBe(true);

    const without = optimizer.optimize(highs, { ...req, excludedCharms: [chosen!.id] });
    expect(without.charm?.id).not.toBe(chosen!.id);

    const other = data.charms.find((c) => c.id !== chosen!.id)!;
    const fixed = optimizer.optimize(highs, { ...req, charmId: other.id });
    expect(fixed.charm?.id).toBe(other.id);
  });

  it('valida a entrada', () => {
    expect(() => optimizer.optimize(highs, { ...base, targets: [] })).toThrow(/pelo menos uma/);
    expect(() => optimizer.optimize(highs, { ...base, weaponId: -1 })).toThrow(/não foi encontrada/);
    expect(() => optimizer.optimize(highs, { ...base, charmId: -1 })).toThrow(/Amuleto/);
  });
});

describe('amuleto aleatório', () => {
  const base: OptimizeRequest = { weaponId: rarity8Weapon.id, charmId: null, targets: damageTargets };
  const custom: Charm = {
    id: -1,
    name: 'Amuleto aleatório',
    skills: [[158, 1]],
    slots: [
      { kind: 'weapon', size: 3 },
      { kind: 'armor', size: 3 },
      { kind: 'armor', size: 2 },
    ],
  };
  const allGameCharms = data.charms.map((c) => c.id);

  it('fixado, usa as habilidades e encaixes dele, com gemas do tipo certo', () => {
    const plain = optimizer.optimize(highs, base);
    const r = optimizer.optimize(highs, { ...base, customCharm: custom, charmId: -1 });
    expect(r.charm?.id).toBe(-1);
    expect(r.charm!.slots.map((s) => [s.kind, s.slotSize])).toEqual([
      ['weapon', 3],
      ['armor', 3],
      ['armor', 2],
    ]);
    for (const s of r.charm!.slots) {
      if (!s.decoration) continue;
      expect(decoById.get(s.decoration.id)!.kind).toBe(s.kind);
      expect(s.decoration.slot).toBeLessThanOrEqual(s.slotSize);
    }
    expect(r.skills.some((s) => s.sources.some((src) => src.source.startsWith('Gema no Amuleto')))).toBe(true);
    expect(r.skills.find((s) => s.id === 158)?.level).toBe(1);
    // Três encaixes a mais nunca pioram as prioridades
    const levels = targetLevels(r, base);
    const before = targetLevels(plain, base);
    const firstDiff = levels.findIndex((lv, i) => lv !== before[i]);
    if (firstDiff >= 0) expect(levels[firstDiff]).toBeGreaterThan(before[firstDiff]);
    expectValidBuild(r);
  });

  it('entra como candidato, e excluído sai da disputa', () => {
    // Sem os amuletos do jogo, só o aleatório dá Oniguiri
    const req = { ...base, targets: [{ id: 158, minLevel: 1 }], excludedCharms: allGameCharms, customCharm: custom };
    expect(optimizer.optimize(highs, req).charm?.id).toBe(-1);
    expect(() => optimizer.optimize(highs, { ...req, excludedCharms: [...allGameCharms, -1] })).toThrow(
      /Não foi possível/,
    );
  });

  it('a partida a quente reconstrói as gemas do amuleto', () => {
    const req = { ...base, customCharm: custom, charmId: -1 };
    const r = optimizer.optimize(highs, req);
    const enc = optimizer.encode(r, req);
    expect(optimizer.decode(req, (n) => enc.get(n) ?? 0, 'x', 0).charm).toEqual(r.charm);
  });
});

describe('bônus de conjunto e de grupo', () => {
  const base = { weaponId: rarity8Weapon.id, charmId: null };
  const bonus = (kind: 'set' | 'group') =>
    data.skills.find(
      (s) => s.kind === kind && data.armor.filter((a) => a.skills.some(([id]) => id === s.id)).length >= 5,
    )!;
  const setSkill = bonus('set');
  const groupSkill = bonus('group');
  const carriers = (id: number) => data.armor.filter((a) => a.skills.some(([sid]) => sid === id));
  /** Exclui todas as peças com o bônus, menos uma em cada um de `count` tipos. */
  const keepPieces = (id: number, count: number) => {
    const kept = new Map<string, number>();
    for (const a of carriers(id)) if (!kept.has(a.kind) && kept.size < count) kept.set(a.kind, a.id);
    const keep = new Set(kept.values());
    return carriers(id)
      .filter((a) => !keep.has(a.id))
      .map((a) => a.id);
  };
  const piecesOf = (r: OptimizeResult, id: number) =>
    r.armor.filter((a) => armorById.get(a.id)!.skills.some(([sid]) => sid === id)).length;

  it('os dados trazem os limiares de peças', () => {
    expect(pieceThresholds(setSkill)).toEqual([2, 4]);
    expect(pieceThresholds(groupSkill)).toEqual([3]);
    expect(pieceThresholds(skillById.get(3))).toBeNull();
    expect([0, 1, 2, 3, 4, 5].map((n) => levelFromPieces([2, 4], n))).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it('conjunto pedido traz 4 peças para o nível 2', () => {
    const req = { ...base, targets: [{ id: setSkill.id, minLevel: null }] };
    const r = optimizer.optimize(highs, req);
    expect(piecesOf(r, setSkill.id)).toBeGreaterThanOrEqual(4);
    expect(r.skills.find((s) => s.id === setSkill.id)).toMatchObject({ level: 2, status: 'target_acquired' });
    expectValidBuild(r);
  });

  it('com 2 peças possíveis, o conjunto fica no nível 1', () => {
    const req = { ...base, targets: [{ id: setSkill.id, minLevel: null }], excludedArmor: keepPieces(setSkill.id, 2) };
    const r = optimizer.optimize(highs, req);
    expect(r.skills.find((s) => s.id === setSkill.id)).toMatchObject({ level: 1, rawLevel: 2 });
    expectValidBuild(r);
    expect(() => optimizer.optimize(highs, { ...req, targets: [{ id: setSkill.id, minLevel: 2 }] })).toThrow(
      /Não foi possível/,
    );
  });

  it('uma peça só não ativa o conjunto', () => {
    const req = { ...base, targets: [{ id: setSkill.id, minLevel: null }], excludedArmor: keepPieces(setSkill.id, 1) };
    const r = optimizer.optimize(highs, req);
    expect(r.skills.find((s) => s.id === setSkill.id)).toMatchObject({ level: 0, status: 'target_unacquired' });
    expectValidBuild(r);
    expect(() => optimizer.optimize(highs, { ...req, targets: [{ id: setSkill.id, minLevel: 1 }] })).toThrow(
      /Não foi possível/,
    );
  });

  it('grupo pede 3 peças', () => {
    const req = { ...base, targets: [{ id: groupSkill.id, minLevel: 1 }] };
    const r = optimizer.optimize(highs, req);
    expect(piecesOf(r, groupSkill.id)).toBeGreaterThanOrEqual(3);
    expect(r.skills.find((s) => s.id === groupSkill.id)?.level).toBe(1);
    expectValidBuild(r);

    const two = { ...req, excludedArmor: keepPieces(groupSkill.id, 2) };
    expect(() => optimizer.optimize(highs, two)).toThrow(/Não foi possível/);
    const lone = optimizer.optimize(highs, { ...two, targets: [{ id: groupSkill.id, minLevel: null }] });
    expect(lone.skills.find((s) => s.id === groupSkill.id)?.level).toBe(0);
    expectValidBuild(lone);
  });

  it('o resumo não mostra bônus de outros conjuntos com uma peça só', () => {
    const r = optimizer.optimize(highs, { ...base, targets: damageTargets });
    expectValidBuild(r);
    const bonuses = data.skills.filter((s) => pieceThresholds(s));
    const worn = bonuses.filter((s) => piecesOf(r, s.id) > 0);
    expect(worn.length).toBeGreaterThan(0);
    for (const s of worn) {
      const active = levelFromPieces(pieceThresholds(s)!, piecesOf(r, s.id)) > 0;
      expect(
        r.skills.some((x) => x.id === s.id),
        `${s.name}: ${piecesOf(r, s.id)} peça(s)`,
      ).toBe(active);
    }
  });
});

describe('modelo LP', () => {
  it('gera um modelo com as seções esperadas', () => {
    const lp = optimizer.buildModel({ weaponId: rarity8Weapon.id, charmId: null, targets: damageTargets });
    for (const section of ['Maximize', 'Subject To', 'Bounds', 'Binary', 'General', 'End']) {
      expect(lp).toContain(section);
    }
  });
});

describe('distribuição das gemas nos encaixes', () => {
  const deco = (id: number, slot: number): Decoration => ({ id, name: `G${id}`, kind: 'armor', slot, skills: [] });

  it('usa o menor encaixe que comporta cada gema', () => {
    const slots = assignDecosToSlots([3, 1, 2], [deco(1, 1), deco(2, 2)]);
    expect(slots.map((s) => [s.slotSize, s.decoration?.id ?? null])).toEqual([
      [3, null],
      [2, 2],
      [1, 1],
    ]);
  });

  it('distribui entre as peças de armadura', () => {
    const pieces = [armorById.get(data.armor.find((a) => a.slots.length === 3)!.id)!];
    const result = assignDecosAcrossPieces(pieces, [deco(1, 1), deco(2, 1), deco(3, 1)]);
    const used = result.get(pieces[0].id)!.filter((s) => s.decoration).length;
    expect(used).toBe(3);
  });
});
