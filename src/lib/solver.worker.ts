// Roda o HiGHS fora da thread principal para a página não travar.
// A API é exposta com Comlink: a thread principal chama os métodos como funções assíncronas.
import * as Comlink from 'comlink';
import loadHighs, { type Highs } from 'highs';
import wasmUrl from 'highs/runtime?url';
import { damageContext, EXACT_BUDGET_MS, type DamageSettings, type WeaponSearch } from './damageMode.ts';
import { DamageSearch } from './damageSearch.ts';
import { BuildOptimizer } from './optimizer.ts';
import type { GameData, OptimizeRequest, OptimizeResult } from './types.ts';

/** Builds extras de cada arma devolvidas para a tabela comparativa. */
const EXTRA_CANDIDATES = 6;

let optimizer: BuildOptimizer | null = null;
let gameData: GameData | null = null;
let highs: Promise<Highs> | null = null;

const getHighs = () => (highs ??= loadHighs({ locateFile: () => wasmUrl }));

const api = {
  init(data: GameData): void {
    optimizer = new BuildOptimizer(data);
    gameData = data;
    void getHighs(); // pré-carrega o WASM
  },
  async optimize(req: OptimizeRequest): Promise<OptimizeResult> {
    if (!optimizer) throw new Error('Dados do jogo ainda não carregados.');
    return optimizer.optimize(await getHighs(), req);
  },
  /** Build de maior dano com a arma de `req.weaponId`, mais a margem provada. */
  async damageSearch(req: OptimizeRequest, settings: DamageSettings): Promise<WeaponSearch> {
    if (!optimizer || !gameData) throw new Error('Dados do jogo ainda não carregados.');
    const weapon = gameData.weapons.find((w) => w.id === req.weaponId);
    const monster = gameData.monsters.find((m) => m.id === settings.monsterId);
    if (!weapon) throw new Error(`Arma com ID ${req.weaponId} não foi encontrada.`);
    if (!monster) throw new Error('Escolha um monstro.');
    const t0 = performance.now();
    const ctx = damageContext(weapon, monster, settings);
    const s = new DamageSearch(await getHighs(), optimizer, ctx, req).run({ exactBudgetMs: EXACT_BUDGET_MS });
    return {
      weaponId: weapon.id,
      best: s.best,
      candidates: s.candidates.filter((c) => c !== s.best).slice(0, EXTRA_CANDIDATES),
      upperBound: s.upperBound,
      gap: s.gap,
      proven: s.proven,
      ms: performance.now() - t0,
    };
  },
};

export type SolverApi = typeof api;

Comlink.expose(api);
