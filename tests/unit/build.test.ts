import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { baseLevels } from '../../src/lib/baseLevels.ts';
import { BuildConfig, parseBuild, serializeBuild } from '../../src/lib/build.svelte.ts';
import type { GameData } from '../../src/lib/types.ts';

const data: GameData = JSON.parse(readFileSync(new URL('../../public/data/gamedata.json', import.meta.url), 'utf8'));

describe('hash da build', () => {
  it('ida e volta preserva tudo', () => {
    const snap = {
      weaponId: 12,
      charmId: 34,
      targets: [
        { id: 72, minLevel: null },
        { id: 57, minLevel: 3 },
      ],
      lockedArmor: [101],
      excludedArmor: [7, 8],
      excludedCharms: [9],
    };
    const hash = serializeBuild(snap);
    expect(hash).toBe('w=12&c=34&s=72,57:3&l=101&x=7,8&xc=9');
    expect(parseBuild(`#${hash}`)).toEqual(snap);
  });

  it('hash vazio ou inválido vira build vazia', () => {
    const empty = {
      weaponId: null,
      charmId: null,
      targets: [],
      lockedArmor: [],
      excludedArmor: [],
      excludedCharms: [],
    };
    expect(parseBuild('')).toEqual(empty);
    expect(parseBuild('#w=abc&s=,x,-1&l=foo')).toEqual(empty);
  });

  it('ignora habilidades repetidas e aceita ":" codificado', () => {
    expect(parseBuild('s=72%3A2,72,57').targets).toEqual([
      { id: 72, minLevel: 2 },
      { id: 57, minLevel: null },
    ]);
  });
});

describe('BuildConfig', () => {
  it('load descarta ids inexistentes e trava uma peça por tipo', () => {
    const [head1, head2] = data.armor.filter((a) => a.kind === 'head');
    const b = new BuildConfig();
    b.load(
      {
        weaponId: data.weapons[0].id,
        charmId: 999999,
        targets: [
          { id: 72, minLevel: 99 },
          { id: 999999, minLevel: null },
        ],
        lockedArmor: [head1.id, head2.id],
        excludedArmor: [999999],
        excludedCharms: [],
      },
      data,
    );
    expect(b.weaponId).toBe(data.weapons[0].id);
    expect(b.charmId).toBeNull();
    expect(b.targets).toEqual([{ id: 72, minLevel: data.skills.find((s) => s.id === 72)!.maxLevel }]);
    expect([...b.lockedArmor.values()]).toEqual([head2.id]);
    expect(b.excludedArmor.size).toBe(0);
  });

  it('toRequest pede arma e habilidades', () => {
    const b = new BuildConfig();
    expect(typeof b.toRequest()).toBe('string');
    b.weaponId = data.weapons[0].id;
    expect(typeof b.toRequest()).toBe('string');
    b.addSkills([72, 72, 57]);
    const req = b.toRequest();
    expect(req).toMatchObject({ weaponId: data.weapons[0].id, targets: [{ id: 72 }, { id: 57 }] });
  });

  it('travar e excluir são mutuamente exclusivos', () => {
    const b = new BuildConfig();
    b.excludeArmor(5, 'head');
    b.toggleLock(5, 'head');
    expect(b.excludedArmor.has(5)).toBe(false);
    expect(b.lockedArmor.get('head')).toBe(5);
    b.excludeArmor(5, 'head');
    expect(b.lockedArmor.has('head')).toBe(false);
    b.fixCharm(3);
    b.excludeCharm(3);
    expect(b.charmId).toBeNull();
  });
});

describe('baseLevels', () => {
  it('soma arma e amuleto por habilidade', () => {
    const m = baseLevels(
      [
        [1, 2],
        [2, 1],
      ],
      [[1, 1]],
    );
    expect(m.get(1)).toEqual({ weapon: 2, charm: 1 });
    expect(m.get(2)).toEqual({ weapon: 1, charm: 0 });
    expect(m.has(3)).toBe(false);
  });
});
