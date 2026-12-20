// Estado único da configuração da build, com (de)serialização para o hash da URL.
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { CUSTOM_CHARM_ID, sanitizeBuild, serializeBuild, type BuildMode, type BuildSnapshot } from './buildHash.ts';
import { defaultDamageSettings, type DamageSettings } from './damageMode.ts';
import type { Charm, GameData, OptimizeRequest, TargetSkill } from './types.ts';

export {
  CUSTOM_CHARM_ID,
  CUSTOM_CHARM_MAX,
  parseBuild,
  serializeBuild,
  type BuildMode,
  type BuildSnapshot,
} from './buildHash.ts';

/** Pedido do modo dano: a arma entra depois, uma por candidata. */
export interface DamageRequest {
  base: Omit<OptimizeRequest, 'weaponId'>;
  settings: DamageSettings;
}

export class BuildConfig {
  weaponId = $state<number | null>(null);
  charmId = $state<number | null>(null);
  /** Em ordem decrescente de prioridade. */
  targets = $state<TargetSkill[]>([]);
  /** Peça travada por tipo de armadura (kind → id). */
  readonly lockedArmor = new SvelteMap<string, number>();
  readonly excludedArmor = new SvelteSet<number>();
  readonly excludedCharms = new SvelteSet<number>();
  /** Amuleto aleatório do jogador (id CUSTOM_CHARM_ID), candidato junto com os do jogo. */
  randomCharm = $state<Charm | null>(null);
  mode = $state<BuildMode>('skills');
  /** Tipo de arma marcado no passo da arma (no modo dano, o tipo testado). */
  weaponKind = $state('great-sword');
  damage = $state<DamageSettings>(defaultDamageSettings());

  get hasPieceRules() {
    return this.lockedArmor.size + this.excludedArmor.size + this.excludedCharms.size > 0;
  }

  snapshot(): BuildSnapshot {
    return {
      weaponId: this.weaponId,
      charmId: this.charmId,
      targets: $state.snapshot(this.targets),
      lockedArmor: [...this.lockedArmor.values()],
      excludedArmor: [...this.excludedArmor],
      excludedCharms: [...this.excludedCharms],
      randomCharm: $state.snapshot(this.randomCharm),
      mode: this.mode,
      weaponKind: this.weaponKind,
      damage: $state.snapshot(this.damage),
    };
  }

  /** Pedido do modo dano, ou o motivo de ainda não dar para calcular. */
  toDamageRequest(): DamageRequest | string {
    if (this.damage.monsterId == null) return 'Escolha um monstro.';
    if (this.damage.fixedWeapon && this.weaponId == null) return 'Escolha a arma ou desmarque "Só esta arma".';
    const s = this.snapshot();
    return {
      base: {
        charmId: this.charmId,
        // Skills obrigatórias: sem nível mínimo, basta ter a skill
        targets: s.targets.map((t) => ({ id: t.id, minLevel: t.minLevel ?? 1 })),
        lockedArmor: s.lockedArmor,
        excludedArmor: s.excludedArmor,
        excludedCharms: s.excludedCharms,
        customCharm: s.randomCharm,
      },
      settings: s.damage!,
    };
  }

  /** Pedido para o otimizador, ou o motivo de ainda não dar para otimizar. */
  toRequest(): OptimizeRequest | string {
    if (this.weaponId == null) return 'Selecione uma arma.';
    if (this.targets.length === 0) return 'Adicione pelo menos uma habilidade desejada.';
    const s = this.snapshot();
    return {
      weaponId: this.weaponId,
      charmId: this.charmId,
      targets: s.targets,
      lockedArmor: s.lockedArmor,
      excludedArmor: s.excludedArmor,
      excludedCharms: s.excludedCharms,
      customCharm: s.randomCharm,
    };
  }

  toHash(): string {
    return serializeBuild(this.snapshot());
  }

  /** Aplica um snapshot, descartando ids que não existem nos dados. */
  load(snap: BuildSnapshot, data: GameData) {
    const clean = sanitizeBuild(snap, data);
    this.weaponId = clean.weaponId;
    this.charmId = clean.charmId;
    this.targets = clean.targets;
    this.lockedArmor.clear();
    for (const [kind, id] of clean.lockedByKind) this.lockedArmor.set(kind, id);
    this.excludedArmor.clear();
    for (const id of clean.excludedArmor) this.excludedArmor.add(id);
    this.excludedCharms.clear();
    for (const id of clean.excludedCharms) this.excludedCharms.add(id);
    this.randomCharm = clean.randomCharm ?? null;
    this.mode = clean.mode ?? 'skills';
    const kind = clean.weaponKind ?? data.weapons.find((w) => w.id === clean.weaponId)?.kind;
    if (kind) this.weaponKind = kind;
    this.damage = clean.damage ?? defaultDamageSettings();
  }

  addSkills(skillIds: number[]) {
    for (const sid of skillIds) {
      if (!this.targets.some((t) => t.id === sid)) this.targets.push({ id: sid, minLevel: null });
    }
  }

  toggleLock(armorId: number, kind: string) {
    if (this.lockedArmor.get(kind) === armorId) this.lockedArmor.delete(kind);
    else {
      this.lockedArmor.set(kind, armorId);
      this.excludedArmor.delete(armorId);
    }
  }

  excludeArmor(armorId: number, kind: string) {
    if (this.lockedArmor.get(kind) === armorId) this.lockedArmor.delete(kind);
    this.excludedArmor.add(armorId);
  }

  excludeCharm(charmId: number) {
    if (this.charmId === charmId) this.charmId = null;
    this.excludedCharms.add(charmId);
  }

  fixCharm(charmId: number) {
    this.charmId = charmId;
    this.excludedCharms.delete(charmId);
  }

  /** Troca o amuleto aleatório; sem ele, o id dele sai do amuleto fixo e dos excluídos. */
  setRandomCharm(c: Charm | null) {
    this.randomCharm = c;
    if (c) return;
    if (this.charmId === CUSTOM_CHARM_ID) this.charmId = null;
    this.excludedCharms.delete(CUSTOM_CHARM_ID);
  }

  clearPieceRules() {
    this.lockedArmor.clear();
    this.excludedArmor.clear();
    this.excludedCharms.clear();
  }
}
