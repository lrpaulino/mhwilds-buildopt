// (De)serialização da build para o hash da URL e validação contra os dados do jogo.
import { CONDITIONAL_SKILLS, defaultDamageSettings, MAX_WEAPON_COUNT, type DamageSettings } from './damageMode.ts';
import { WEAPON_KINDS } from './labels.ts';
import type { GameData, TargetSkill } from './types.ts';

export type BuildMode = 'skills' | 'damage';

/**
 * Formato do hash: #w=12&c=34&s=72,57:3,22&l=101,205&x=7,8&xc=9
 * Modo dano: &m=d&k=great-sword&mo=-123&pw=50,30,20&mv=100&wr=30&up=144:60&n=5&fw=1
 */
export interface BuildSnapshot {
  weaponId: number | null;
  charmId: number | null;
  targets: TargetSkill[];
  lockedArmor: number[];
  excludedArmor: number[];
  excludedCharms: number[];
  /** Ausente = modo habilidades. */
  mode?: BuildMode;
  /** Tipo de arma testado no modo dano. */
  weaponKind?: string | null;
  damage?: DamageSettings;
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

const int = (v: string | null) => {
  const n = v == null ? Number.NaN : Number.parseInt(v, 10);
  return Number.isInteger(n) ? n : null;
};
const nums = (v: string | null) =>
  (v ?? '')
    .split(',')
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0);
const pct = (x: number) => Math.round(x * 100);

function serializeDamage(b: BuildSnapshot, parts: string[]) {
  const d = b.damage ?? defaultDamageSettings();
  const def = defaultDamageSettings();
  parts.push('m=d');
  if (b.weaponKind) parts.push(`k=${b.weaponKind}`);
  if (d.monsterId != null) parts.push(`mo=${d.monsterId}`);
  if (d.partWeights) parts.push(`pw=${d.partWeights.map((w) => Math.round(w)).join(',')}`);
  if (d.motionValue != null) parts.push(`mv=${d.motionValue}`);
  if (d.woundRate !== def.woundRate) parts.push(`wr=${pct(d.woundRate)}`);
  const up = Object.entries(d.uptime).map(([id, v]) => `${id}:${pct(v)}`);
  if (up.length > 0) parts.push(`up=${up.join(',')}`);
  if (d.weaponCount !== def.weaponCount) parts.push(`n=${d.weaponCount}`);
  if (d.fixedWeapon) parts.push('fw=1');
}

function parseDamage(p: URLSearchParams): DamageSettings {
  const d = defaultDamageSettings();
  d.monsterId = int(p.get('mo'));
  const pw = nums(p.get('pw'));
  d.partWeights = pw.length > 0 ? pw : null;
  const mv = int(p.get('mv'));
  d.motionValue = mv != null && mv > 0 ? mv : null;
  const wr = int(p.get('wr'));
  if (wr != null) d.woundRate = Math.max(0, Math.min(100, wr)) / 100;
  for (const entry of (p.get('up') ?? '').split(',')) {
    const [id, v] = entry.split(':').map((s) => Number.parseInt(s, 10));
    if (Number.isInteger(id) && Number.isInteger(v)) d.uptime[id] = Math.max(0, Math.min(100, v)) / 100;
  }
  const n = int(p.get('n'));
  if (n != null) d.weaponCount = Math.max(1, Math.min(MAX_WEAPON_COUNT, n));
  d.fixedWeapon = p.get('fw') === '1';
  return d;
}

export function serializeBuild(b: BuildSnapshot): string {
  const parts: string[] = [];
  if (b.weaponId != null) parts.push(`w=${b.weaponId}`);
  if (b.charmId != null) parts.push(`c=${b.charmId}`);
  if (b.targets.length > 0)
    parts.push(`s=${b.targets.map((t) => (t.minLevel ? `${t.id}:${t.minLevel}` : `${t.id}`)).join(',')}`);
  if (b.lockedArmor.length > 0) parts.push(`l=${b.lockedArmor.join(',')}`);
  if (b.excludedArmor.length > 0) parts.push(`x=${b.excludedArmor.join(',')}`);
  if (b.excludedCharms.length > 0) parts.push(`xc=${b.excludedCharms.join(',')}`);
  if (b.mode === 'damage') serializeDamage(b, parts);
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
    // Modo habilidades fica implícito: links antigos continuam iguais
    ...(p.get('m') === 'd' && { mode: 'damage' as const, weaponKind: p.get('k'), damage: parseDamage(p) }),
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
  const conditional = new Set(CONDITIONAL_SKILLS.map((c) => c.id));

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
    mode: snap.mode ?? 'skills',
    weaponKind: snap.weaponKind && WEAPON_KINDS.some((k) => k.kind === snap.weaponKind) ? snap.weaponKind : null,
    damage: sanitizeDamage(snap.damage, data, conditional),
  };
}

function sanitizeDamage(d: DamageSettings | undefined, data: GameData, conditional: Set<number>): DamageSettings {
  const out = { ...defaultDamageSettings(), ...d };
  const monster = data.monsters.find((m) => m.id === out.monsterId);
  out.monsterId = monster?.id ?? null;
  if (!monster || (out.partWeights && out.partWeights.length !== monster.parts.length)) out.partWeights = null;
  out.uptime = Object.fromEntries(Object.entries(out.uptime).filter(([id]) => conditional.has(Number(id))));
  return out;
}
