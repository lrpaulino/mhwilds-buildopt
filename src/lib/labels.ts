// Nomes em pt-BR conforme os textos do próprio jogo (descrições de habilidades no mhdb.io).
export const WEAPON_KINDS: { kind: string; label: string }[] = [
  { kind: 'great-sword', label: 'Espadão' },
  { kind: 'long-sword', label: 'Espada Longa' },
  { kind: 'sword-shield', label: 'Espada e Escudo' },
  { kind: 'dual-blades', label: 'Duplas-lâminas' },
  { kind: 'hammer', label: 'Martelo' },
  { kind: 'hunting-horn', label: 'Berrante' },
  { kind: 'lance', label: 'Lança' },
  { kind: 'gunlance', label: 'Lançarma' },
  { kind: 'switch-axe', label: 'Transmachado' },
  { kind: 'charge-blade', label: 'Lâmina Dínamo' },
  { kind: 'insect-glaive', label: 'Glaive Inseto' },
  { kind: 'light-bowgun', label: 'Fuzilarco Leve' },
  { kind: 'heavy-bowgun', label: 'Fuzilarco Pesado' },
  { kind: 'bow', label: 'Arco' },
];

const KIND_LABEL = new Map(WEAPON_KINDS.map((k) => [k.kind, k.label]));
export const weaponKindLabel = (kind: string) => KIND_LABEL.get(kind) ?? kind;

export const ARMOR_KIND_LABEL: Record<string, string> = {
  head: 'Cabeça',
  chest: 'Peito',
  arms: 'Braços',
  waist: 'Cintura',
  legs: 'Pernas',
};

export const SPECIAL_LABEL: Record<string, string> = {
  fire: 'Fogo',
  water: 'Água',
  thunder: 'Raio',
  ice: 'Gelo',
  dragon: 'Dragão',
  poison: 'Veneno',
  paralysis: 'Paralisia',
  sleep: 'Sono',
  blastblight: 'Explosão',
};

export const specialLabel = (type: string) => SPECIAL_LABEL[type] ?? type;

export const SHARPNESS_LABEL = ['Vermelho', 'Laranja', 'Amarelo', 'Verde', 'Azul', 'Branco', 'Roxo'];

export const PHIAL_LABEL: Record<string, string> = {
  impact: 'Impacto',
  element: 'Elemental',
  power: 'Força',
  poison: 'Veneno',
  exhaust: 'Exaustão',
  dragon: 'Dragão',
  paralyze: 'Paralisia',
};

export const SHELL_LABEL: Record<string, string> = { normal: 'Normal', wide: 'Amplo', long: 'Longo' };

export const COATING_LABEL: Record<string, string> = {
  'close-range': 'Curto alcance',
  power: 'Força',
  pierce: 'Perfuração',
  paralysis: 'Paralisia',
  poison: 'Veneno',
  sleep: 'Sono',
  blast: 'Explosão',
  exhaust: 'Exaustão',
};

export const AMMO_LABEL: Record<string, string> = {
  normal: 'Normal',
  pierce: 'Perfurante',
  spread: 'Dispersante',
  slicing: 'Cortante',
  sticky: 'Adesiva',
  cluster: 'Fragmentação',
  wyvern: 'Wyvern',
  flaming: 'Fogo',
  water: 'Água',
  thunder: 'Raio',
  freeze: 'Gelo',
  dragon: 'Dragão',
  poison: 'Veneno',
  paralysis: 'Paralisia',
  sleep: 'Sono',
  exhaust: 'Exaustão',
  recover: 'Cura',
  demon: 'Demônio',
  armor: 'Armadura',
  tranq: 'Tranquilizante',
};

export const SPECIAL_AMMO_LABEL: Record<string, string> = { adhesive: 'Adesiva', wyvernblast: 'Explosão Wyvern' };

/** Rótulo de um dicionário, ou o próprio valor quando não houver tradução. */
export const labelOf = (dict: Record<string, string>, key: string) => dict[key] ?? key;
