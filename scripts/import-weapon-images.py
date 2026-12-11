"""Importa as imagens das armas para public/assets/weapons/<id>.webp.

As imagens de origem vêm numa pasta por tipo de arma, com o nome da arma em inglês
(ex.: "Great Sword/Bone Blade I.png"). O script busca os nomes em inglês no mhdb.io,
casa cada arquivo com o id da arma e grava com o id como nome, que é a chave usada pelo app
(weaponImageUrl em src/lib/assets.ts). Nada perde qualidade: WebP é copiado byte a byte e
PNG vira WebP sem perdas (lossless).

Aceita várias pastas, em ordem de prioridade: cada arma usa a imagem da primeira pasta que
a tiver. Ex.: renders do Monster Hunter Wiki primeiro e weapons_clean (Fextralife) como reserva.

Uso:  python scripts/import-weapon-images.py <pasta> [<pasta reserva> ...]
"""

import json
import re
import shutil
import sys
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "public" / "assets" / "weapons"

FOLDER_KIND = {
    "Bow": "bow",
    "Charge Blade": "charge-blade",
    "Dual Blades": "dual-blades",
    "Great Sword": "great-sword",
    "Gunlance": "gunlance",
    "Hammer": "hammer",
    "Heavy Bowgun": "heavy-bowgun",
    "Hunting Horn": "hunting-horn",
    "Insect Glaive": "insect-glaive",
    "Lance": "lance",
    "Light Bowgun": "light-bowgun",
    "Long Sword": "long-sword",
    "Switch Axe": "switch-axe",
    "Sword & Shield": "sword-shield",
}

# Arquivos cujo nome não bate com o do mhdb.io
ALIASES = {
    ("heavy-bowgun", "Power Stinger"): "Power Stinger I",
    ("switch-axe", "Grithor's Landmaker"): "Gríðr's Landmaker",
}

# Arquivos na pasta errada (duplicatas de outro tipo): ignorados
SKIP = {("sword-shield", "Dosha Gigasbreaker II")}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.replace("ð", "d"))
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = s.replace("’", "'")
    return re.sub(r"[^a-z0-9']+", " ", s).strip()


def fetch_english_names() -> list[dict]:
    p = urllib.parse.quote(json.dumps({"id": True, "name": True, "kind": True}))
    req = urllib.request.Request(
        f"https://wilds.mhdb.io/en/weapons?p={p}", headers={"User-Agent": "mhwilds-buildopt"}
    )
    with urllib.request.urlopen(req) as r:
        return json.load(r)


def save(src: Path, dst: Path) -> None:
    if src.suffix.lower() == ".webp":
        shutil.copyfile(src, dst)
    else:
        with Image.open(src) as im:
            im.save(dst, "WEBP", lossless=True, exact=True, method=6)


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sources = [Path(a) for a in sys.argv[1:]]
    weapons = fetch_english_names()
    name_of = {w["id"]: f'{w["kind"]}: {w["name"]}' for w in weapons}
    # Um nome pode ter várias armas (ex.: as Artian Gogma vêm em 3 variantes com o mesmo nome)
    by_key: dict[tuple[str, str], list[int]] = {}
    for w in weapons:
        by_key.setdefault((w["kind"], norm(w["name"])), []).append(w["id"])

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*"):
        if old.suffix in {".png", ".webp"}:
            old.unlink()
    source_of: dict[int, Path] = {}
    unmatched: list[str] = []
    for src in sources:
        for folder, kind in FOLDER_KIND.items():
            files = [f for f in (src / folder).glob("*") if f.suffix.lower() in {".png", ".webp"}]
            for file in sorted(files):
                name = file.stem
                if (kind, name) in SKIP:
                    continue
                name = ALIASES.get((kind, name), name)
                ids = by_key.get((kind, norm(name)))
                if not ids:
                    unmatched.append(f"{src.name}/{folder}/{file.name}")
                    continue
                for wid in ids:
                    if wid in source_of:
                        continue
                    save(file, OUT / f"{wid}.webp")
                    source_of[wid] = src

    print(f"{len(source_of)} imagens gravadas em {OUT}")
    for i, src in enumerate(sources):
        ids = sorted(w for w, s in source_of.items() if s == src)
        print(f"  {len(ids)} de {src}")
        if i > 0 and ids:
            print("    " + "\n    ".join(name_of[w] for w in ids))
    missing = sorted(set(name_of) - set(source_of))
    print(f"{len(missing)} armas sem imagem" + ("".join(f"\n  {name_of[w]}" for w in missing)))
    if unmatched:
        print("Sem correspondência:\n  " + "\n  ".join(unmatched))


if __name__ == "__main__":
    main()
