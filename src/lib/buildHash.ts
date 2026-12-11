// (De)serialização da build para o hash da URL e validação contra os dados do jogo.
import type { GameData, TargetSkill } from './types.ts';

/** Formato do hash: #w=12&c=34&s=72,57:3,22&l=101,205&x=7,8&xc=9 */
export interface BuildSnapshot {
  weaponId: number | null;
  charmId: number | null;
  targets: TargetSkill[];
  lockedArmor: number[];
  excludedArmor: number[];
  excludedCharms: number[];
}

const ids = (v: string | null) =>
  (v ?? '')
    .split(',')
    .map((s) => Number.parseInt(s, 10))
    .filter((n) => Number.isInteger(n) && n >= 0);

const id = (v: string | null) => {
  const n = v == null ? Number.NaN : Number.parseInt(v, 10);
  return Number.isInteger(n) && n >= 0 ? n : null;
};

export function serializeBuild(b: BuildSnapshot): string {
  const parts: string[] = [];
  if (b.weaponId != null) parts.push(`w=${b.weaponId}`);
  if (b.charmId != null) parts.push(`c=${b.charmId}`);
  if (b.targets.length > 0)
    parts.push(`s=${b.targets.map((t) => (t.minLevel ? `${t.id}:${t.minLevel}` : `${t.id}`)).join(',')}`);
  if (b.lockedArmor.length > 0) parts.push(`l=${b.lockedArmor.join(',')}`);
  if (b.excludedArmor.length > 0) parts.push(`x=${b.excludedArmor.join(',')}`);
  if (b.excludedCharms.length > 0) parts.push(`xc=${b.excludedCharms.join(',')}`);
  return parts.join('&');
}

/** Lê o hash sem validar contra os dados do jogo (ver BuildConfig.load). */
export function parseBuild(hash: string): BuildSnapshot {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const targets: TargetSkill[] = [];
  for (const entry of (p.get('s') ?? '').split(',')) {
    const [sid, lv] = entry.split(':').map((s) => Number.parseInt(s, 10));
    if (!Number.isInteger(sid) || sid < 0 || targets.some((t) => t.id === sid)) continue;
    targets.push({ id: sid, minLevel: Number.isInteger(lv) && lv > 0 ? lv : null });
  }
  return {
    weaponId: id(p.get('w')),
    charmId: id(p.get('c')),
    targets,
    lockedArmor: ids(p.get('l')),
    excludedArmor: ids(p.get('x')),
    excludedCharms: ids(p.get('xc')),
  };
}

/**
 * Descarta ids que não existem nos dados, limita o nível mínimo ao máximo da habilidade
 * e mantém só uma peça travada por tipo (a última).
 */
export function sanitizeBuild(
  snap: BuildSnapshot,
  data: GameData,
): BuildSnapshot & { lockedByKind: [string, number][] } {
  const skills = new Map(data.skills.map((s) => [s.id, s]));
  const armor = new Map(data.armor.map((a) => [a.id, a]));
  const charms = new Set(data.charms.map((c) => c.id));

  const byKind = new Map<string, number>();
  for (const aid of snap.lockedArmor) {
    const piece = armor.get(aid);
    if (piece) byKind.set(piece.kind, aid);
  }
  const lockedByKind = [...byKind];

  return {
    weaponId: snap.weaponId != null && data.weapons.some((w) => w.id === snap.weaponId) ? snap.weaponId : null,
    charmId: snap.charmId != null && charms.has(snap.charmId) ? snap.charmId : null,
    targets: snap.targets
      .filter((t) => skills.has(t.id))
      .map((t) => ({ id: t.id, minLevel: t.minLevel && Math.min(t.minLevel, skills.get(t.id)!.maxLevel) })),
    lockedArmor: lockedByKind.map(([, id]) => id),
    lockedByKind,
    excludedArmor: snap.excludedArmor.filter((id) => armor.has(id)),
    excludedCharms: snap.excludedCharms.filter((id) => charms.has(id)),
  };
}
