// Roda o HiGHS fora da thread principal para a página não travar.
// A API é exposta com Comlink: a thread principal chama os métodos como funções assíncronas.
import * as Comlink from 'comlink';
import loadHighs, { type Highs } from 'highs';
import wasmUrl from 'highs/runtime?url';
import { BuildOptimizer } from './optimizer.ts';
import type { GameData, OptimizeRequest, OptimizeResult } from './types.ts';

let optimizer: BuildOptimizer | null = null;
let highs: Promise<Highs> | null = null;

const getHighs = () => (highs ??= loadHighs({ locateFile: () => wasmUrl }));

const api = {
  init(data: GameData): void {
    optimizer = new BuildOptimizer(data);
    void getHighs(); // pré-carrega o WASM
  },
  async optimize(req: OptimizeRequest): Promise<OptimizeResult> {
    if (!optimizer) throw new Error('Dados do jogo ainda não carregados.');
    return optimizer.optimize(await getHighs(), req);
  },
};

export type SolverApi = typeof api;

Comlink.expose(api);
