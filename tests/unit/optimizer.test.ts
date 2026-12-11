import { readFileSync } from 'node:fs';
import loadHighs, { type Highs } from 'highs';
import { beforeAll, describe, expect, it } from 'vitest';
import { assignDecosAcrossPieces, assignDecosToSlots, BuildOptimizer } from '../../src/lib/optimizer.ts';
import type { Decoration, GameData, OptimizeRequest, OptimizeResult } from '../../src/lib/types.ts';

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
    expect(s.level).toBe(Math.min(raw, s.maxLevel));
    expect(s.overflow).toBe(Math.max(0, raw - s.maxLevel));
  }
}

describe('paridade com o otimizador Python original', () => {
  it.each(parity.cases.map((c, i) => [i, c] as const))('caso %i', (_, c) => {
    if (c.expected === null) {
      expect(() => optimizer.optimize(highs, c)).toThrow(/Não foi possível/);
      return;
    }
    const r = optimizer.optimize(highs, c);
    expect(targetLevels(r, c)).toEqual(c.expected);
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
