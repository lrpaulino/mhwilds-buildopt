// Baixa os catálogos do mhdb.io e os reduz aos campos que o app usa.
// Usado pelo script `npm run data` (Node) e pela atualização automática no navegador.
import type { GameData, Hitzones, Monster, Skill, SkillKind, SkillPair, Weapon } from './types.ts';

export const MHDB_URL = 'https://wilds.mhdb.io';
/**
 * Monstros: arquivos do repositório de dados que alimenta o mhdb.io. A API também tem /monsters,
 * mas os nomes das partes só existem aqui (e o endpoint vive fora do ar).
 */
export const MONSTER_DATA_URL = 'https://raw.githubusercontent.com/LartTyler/mhdb-wilds-data/main/output/merged';
export const LOCALE = 'pt-BR';

/**
 * Versão do formato de `GameData`. Suba quando a transformação mudar: dados salvos
 * com um formato antigo são descartados e baixados de novo.
 */
export const DATA_SCHEMA = 4;

/** Pontos de fio que cada nível de Artesanato acrescenta. */
export const HANDICRAFT_STEP = 10;

/** Cores do fio, da pior para a melhor. */
export const SHARPNESS_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'white', 'purple'] as const;

// Formato bruto da API, só com o que é lido aqui
interface RawSkillRef {
  skill?: { id: number } | null;
  level: number;
}
interface RawSkill {
  id: number;
  name: string;
  kind?: string;
  description?: string | null;
  icon?: { kind?: string };
  ranks?: { level: number; name?: string | null; description?: string | null; setPiecesRequired?: number | null }[];
}
interface RawWeapon {
  id: number;
  name: string;
  kind?: string;
  rarity?: number;
  damage?: { display?: number };
  affinity?: number;
  specials?: {
    element?: string;
    status?: string;
    kind: string;
    damage?: { display?: number };
    hidden?: boolean;
  }[];
  slots?: number[];
  skills?: RawSkillRef[];
  series?: { name?: string } | null;
  sharpness?: Record<string, number> | null;
  handicraft?: number[] | null;
  shell?: string;
  shellLevel?: number;
  phial?: string | { kind: string; damage?: { display?: number } | null };
  kinsectLevel?: number;
  ammo?: { kind: string; level: number; capacity: number; rapid?: boolean }[];
  specialAmmo?: string;
  coatings?: string[];
  melody?: { songs?: { name: string }[] } | null;
}
interface RawArmor {
  id: number;
  name: string;
  kind: string;
  rank: string;
  slots?: number[];
  skills?: RawSkillRef[];
}
interface RawCharm {
  id: number;
  ranks?: { level: number; name?: string; skills?: RawSkillRef[] }[];
}
interface RawDecoration {
  id: number;
  name: string;
  kind: string;
  slot?: number;
  skills?: RawSkillRef[];
}

type Localized = Record<string, string | undefined>;
export interface RawMonster {
  game_id: number;
  species?: string;
  names: Localized;
  weaknesses?: { kind: string; element?: string; level?: number; condition?: string | null }[];
  parts?: { part: string; multipliers: Partial<Hitzones> }[];
}
export interface RawPartName {
  part: string;
  names: Localized;
}

export interface RawCatalogs {
  skills: RawSkill[];
  armor: RawArmor[];
  weapons: RawWeapon[];
  charms: RawCharm[];
  decorations: RawDecoration[];
  monsters?: RawMonster[];
  partNames?: RawPartName[];
}

// Campos grandes que o app não usa ficam de fora do download (parâmetro `p` da API)
const PROJECTIONS: Partial<Record<keyof RawCatalogs, Record<string, false>>> = {
  weapons: { crafting: false, description: false },
  armor: { crafting: false, description: false, resistances: false },
};

type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

async function getJson<T>(fetchFn: FetchLike, url: string): Promise<T> {
  const resp = await fetchFn(url);
  if (!resp.ok) throw new Error(`${url}: HTTP ${resp.status}`);
  return (await resp.json()) as T;
}

/** Versão atual dos dados no mhdb.io (data ISO da última atualização). */
export async function fetchVersion(fetchFn: FetchLike = fetch): Promise<string> {
  const { version } = await getJson<{ version: string }>(fetchFn, `${MHDB_URL}/version`);
  return version;
}

/** Baixa a versão e os cinco catálogos e devolve os dados já transformados. */
export async function downloadGameData(fetchFn: FetchLike = fetch, onFetch?: (url: string) => void): Promise<GameData> {
  const names = ['skills', 'armor', 'weapons', 'charms', 'decorations'] as const;
  const [version, ...lists] = await Promise.all([
    fetchVersion(fetchFn),
    ...names.map((name) => {
      const p = PROJECTIONS[name];
      const url = `${MHDB_URL}/${LOCALE}/${name}${p ? `?p=${encodeURIComponent(JSON.stringify(p))}` : ''}`;
      onFetch?.(url);
      return getJson<unknown[]>(fetchFn, url);
    }),
  ]);
  const [monsters, partNames] = await Promise.all(
    ['LargeMonsters', 'PartNames'].map((file) => {
      const url = `${MONSTER_DATA_URL}/${file}.json`;
      onFetch?.(url);
      return getJson<unknown[]>(fetchFn, url);
    }),
  );
  const raw = {
    ...Object.fromEntries(names.map((n, i) => [n, lists[i]])),
    monsters,
    partNames,
  } as unknown as RawCatalogs;
  return transformCatalogs(raw, version);
}

/** "2026-04-15T01:28:18+00:00" é mais novo que "2026-03-01..."? Versão ausente conta como a mais antiga. */
export function isNewerVersion(a: string | undefined, b: string | undefined): boolean {
  const ta = a ? Date.parse(a) : NaN;
  const tb = b ? Date.parse(b) : NaN;
  if (Number.isNaN(ta)) return false;
  return Number.isNaN(tb) || ta > tb;
}

/** [[skillId, level], ...] */
const skillPairs = (list: RawSkillRef[] | undefined): SkillPair[] =>
  (list ?? []).filter((s) => s.skill).map((s) => [s.skill!.id, s.level]);

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'pt-BR');

const SKILL_KINDS: SkillKind[] = ['weapon', 'armor', 'set', 'group'];

export function transformSkill(s: RawSkill): Skill {
  const ranks = [...(s.ranks ?? [])].sort((a, b) => a.level - b.level);
  return {
    id: s.id,
    name: s.name,
    description: s.description ?? '',
    iconKind: s.icon?.kind ?? 'utility',
    kind: SKILL_KINDS.includes(s.kind as SkillKind) ? (s.kind as SkillKind) : 'armor',
    maxLevel: ranks.length ? Math.max(...ranks.map((r) => r.level)) : 1,
    // O que cada nível dá (bônus de conjunto e de grupo também têm nome e número de peças)
    levels: ranks.map((r) => {
      const out: Skill['levels'][number] = { level: r.level, description: r.description ?? '' };
      if (r.name) out.name = r.name;
      if (r.setPiecesRequired) out.pieces = r.setPiecesRequired;
      return out;
    }),
  };
}

function transformWeapon(w: RawWeapon): Weapon {
  const out: Weapon = {
    id: w.id,
    name: w.name,
    kind: w.kind ?? '',
    rarity: w.rarity ?? 1,
    attack: w.damage?.display ?? 0,
    affinity: w.affinity ?? 0,
    // Elemento ou status: { type: 'fire' | 'poison' | ..., value, hidden }
    specials: (w.specials ?? []).map((s) => ({
      type: s.element ?? s.status ?? s.kind,
      value: s.damage?.display ?? 0,
      hidden: !!s.hidden,
    })),
    slots: w.slots ?? [],
    skills: skillPairs(w.skills),
  };
  if (w.series?.name) out.series = w.series.name;
  if (w.sharpness) {
    out.sharpness = SHARPNESS_COLORS.map((c) => w.sharpness?.[c] ?? 0);
    out.handicraft = w.handicraft ?? [];
  }
  if (w.shell) out.shell = { type: w.shell, level: w.shellLevel ?? 1 };
  if (w.phial) {
    out.phial =
      typeof w.phial === 'string'
        ? { type: w.phial, value: null }
        : { type: w.phial.kind, value: w.phial.damage?.display ?? null };
  }
  if (w.kinsectLevel != null) out.kinsectLevel = w.kinsectLevel;
  if (w.ammo?.length) {
    out.ammo = w.ammo.map((a) => ({ kind: a.kind, level: a.level, capacity: a.capacity, rapid: !!a.rapid }));
  }
  if (w.specialAmmo) out.specialAmmo = w.specialAmmo;
  if (w.coatings?.length) out.coatings = w.coatings;
  if (w.melody?.songs?.length) out.songs = w.melody.songs.map((s) => s.name);
  return out;
}

const HITZONE_KEYS: (keyof Hitzones)[] = ['slash', 'blunt', 'pierce', 'fire', 'water', 'thunder', 'ice', 'dragon'];
/** Partes sem nome em pt-BR nos dados. */
const PART_FALLBACK: Record<string, string> = { hide: 'Couro' };

const localized = (names: Localized, fallback: string) => names[LOCALE] ?? names.en ?? fallback;

/** Monstros com hitzones; partes repetidas (ex.: vários "couro") ganham um número. */
export function transformMonsters(monsters: RawMonster[], partNames: RawPartName[]): Monster[] {
  const partName = new Map(partNames.map((p) => [p.part, p.names]));
  return monsters
    .map((m) => {
      const parts = (m.parts ?? []).map((p) => ({
        key: p.part,
        name:
          PART_FALLBACK[p.part] && !partName.get(p.part)?.[LOCALE]
            ? PART_FALLBACK[p.part]
            : localized(partName.get(p.part) ?? {}, p.part),
        hitzones: Object.fromEntries(HITZONE_KEYS.map((k) => [k, p.multipliers[k] ?? 0])) as unknown as Hitzones,
      }));
      const count = new Map<string, number>();
      for (const p of parts) count.set(p.name, (count.get(p.name) ?? 0) + 1);
      const seen = new Map<string, number>();
      for (const p of parts) {
        if ((count.get(p.name) ?? 0) < 2) continue;
        const n = (seen.get(p.name) ?? 0) + 1;
        seen.set(p.name, n);
        p.name = `${p.name} ${n}`;
      }
      return {
        id: m.game_id,
        name: localized(m.names, String(m.game_id)),
        species: m.species ?? '',
        weaknesses: (m.weaknesses ?? [])
          .filter((w) => w.kind === 'element' && w.element && !w.condition)
          .map((w) => ({ element: w.element!, level: w.level ?? 1 })),
        parts,
      };
    })
    .filter((m) => m.parts.length > 0)
    .sort(byName);
}

/** Reduz os catálogos brutos ao formato `GameData`. */
export function transformCatalogs(raw: RawCatalogs, version: string, fetchedAt = new Date().toISOString()): GameData {
  return {
    schema: DATA_SCHEMA,
    version,
    source: `${MHDB_URL}/${LOCALE}`,
    fetchedAt,
    skills: raw.skills.map(transformSkill).sort(byName),
    weapons: raw.weapons.map(transformWeapon).sort((a, b) => a.kind.localeCompare(b.kind) || byName(a, b)),
    // Apenas armaduras de alto rank
    armor: raw.armor
      .filter((a) => a.rank === 'high')
      .map((a) => ({
        id: a.id,
        name: a.name,
        kind: a.kind as GameData['armor'][number]['kind'],
        slots: a.slots ?? [],
        skills: skillPairs(a.skills),
      })),
    // Para cada amuleto, apenas o rank mais alto
    charms: raw.charms
      .map((c) => {
        const best = c.ranks?.length ? c.ranks.reduce((a, b) => (b.level > a.level ? b : a)) : null;
        return { id: c.id, name: best?.name ?? `Charm ${c.id}`, skills: skillPairs(best?.skills) };
      })
      .sort(byName),
    decorations: raw.decorations
      .filter((d) => d.kind === 'weapon' || d.kind === 'armor')
      .map((d) => ({
        id: d.id,
        name: d.name,
        kind: d.kind as 'weapon' | 'armor',
        slot: d.slot ?? 1,
        skills: skillPairs(d.skills),
      })),
    monsters: transformMonsters(raw.monsters ?? [], raw.partNames ?? []),
  };
}

/** Fio com Artesanato no máximo: os níveis do Artesanato estendem a última cor do fio base e as seguintes. */
export function sharpnessWithHandicraft(base: number[], handicraft: number[]): number[] {
  const out = [...base];
  let top = out.length - 1;
  while (top > 0 && out[top] === 0) top--;
  handicraft.forEach((levels, i) => {
    const idx = Math.min(out.length - 1, top + i);
    out[idx] += levels * HANDICRAFT_STEP;
  });
  return out;
}
