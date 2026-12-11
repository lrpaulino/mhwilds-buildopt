// Estado único da configuração da build, com (de)serialização para o hash da URL.
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { sanitizeBuild, serializeBuild, type BuildSnapshot } from './buildHash.ts';
import type { GameData, OptimizeRequest, TargetSkill } from './types.ts';

export { parseBuild, serializeBuild, type BuildSnapshot } from './buildHash.ts';

export class BuildConfig {
  weaponId = $state<number | null>(null);
  charmId = $state<number | null>(null);
  /** Em ordem decrescente de prioridade. */
  targets = $state<TargetSkill[]>([]);
  /** Peça travada por tipo de armadura (kind → id). */
  readonly lockedArmor = new SvelteMap<string, number>();
  readonly excludedArmor = new SvelteSet<number>();
  readonly excludedCharms = new SvelteSet<number>();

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

  clearPieceRules() {
    this.lockedArmor.clear();
    this.excludedArmor.clear();
    this.excludedCharms.clear();
  }
}
