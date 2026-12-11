# Ícones

Todos os nomes de arquivo seguem os identificadores usados nos dados (`gamedata.json`), para que o código monte o caminho direto a partir do valor. Os helpers ficam em `src/lib/assets.ts`.

| Pasta | Arquivos | Chave nos dados | Origem |
|---|---|---|---|
| `weapons/` | `great-sword.webp` … `bow.webp` (14) | `weapon.kind` | fornecidos pelo projeto |
| `skills/` | `attack.avif` … `utility.avif` (14) | `skill.iconKind` | fornecidos pelo projeto |
| `equipment/` | `head`, `chest`, `arms`, `waist`, `legs`, `charm` (`.png`) | `armor.kind` / amuleto | Fextralife wiki¹ |
| `elements/` | `fire`, `water`, `thunder`, `ice`, `dragon` (`.png`) | `weapon.specials[].type` | Fextralife wiki |
| `status/` | `poison`, `paralysis`, `sleep`, `blastblight` (`.png`) | `weapon.specials[].type` | Fextralife wiki |
| `slots/` | `weapon-1..3.png`, `armor-1..3.png` | tamanho do encaixe | Fextralife wiki |
| `stats/` | `attack`, `affinity`, `defense`, `element`, `decoration`, `skills` (`.png`) | — | Fextralife wiki |

¹ `equipment/charm.png` foi recortado da imagem do *Hope Charm* do wiki, que não tem um ícone genérico de amuleto.

Fonte: <https://monsterhunterwilds.wiki.fextralife.com>. As imagens do jogo são propriedade da Capcom.
