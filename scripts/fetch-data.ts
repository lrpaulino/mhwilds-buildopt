// Baixa os dados do mhdb.io e grava apenas os campos usados pelo app em public/data/gamedata.json.
// Rode com: npm run data   (Node 22.18+ executa TypeScript direto)
import { mkdir, writeFile } from 'node:fs/promises';
import { downloadGameData } from '../src/lib/gamedata.ts';

const OUT = new URL('../public/data/gamedata.json', import.meta.url);

const data = await downloadGameData(fetch, (url) => console.log(`Baixando ${url}...`));

await mkdir(new URL('.', OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(data));
console.log(
  `OK (versão ${data.version}): ${data.skills.length} habilidades, ${data.weapons.length} armas, ` +
    `${data.armor.length} armaduras, ${data.charms.length} amuletos, ${data.decorations.length} gemas`,
);
