"""Prepara os renders do Monster Hunter Wiki para o app, em alta definição e sem alteração.

Entrada: o mhwilds-wiki-renders.zip gerado por collect.browser.js (renders originais + manifest.json).

Saída:
  <raw>/        conteúdo do zip: renders/ (WebP 2048×2048 originais) + manifest.json
  <weapons>/    uma imagem por arma, no mesmo formato de pastas da weapons_clean:
                <Tipo>/<Nome em inglês>.webp — cópia exata do render original (mesmos bytes)

Depois rode scripts/import-weapon-images.py com <weapons> como primeira fonte.

Uso:
  python scripts/weapon-renders/import.py <zip> --raw <pasta> --weapons <pasta>
"""

import argparse
import json
import shutil
import zipfile
from pathlib import Path

FOLDER = {
    "bow": "Bow",
    "charge-blade": "Charge Blade",
    "dual-blades": "Dual Blades",
    "great-sword": "Great Sword",
    "gunlance": "Gunlance",
    "hammer": "Hammer",
    "heavy-bowgun": "Heavy Bowgun",
    "hunting-horn": "Hunting Horn",
    "insect-glaive": "Insect Glaive",
    "lance": "Lance",
    "light-bowgun": "Light Bowgun",
    "long-sword": "Long Sword",
    "switch-axe": "Switch Axe",
    "sword-shield": "Sword & Shield",
}
INVALID = '<>:"/\\|?*'


def safe_name(name: str) -> str:
    return " ".join("".join(c for c in name if c not in INVALID).split())


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("zip", type=Path)
    ap.add_argument("--raw", type=Path, required=True, help="pasta dos renders originais")
    ap.add_argument("--weapons", type=Path, required=True, help="pasta das imagens por arma")
    args = ap.parse_args()

    with zipfile.ZipFile(args.zip) as z:
        manifest = json.loads(z.read("manifest.json"))
        args.raw.mkdir(parents=True, exist_ok=True)
        z.extractall(args.raw)

    written = 0
    without: dict[str, str] = {}
    for w in manifest["weapons"]:
        label = f'{FOLDER[w["kind"]]}/{w["name"]}'
        if not w["file"]:
            without[label] = "sem render no wiki"
            continue
        src = args.raw / "renders" / w["file"].removeprefix("File:")
        if not src.exists():
            without[label] = f'{w["file"]} não existe no wiki'
            continue
        out = args.weapons / FOLDER[w["kind"]] / f'{safe_name(w["name"])}{src.suffix}'
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, out)
        written += 1

    print(f"{written} imagens gravadas em {args.weapons}")
    if without:
        print(f"{len(without)} armas sem imagem do wiki:")
        for label, why in sorted(without.items()):
            print(f"  {label}: {why}")


if __name__ == "__main__":
    main()
