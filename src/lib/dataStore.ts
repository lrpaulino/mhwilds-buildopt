// Dados do jogo no navegador: começa pelo arquivo do build (ou pela cópia mais nova salva no
// IndexedDB) e, ao abrir a página, confere no mhdb.io se saiu uma versão nova.
import { get, set } from 'idb-keyval';
import { DATA_URL } from './assets.ts';
import { DATA_SCHEMA, downloadGameData, fetchVersion, isNewerVersion } from './gamedata.ts';
import type { GameData } from './types.ts';

const STORE_KEY = 'gamedata';

async function loadSaved(): Promise<GameData | undefined> {
  try {
    const saved = await get<GameData>(STORE_KEY);
    return saved?.schema === DATA_SCHEMA ? saved : undefined;
  } catch {
    return undefined; // IndexedDB indisponível (modo privado, por exemplo)
  }
}

async function loadBundled(): Promise<GameData> {
  const resp = await fetch(DATA_URL);
  if (!resp.ok) throw new Error(`${DATA_URL}: HTTP ${resp.status}`);
  return resp.json();
}

/** Dados mais novos disponíveis sem esperar a rede externa: os do build ou os salvos. */
export async function loadGameData(): Promise<GameData> {
  const [saved, bundled] = await Promise.all([loadSaved(), loadBundled()]);
  return saved && isNewerVersion(saved.version, bundled.version) ? saved : bundled;
}

/**
 * Confere a versão no mhdb.io. Se for mais nova que `current`, baixa tudo, salva no
 * IndexedDB e devolve os dados novos; senão, devolve null.
 */
export async function updateGameData(current: GameData): Promise<GameData | null> {
  const remote = await fetchVersion();
  if (!isNewerVersion(remote, current.version)) return null;
  const fresh = await downloadGameData();
  try {
    await set(STORE_KEY, fresh);
  } catch {
    // Sem IndexedDB: usa os dados novos só nesta visita
  }
  return fresh;
}
