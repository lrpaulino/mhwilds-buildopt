# Imagens das armas

Cada arma tem uma imagem em `public/assets/weapons/<id>.webp`, onde `<id>` é o id da arma no mhdb.io
(`weaponImageUrl` em `src/lib/assets.ts`). As imagens ficam fora do pré-cache do PWA e entram no cache
quando são vistas (ver `vite.config.ts`).

## Origem

| Fonte | Armas | Formato |
|---|---|---|
| [Monster Hunter Wiki](https://monsterhunterwiki.org) (renders oficiais) | 1146 | WebP 2048×2048, cópia exata do arquivo da wiki |
| Fextralife (pasta `weapons_clean`), só como reserva | 42 | PNG 200×200 convertido para WebP sem perdas |

As 42 de reserva são as **Artian Gogma** (3 variantes cada): Calamitous Angel, Promised Abyss, Eternal Cusp,
Ostrak Oblivion, Auguring Omen, Bound Admonition, Trembling Hels, Onyx Choros, Limbo Llor, Aether Pike,
Bethorned Agony, Headsman's Hamus, Wicked Regnum, Kyrie Verd. Em 11/12/2026 nenhuma tinha render na
Monster Hunter Wiki, e a Fextralife só tem a versão 200×200 (procurado também no Game8). Quando a wiki
publicar os renders, a coleta abaixo os pega sozinha.

Os Wyvern Blade usam o render da arma final da linha ("Lily", "Maple", "Holly"), como as páginas da wiki.
Essas páginas apontam para `Wyvern Blade Lily Render`, mas o arquivo se chama `Wyvern Blade "Lily" Render`:
a coleta compara os nomes sem aspas.

Na Monster Hunter Wiki, armas da mesma linha (ex.: Hope Bow I a V) costumam usar o mesmo render.

## Como atualizar

A Monster Hunter Wiki bloqueia downloads automáticos (curl, Node) com uma verificação anti-bot, então a
coleta roda no navegador:

1. Abra <https://monsterhunterwiki.org/wiki/Category:MHWilds_Weapon_Renders>, cole
   `scripts/weapon-renders/collect.browser.js` no console (F12) e aperte Enter. O navegador baixa
   `mhwilds-wiki-renders.zip` (~70 MB) com os renders originais e um `manifest.json` (arma → render).
2. Separe os renders por arma, no mesmo formato de pastas da `weapons_clean` (`<Tipo>/<Nome em inglês>`):

   ```sh
   python scripts/weapon-renders/import.py mhwilds-wiki-renders.zip --raw monsterhunterwiki_renders --weapons monsterhunterwiki_weapons
   ```

3. Importe para o app, com a wiki primeiro e a `weapons_clean` como reserva:

   ```sh
   python scripts/import-weapon-images.py monsterhunterwiki_weapons weapons_clean
   ```

Os scripts Python precisam do Pillow (`pip install pillow`).
