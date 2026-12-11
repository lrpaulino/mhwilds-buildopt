import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { updateGameData } from '../../src/lib/dataStore.ts';
import {
  DATA_SCHEMA,
  isNewerVersion,
  sharpnessWithHandicraft,
  transformCatalogs,
  type RawCatalogs,
} from '../../src/lib/gamedata.ts';
import type { GameData } from '../../src/lib/types.ts';

const bundled: GameData = JSON.parse(readFileSync('public/data/gamedata.json', 'utf8'));

const raw: RawCatalogs = {
  skills: [
    {
      id: 1,
      name: 'Foco',
      kind: 'weapon',
      description: 'Carga',
      icon: { kind: 'offense' },
      ranks: [{ level: 3, description: 'Carga +30%' }, { level: 1 }],
    },
    {
      id: 2,
      name: 'Vontade',
      kind: 'set',
      description: null,
      ranks: [{ level: 1, name: 'Fôlego Extra I', description: 'Mais vigor', setPiecesRequired: 2 }],
    },
  ],
  armor: [
    { id: 10, name: 'Elmo', kind: 'head', rank: 'high', slots: [1], skills: [{ skill: { id: 1 }, level: 1 }] },
    { id: 11, name: 'Elmo baixo', kind: 'head', rank: 'low' },
  ],
  weapons: [
    {
      id: 5,
      name: 'Lança Teste',
      kind: 'gunlance',
      rarity: 8,
      damage: { display: 900 },
      affinity: -10,
      specials: [{ element: 'fire', kind: 'element', damage: { display: 300 }, hidden: true }],
      slots: [3],
      skills: [
        { skill: { id: 1 }, level: 2 },
        { skill: null, level: 1 },
      ],
      series: { name: 'Árvore X' },
      sharpness: { red: 50, orange: 50, yellow: 50, green: 50, blue: 50, white: 0, purple: 0 },
      handicraft: [2, 3],
      shell: 'wide',
      shellLevel: 3,
    },
  ],
  charms: [
    {
      id: 7,
      ranks: [
        { level: 1, name: 'Amuleto I' },
        { level: 2, name: 'Amuleto II', skills: [] },
      ],
    },
  ],
  decorations: [
    { id: 3, name: 'Joia', kind: 'armor', slot: 2 },
    { id: 4, name: 'Outra', kind: 'other' },
  ],
};

describe('transformCatalogs', () => {
  const data = transformCatalogs(raw, '2026-04-15T01:28:18+00:00', 'agora');

  it('guarda versão e formato', () => {
    expect(data).toMatchObject({ schema: DATA_SCHEMA, version: '2026-04-15T01:28:18+00:00', fetchedAt: 'agora' });
  });

  it('reduz as armas e mantém fio e detalhes do tipo', () => {
    expect(data.weapons[0]).toEqual({
      id: 5,
      name: 'Lança Teste',
      kind: 'gunlance',
      rarity: 8,
      attack: 900,
      affinity: -10,
      specials: [{ type: 'fire', value: 300, hidden: true }],
      slots: [3],
      skills: [[1, 2]],
      series: 'Árvore X',
      sharpness: [50, 50, 50, 50, 50, 0, 0],
      handicraft: [2, 3],
      shell: { type: 'wide', level: 3 },
    });
  });

  it('filtra armaduras de alto rank, pega o rank mais alto do amuleto e só gemas de arma/armadura', () => {
    expect(data.armor.map((a) => a.id)).toEqual([10]);
    expect(data.charms).toEqual([{ id: 7, name: 'Amuleto II', skills: [] }]);
    expect(data.decorations.map((d) => d.id)).toEqual([3]);
    expect(data.skills[0].maxLevel).toBe(3);
  });

  it('guarda o tipo da habilidade e o efeito de cada nível', () => {
    expect(data.skills[0]).toMatchObject({
      kind: 'weapon',
      levels: [
        { level: 1, description: '' },
        { level: 3, description: 'Carga +30%' },
      ],
    });
    expect(data.skills[1]).toMatchObject({
      kind: 'set',
      description: '',
      levels: [{ level: 1, name: 'Fôlego Extra I', description: 'Mais vigor', pieces: 2 }],
    });
  });

  it('o arquivo do build segue o formato atual', () => {
    expect(bundled.schema).toBe(DATA_SCHEMA);
    expect(Date.parse(bundled.version)).not.toBeNaN();
    expect(bundled.weapons.find((w) => w.kind === 'great-sword')?.sharpness).toHaveLength(7);
  });
});

describe('isNewerVersion', () => {
  it('compara datas e trata versão ausente como a mais antiga', () => {
    expect(isNewerVersion('2026-05-01T00:00:00Z', '2026-04-15T01:28:18+00:00')).toBe(true);
    expect(isNewerVersion('2026-04-15T01:28:18+00:00', '2026-04-15T01:28:18+00:00')).toBe(false);
    expect(isNewerVersion('2026-01-01T00:00:00Z', undefined)).toBe(true);
    expect(isNewerVersion(undefined, '2026-01-01T00:00:00Z')).toBe(false);
  });
});

describe('sharpnessWithHandicraft', () => {
  it('estende a última cor e as seguintes, 10 pontos por nível', () => {
    expect(sharpnessWithHandicraft([50, 50, 50, 50, 50, 0, 0], [2, 3])).toEqual([50, 50, 50, 50, 70, 30, 0]);
    expect(sharpnessWithHandicraft([40, 80, 30, 120, 40, 40, 0], [5])).toEqual([40, 80, 30, 120, 40, 90, 0]);
    expect(sharpnessWithHandicraft([10, 0, 0, 0, 0, 0, 0], [])).toEqual([10, 0, 0, 0, 0, 0, 0]);
  });
});

describe('updateGameData', () => {
  afterEach(() => vi.unstubAllGlobals());

  const respond = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });

  it('não baixa nada quando a versão do mhdb.io é a mesma', async () => {
    const fetchMock = vi.fn(() => respond({ version: bundled.version }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await updateGameData(bundled)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('baixa e transforma quando há versão nova (mesmo sem IndexedDB)', async () => {
    const newer = '2099-01-01T00:00:00+00:00';
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith('/version')) return respond({ version: newer });
      const name = new URL(url).pathname.split('/').pop() as keyof RawCatalogs;
      return respond(raw[name]);
    });
    vi.stubGlobal('fetch', fetchMock);
    const fresh = await updateGameData(bundled);
    expect(fresh?.version).toBe(newer);
    expect(fresh?.weapons[0].name).toBe('Lança Teste');
    // Armas e armaduras vêm sem os campos grandes (crafting, descrição)
    const weaponUrl = fetchMock.mock.calls.map(([u]) => u).find((u) => u.includes('/weapons'));
    expect(decodeURIComponent(weaponUrl ?? '')).toContain('"crafting":false');
  });
});
