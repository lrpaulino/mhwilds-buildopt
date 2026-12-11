// Coleta os renders das armas do Monster Hunter Wiki (https://monsterhunterwiki.org) e baixa
// um único arquivo mhwilds-wiki-renders.zip com:
//   manifest.json            { weapons: [{ id, kind, name, page, file }], files: { [file]: url } }
//   renders/<arquivo>.webp   os renders originais (2048×2048), sem alteração
//
// O site fica atrás de uma verificação anti-bot que bloqueia downloads diretos (curl, Node),
// por isso este script roda no próprio navegador:
//   1. Abra https://monsterhunterwiki.org/wiki/Category:MHWilds_Weapon_Renders e espere a página carregar.
//   2. Cole este arquivo inteiro no console (F12) e aperte Enter.
//   3. O progresso aparece no console; no fim o navegador baixa o .zip.
// Depois rode: python scripts/weapon-renders/import.py <caminho do .zip>
//
// Qual render vale para cada arma: o que a página "<Nome> (MHWilds)" mostra. Se a página não
// tiver render, usa "File:MHWilds-<Nome> Render 001.webp" quando ele existir na categoria.
(async () => {
  const MHDB = 'https://wilds.mhdb.io/en/weapons';
  const CATEGORIES = [
    'Bow',
    'Charge Blade',
    'Dual Blades',
    'Great Sword',
    'Gunlance',
    'Hammer',
    'Heavy Bowgun',
    'Hunting Horn',
    'Insect Glaive',
    'Lance',
    'Light Bowgun',
    'Long Sword',
    'Switch Axe',
    'Sword and Shield',
  ];
  const progress = (window.__wikiRenders = { step: 'início', done: 0, total: 0, errors: [] });
  const log = (...a) => console.log('[renders]', ...a);

  const api = async (params) => {
    const r = await fetch('/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params }));
    if (!r.ok) throw new Error(`api.php HTTP ${r.status}`);
    return r.json();
  };
  /** Chama a API em lotes de 50 títulos, seguindo "continue"; devolve as páginas com o título pedido. */
  async function queryTitles(titles, params, onPage) {
    for (let i = 0; i < titles.length; i += 50) {
      const batch = titles.slice(i, i + 50);
      let cont = {};
      do {
        const r = await api({ action: 'query', titles: batch.join('|'), redirects: '1', ...params, ...cont });
        const norm = Object.fromEntries((r.query?.normalized ?? []).map((x) => [x.to, x.from]));
        const red = Object.fromEntries((r.query?.redirects ?? []).map((x) => [x.to, x.from]));
        for (const p of r.query?.pages ?? []) {
          const viaRedirect = red[p.title] ?? p.title;
          onPage(norm[viaRedirect] ?? viaRedirect, p);
        }
        cont = r.continue ?? null;
      } while (cont);
    }
  }

  // 1. Armas (nomes em inglês) e renders das categorias
  progress.step = 'lendo armas e categorias';
  const weapons = await (
    await fetch(`${MHDB}?p=${encodeURIComponent(JSON.stringify({ id: true, name: true, kind: true }))}`)
  ).json();
  // Nome do arquivo em minúsculas e sem aspas → título real. Há arquivos "MHWilds-" e "Mhwilds-",
  // e páginas que apontam para 'Wyvern Blade Lily Render' quando o arquivo é 'Wyvern Blade "Lily" Render'.
  const inCategory = new Map();
  const fileKey = (title) => title.toLowerCase().replace(/"/g, '');
  for (const c of CATEGORIES) {
    let cont = {};
    do {
      const r = await api({
        action: 'query',
        list: 'categorymembers',
        cmtitle: `Category:MHWilds ${c} Renders`,
        cmtype: 'file',
        cmlimit: '500',
        ...cont,
      });
      for (const m of r.query.categorymembers) inCategory.set(fileKey(m.title), m.title);
      cont = r.continue ?? null;
    } while (cont);
  }
  log(`${weapons.length} armas, ${inCategory.size} renders nas categorias`);

  // 2. Render mostrado em cada página de arma
  progress.step = 'lendo páginas das armas';
  const pageOf = (name) => `${name} (MHWilds)`;
  const pageTitles = [...new Set(weapons.map((w) => pageOf(w.name)))];
  const renderOfPage = {};
  await queryTitles(pageTitles, { prop: 'images', imlimit: 'max' }, (title, p) => {
    if (p.missing) return;
    renderOfPage[title] ??=
      (p.images ?? []).map((im) => im.title).find((t) => /^File:MHWilds-.* Render \d+\.\w+$/i.test(t)) ?? null;
  });
  const manifest = {
    source: 'https://monsterhunterwiki.org',
    collectedAt: new Date().toISOString(),
    weapons: [],
    files: {},
  };
  for (const w of weapons) {
    const page = pageOf(w.name);
    // O arquivo da página pode não existir com esse nome exato: resolve pela categoria
    const shown = renderOfPage[page];
    let file = shown ? (inCategory.get(fileKey(shown)) ?? shown) : null;
    if (!file) file = inCategory.get(fileKey(`File:MHWilds-${w.name} Render 001.webp`)) ?? null;
    manifest.weapons.push({ id: w.id, kind: w.kind, name: w.name, page, file });
  }

  // 3. URLs dos arquivos
  progress.step = 'lendo URLs dos arquivos';
  const files = [...new Set(manifest.weapons.map((w) => w.file).filter(Boolean))];
  await queryTitles(files, { prop: 'imageinfo', iiprop: 'url' }, (title, p) => {
    const url = p.imageinfo?.[0]?.url;
    if (url) manifest.files[title] = url;
  });
  log(`${manifest.weapons.filter((w) => w.file).length} armas com render, ${files.length} arquivos para baixar`);

  // 4. Download dos renders, 4 por vez
  progress.step = 'baixando renders';
  progress.total = files.length;
  const blobs = {};
  const queue = files.filter((f) => manifest.files[f]);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const f = queue.shift();
        try {
          const r = await fetch(manifest.files[f]);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          blobs[f] = new Uint8Array(await r.arrayBuffer());
        } catch (e) {
          progress.errors.push(`${f}: ${e.message}`);
        }
        if (++progress.done % 50 === 0) log(`${progress.done}/${progress.total}`);
      }
    }),
  );

  // 5. Monta o .zip (sem compressão: WebP já é comprimido)
  progress.step = 'montando zip';
  const enc = new TextEncoder();
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (data) => {
    let c = 0xffffffff;
    for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const entries = [['manifest.json', enc.encode(JSON.stringify(manifest, null, 1))]];
  for (const [f, data] of Object.entries(blobs)) entries.push([`renders/${f.replace(/^File:/, '')}`, data]);
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nameBytes = enc.encode(name);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nomes em UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    parts.push(local, nameBytes, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint32(42, offset, true);
    central.push(cd, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const cdSize = central.reduce((a, p) => a + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const zip = new Blob([...parts, ...central, end], { type: 'application/zip' });

  const a = document.createElement('a');
  a.href = URL.createObjectURL(zip);
  a.download = 'mhwilds-wiki-renders.zip';
  document.body.append(a);
  a.click();
  a.remove();
  progress.step = 'pronto';
  progress.zipMB = +(zip.size / 1e6).toFixed(1);
  log(`Pronto: ${entries.length - 1} renders, ${progress.zipMB} MB, ${progress.errors.length} erros`, progress.errors);
})();
