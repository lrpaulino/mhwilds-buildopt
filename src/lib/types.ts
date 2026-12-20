/** Par [id da habilidade, nível]. */
export type SkillPair = [number, number];

/** Habilidade de arma, de armadura, bônus de conjunto ou de grupo. */
export type SkillKind = 'weapon' | 'armor' | 'set' | 'group';

export interface SkillLevel {
  level: number;
  /** Efeito deste nível. */
  description: string;
  /** Nome do efeito (bônus de conjunto e de grupo). */
  name?: string;
  /** Peças exigidas (bônus de conjunto e de grupo). */
  pieces?: number;
}

export interface Skill {
  id: number;
  name: string;
  description: string;
  iconKind: string;
  kind: SkillKind;
  maxLevel: number;
  levels: SkillLevel[];
}

export interface WeaponSpecial {
  /** Elemento (fire, water, ...) ou status (poison, blast, ...). */
  type: string;
  value: number;
  /** Elemento oculto (exige Despertar/Free Element para ativar). */
  hidden: boolean;
}

export interface Weapon {
  id: number;
  name: string;
  kind: string;
  rarity: number;
  attack: number;
  affinity: number;
  specials: WeaponSpecial[];
  slots: number[];
  skills: SkillPair[];
  /** Árvore de forja (ex.: "Árvore de Rathian"). */
  series?: string;
  /** Fio base em pontos, por cor: vermelho, laranja, amarelo, verde, azul, branco, roxo (armas de corte). */
  sharpness?: number[];
  /** Níveis de Artesanato que vão para a última cor do fio e as seguintes (cada nível vale 10 pontos). */
  handicraft?: number[];
  /** Lançarma: tipo e nível do projétil. */
  shell?: { type: string; level: number };
  /** Transmachado e Lâmina Dínamo: tipo do frasco (e dano, quando houver). */
  phial?: { type: string; value: number | null };
  /** Glaive Inseto. */
  kinsectLevel?: number;
  /** Fuzilarcos: munições disponíveis. */
  ammo?: WeaponAmmo[];
  /** Fuzilarco: munição especial (wyvernheart, adhesive, ...). */
  specialAmmo?: string;
  /** Arco: revestimentos. */
  coatings?: string[];
  /** Berrante: nomes das melodias. */
  songs?: string[];
}

export interface WeaponAmmo {
  kind: string;
  level: number;
  capacity: number;
  /** Disparo rápido (Fuzilarco Leve). */
  rapid: boolean;
}

export type ArmorKind = 'head' | 'chest' | 'arms' | 'waist' | 'legs';

export interface Armor {
  id: number;
  name: string;
  kind: ArmorKind;
  slots: number[];
  skills: SkillPair[];
}

/** Encaixe de amuleto: aceita gemas de arma ou de armadura até o tamanho dado. */
export interface CharmSlot {
  kind: 'weapon' | 'armor';
  size: number;
}

export interface Charm {
  id: number;
  name: string;
  skills: SkillPair[];
  /** Só no amuleto aleatório cadastrado pelo jogador. */
  slots?: CharmSlot[];
}

export interface Decoration {
  id: number;
  name: string;
  kind: 'weapon' | 'armor';
  slot: number;
  skills: SkillPair[];
}

/** Multiplicadores de dano de uma parte (0..1, 0,45 = 45). */
export interface Hitzones {
  slash: number;
  blunt: number;
  pierce: number;
  fire: number;
  water: number;
  thunder: number;
  ice: number;
  dragon: number;
}

export interface MonsterPart {
  /** Identificador da parte no mhdb.io (head, tail, ...). */
  key: string;
  name: string;
  hitzones: Hitzones;
}

export interface Monster {
  /** game_id do mhdb.io. */
  id: number;
  name: string;
  species: string;
  /** Fraquezas elementais, com nível de 1 a 3 (estrelas). */
  weaknesses: { element: string; level: number }[];
  parts: MonsterPart[];
}

export interface GameData {
  /** Formato do arquivo (ver DATA_SCHEMA em gamedata.ts). */
  schema: number;
  /** Versão dos dados no mhdb.io (GET /version). */
  version: string;
  source: string;
  fetchedAt: string;
  skills: Skill[];
  weapons: Weapon[];
  armor: Armor[];
  charms: Charm[];
  decorations: Decoration[];
  /** Monstros grandes, com os hitzones de cada parte. */
  monsters: Monster[];
}

/** Pontos que a arma e o amuleto fixo já dão a uma habilidade. */
export interface BaseLevels {
  weapon: number;
  charm: number;
}

export interface TargetSkill {
  id: number;
  /** Nível mínimo exigido (restrição rígida); null = sem restrição. */
  minLevel: number | null;
}

export interface OptimizeRequest {
  /** Em ordem decrescente de prioridade. */
  targets: TargetSkill[];
  weaponId: number;
  charmId: number | null;
  /** Peças de armadura que não podem ser usadas. */
  excludedArmor?: number[];
  /** Peças de armadura obrigatórias (no máximo uma por tipo). */
  lockedArmor?: number[];
  /** Amuletos que não podem ser escolhidos (ignorado com amuleto fixo). */
  excludedCharms?: number[];
  /** Amuleto aleatório do jogador: entra como mais um amuleto, que charmId pode fixar. */
  customCharm?: Charm | null;
  /**
   * Modo dano: valor de cada nível de uma habilidade no objetivo (índice 0 = nível 1). Com pesos,
   * as habilidades alvo deixam de pontuar por prioridade e passam a valer só como níveis mínimos.
   * Cria as variáveis g{id}_{nível} usadas pelo modelo de dano.
   */
  levelWeights?: Record<number, number[]>;
}

export interface SlotEntry {
  slotSize: number;
  /** Tipo de gema aceito (só nos encaixes do amuleto, que podem ser de arma ou de armadura). */
  kind?: 'weapon' | 'armor';
  decoration: { id: number; name: string; slot: number } | null;
}

export interface NamedLevel {
  name: string;
  level: number;
}

export interface EquipResult {
  id: number;
  name: string;
  kind: string;
  slots: SlotEntry[];
  skills: NamedLevel[];
}

export type SourceType = 'weapon_native' | 'armor_native' | 'charm_native' | 'decoration';
export type SkillStatus = 'target_acquired' | 'target_unacquired' | 'extra_acquired';

export interface SkillSummary {
  id: number;
  name: string;
  iconKind: string;
  /** Nível ativo. Nos bônus de conjunto e de grupo, vem do número de peças (ver Skill.levels[].pieces). */
  level: number;
  /** Soma dos pontos de todas as fontes; nos bônus de conjunto e de grupo, o número de peças. */
  rawLevel: number;
  maxLevel: number;
  /** Pontos além do máximo (sempre 0 nos bônus de conjunto e de grupo). */
  overflow: number;
  minRequired: number | null;
  isTarget: boolean;
  priority: number | null;
  status: SkillStatus;
  sources: SkillSource[];
}

export interface SkillSource {
  source: string;
  level: number;
  type: SourceType;
  /** Tipo da arma, peça da armadura ("head", ...), "charm", ou onde a gema está ("weapon" | "armor"). */
  kind: string;
  /** Tamanho da gema (apenas para type = "decoration"). */
  slot?: number;
}

export interface OptimizeResult {
  weapon: EquipResult;
  armor: EquipResult[];
  charm: { id: number; name: string; skills: NamedLevel[]; slots: SlotEntry[] } | null;
  skills: SkillSummary[];
  status: string;
  solveMs: number;
}
