// Caminhos dos ícones em public/assets/icons/. Ver public/assets/icons/README.md.
const BASE = import.meta.env.BASE_URL;
const ICONS = `${BASE}assets/icons`;

export const DATA_URL = `${BASE}data/gamedata.json`;

/** Categoria de habilidade (iconKind do mhdb.io). */
export const iconUrl = (kind: string) => `${ICONS}/skills/${kind}.avif`;

/** Tipo de arma (great-sword, bow, ...). */
export const weaponIconUrl = (kind: string) => `${ICONS}/weapons/${kind}.webp`;

/** Formato das imagens em public/assets/weapons/ (geradas por scripts/import-weapon-images.py). */
const WEAPON_IMAGE_EXT = 'webp';

/** Imagem da arma pelo id (nem toda arma tem; use weaponIconUrl como reserva). */
export const weaponImageUrl = (id: number) => `${BASE}assets/weapons/${id}.${WEAPON_IMAGE_EXT}`;

/** Peça de armadura (head, chest, arms, waist, legs) ou amuleto ("charm"). */
export const equipmentIconUrl = (kind: string) => `${ICONS}/equipment/${kind}.png`;

const ELEMENTS = new Set(['fire', 'water', 'thunder', 'ice', 'dragon']);

/** Elemento (fire, water, ...) ou status (poison, paralysis, sleep, blastblight) da arma. */
export const specialIconUrl = (type: string) => `${ICONS}/${ELEMENTS.has(type) ? 'elements' : 'status'}/${type}.png`;

/** Encaixe de arma ou de armadura, nível 1 a 3. */
export const slotIconUrl = (owner: 'weapon' | 'armor', level: number) =>
  `${ICONS}/slots/${owner}-${Math.min(3, Math.max(1, level))}.png`;

/** Selo do tipo de encaixe (espada ou capacete), recortado dos ícones de gema do monsterhunterwiki.org. */
export const slotBadgeUrl = (kind: 'weapon' | 'armor') => `${ICONS}/slots/badge-${kind}.png`;

export type StatIcon = 'attack' | 'affinity' | 'defense' | 'element' | 'decoration' | 'skills';
export const statIconUrl = (stat: StatIcon) => `${ICONS}/stats/${stat}.png`;
