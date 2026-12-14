import * as Comlink from 'comlink';
import type { SolverApi } from './solver.worker.ts';
import type { DamageSettings, WeaponSearch } from './damageMode.ts';
import type { GameData, OptimizeRequest, OptimizeResult } from './types.ts';

/**
 * Otimizador rodando no worker. É um objeto comum, não o proxy do Comlink: o proxy transforma
 * qualquer leitura de propriedade numa mensagem ao worker, e o Svelte (em modo dev) lê uma
 * propriedade-símbolo dos valores guardados em `$state`, o que virava uma chamada inválida.
 */
export interface Solver {
  init(data: GameData): Promise<void>;
  optimize(req: OptimizeRequest): Promise<OptimizeResult>;
  damageSearch(req: OptimizeRequest, settings: DamageSettings): Promise<WeaponSearch>;
}

/** Cria o worker do otimizador e envia os dados do jogo. */
export async function createSolver(data: GameData): Promise<Solver> {
  const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
  const remote = Comlink.wrap<SolverApi>(worker);
  const solver: Solver = {
    init: (d) => remote.init(d),
    optimize: (req) => remote.optimize(req),
    damageSearch: (req, settings) => remote.damageSearch(req, settings),
  };
  await solver.init(data);
  return solver;
}
