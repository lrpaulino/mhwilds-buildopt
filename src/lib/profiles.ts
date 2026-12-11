// Perfis de habilidades (presets): um sugerido a partir da arma escolhida, alguns próprios de
// cada tipo de arma e outros gerais. Habilidades por id do mhdb.io, para não depender dos nomes.
import { sharpnessWithHandicraft } from './gamedata.ts';
import { AMMO_LABEL, PHIAL_LABEL, SHARPNESS_LABEL, labelOf, specialLabel, weaponKindLabel } from './labels.ts';
import type { Weapon } from './types.ts';

/** Ids das habilidades usadas nos perfis (nome em inglês no mhdb.io). */
export const S = {
  attackBoost: 72,
  weaknessExploit: 57,
  criticalBoost: 22,
  criticalEye: 3,
  agitator: 144,
  maximumMight: 99,
  burst: 95,
  adrenalineRush: 120,
  counterstrike: 81,
  offensiveGuard: 66,
  punishingDraw: 8,
  criticalDraw: 103,
  quickSheathe: 32,
  slugger: 36,
  staminaThief: 141,
  partbreaker: 129,
  focus: 60,
  chargeUp: 83,
  handicraft: 119,
  criticalElement: 82,
  criticalStatus: 68,
  guard: 59,
  guardUp: 16,
  artillery: 47,
  loadShells: 109,
  rapidMorph: 7,
  powerProlonger: 104,
  airborne: 86,
  hornMaestro: 29,
  evadeWindow: 77,
  evadeExtender: 102,
  constitution: 14,
  staminaSurge: 58,
  marathonRunner: 43,
  normalShots: 6,
  piercingShots: 94,
  spreadPowerShots: 2,
  rapidFireUp: 23,
  specialAmmoBoost: 69,
  ballistics: 53,
  openingShot: 140,
  tetradShot: 137,
  flinchFree: 108,
  evadingReload: 166,
  defenseBoost: 118,
  divineBlessing: 122,
  recoveryUp: 30,
  recoverySpeed: 31,
  freeMeal: 111,
  speedEating: 100,
  wideRange: 113,
  speedSharpening: 126,
} as const;

/** Habilidade que reforça cada elemento ou status. */
export const SPECIAL_SKILL: Record<string, number> = {
  fire: 50,
  water: 91,
  thunder: 127,
  ice: 121,
  dragon: 41,
  poison: 12,
  paralysis: 9,
  sleep: 78,
  blastblight: 40,
};

const STATUS_TYPES = new Set(['poison', 'paralysis', 'sleep', 'blastblight']);
const RANGED = new Set(['light-bowgun', 'heavy-bowgun', 'bow']);
const BOWGUNS = new Set(['light-bowgun', 'heavy-bowgun']);
/** Armas de golpes rápidos, em que o dano elemental pesa mais que o bruto. */
const FAST = new Set(['dual-blades', 'sword-shield', 'bow', 'insect-glaive', 'light-bowgun']);
/** Afinidade a partir da qual Reforço Crítico vem antes de Olho Crítico. */
const HIGH_AFFINITY = 10;
const MAX_SKILLS = 8;

export interface Profile {
  id: string;
  label: string;
  /** Categoria de habilidade (ícone) ou "weapon" para o ícone do tipo de arma. */
  icon: string;
  /** Explicação curta, mostrada na dica. */
  hint: string;
  /** Em ordem de prioridade. */
  skills: number[];
}

export interface ProfileGroup {
  title: string;
  profiles: Profile[];
}

const unique = (ids: (number | undefined | false)[]) =>
  [...new Set(ids.filter((id): id is number => typeof id === 'number'))].slice(0, MAX_SKILLS);

/** Elemento ou status que a arma usa sem habilidade extra (ignora o oculto). */
export const activeSpecial = (w: Weapon | null) => w?.specials.find((s) => !s.hidden) ?? null;

/** Ordem das habilidades de crítico conforme a afinidade da arma. */
const critSkills = (w: Weapon | null) =>
  (w?.affinity ?? 0) < HIGH_AFFINITY
    ? [S.criticalEye, S.weaknessExploit, S.criticalBoost]
    : [S.weaknessExploit, S.criticalBoost, S.criticalEye];

/** Base de dano conforme o tipo de dano da arma (bruto, elemento ou status). */
export function damageSkills(w: Weapon | null, kind: string): number[] {
  const sp = activeSpecial(w);
  if (!sp) return unique([S.attackBoost, ...critSkills(w), S.agitator]);
  const own = SPECIAL_SKILL[sp.type];
  if (STATUS_TYPES.has(sp.type)) return unique([own, S.criticalStatus, ...critSkills(w), S.attackBoost]);
  return unique([own, FAST.has(kind) && S.criticalElement, ...critSkills(w), S.attackBoost]);
}

/** O Artesanato leva o fio a uma cor melhor (branco ou roxo)? */
export function handicraftReachesWhite(w: Weapon | null): boolean {
  if (!w?.sharpness || !w.handicraft?.length) return false;
  const full = sharpnessWithHandicraft(w.sharpness, w.handicraft);
  return full[5] > w.sharpness[5] || full[6] > w.sharpness[6];
}

const SHOT_SKILL: Record<string, number> = {
  normal: S.normalShots,
  pierce: S.piercingShots,
  spread: S.spreadPowerShots,
};

/** Munição principal do fuzilarco: a de maior nível, preferindo disparo rápido e mais capacidade. */
export function mainAmmo(w: Weapon | null) {
  const shots = (w?.ammo ?? []).filter((a) => a.kind in SHOT_SKILL);
  shots.sort((a, b) => b.level - a.level || Number(b.rapid) - Number(a.rapid) || b.capacity - a.capacity);
  return shots[0] ?? null;
}

const shotSkill = (w: Weapon | null) => SHOT_SKILL[mainAmmo(w)?.kind ?? 'normal'];

/** Perfil montado a partir dos dados da arma escolhida. */
export function suggestedProfile(w: Weapon): Profile {
  const kind = w.kind;
  const why: string[] = [];
  const sp = activeSpecial(w);
  if (!sp) why.push('sem elemento: dano bruto');
  else why.push(`${specialLabel(sp.type)}: reforça o ${STATUS_TYPES.has(sp.type) ? 'status' : 'elemento'}`);
  why.push(
    w.affinity < HIGH_AFFINITY
      ? `afinidade ${w.affinity}%: Olho Crítico primeiro`
      : `afinidade ${w.affinity}%: Reforço Crítico primeiro`,
  );

  let lead: (number | false)[] = [];
  let tail: (number | false)[] = [];
  switch (kind) {
    case 'great-sword':
      tail = [S.focus];
      break;
    case 'dual-blades':
      tail = [S.constitution];
      break;
    case 'hammer':
      tail = [S.slugger];
      break;
    case 'hunting-horn':
      tail = [S.hornMaestro];
      break;
    case 'lance':
      lead = [S.guard];
      tail = [S.offensiveGuard];
      break;
    case 'gunlance':
      lead = [S.artillery];
      tail = [S.guard];
      why.push('lançarma: Artilharia fortalece os projéteis');
      break;
    case 'switch-axe':
      tail = [S.rapidMorph, S.powerProlonger];
      break;
    case 'charge-blade': {
      const impact = w.phial?.type === 'impact';
      lead = impact ? [S.artillery] : [];
      tail = [S.rapidMorph, !impact && S.powerProlonger];
      if (w.phial) why.push(`frasco ${labelOf(PHIAL_LABEL, w.phial.type)}${impact ? ': Artilharia' : ''}`);
      break;
    }
    case 'insect-glaive':
      tail = [S.powerProlonger];
      break;
    case 'light-bowgun':
    case 'heavy-bowgun': {
      const ammo = mainAmmo(w);
      lead = [shotSkill(w), kind === 'light-bowgun' && ammo?.rapid && S.rapidFireUp];
      if (ammo) {
        why.push(
          `munição principal: ${labelOf(AMMO_LABEL, ammo.kind)} nv ${ammo.level}${ammo.rapid ? ' (rápida)' : ''}`,
        );
      }
      break;
    }
    case 'bow':
      lead = [S.normalShots];
      tail = [S.constitution];
      break;
  }
  const handicraft = !RANGED.has(kind) && handicraftReachesWhite(w);
  if (handicraft) {
    const full = sharpnessWithHandicraft(w.sharpness!, w.handicraft!);
    why.push(`fio: Artesanato chega ao ${SHARPNESS_LABEL[full[6] > 0 ? 6 : 5].toLowerCase()}`);
  }
  return {
    id: 'suggested',
    label: 'Sugerido',
    icon: 'weapon',
    hint: `Para ${w.name}: ${why.join('; ')}.`,
    skills: unique([...lead, ...damageSkills(w, kind), ...tail, handicraft && S.handicraft]),
  };
}

type KindProfile = Omit<Profile, 'skills'> & { skills: (dmg: number[], w: Weapon | null) => (number | false)[] };

/** Perfis próprios de cada tipo de arma. `dmg` é a base de dano da arma escolhida. */
const KIND_PROFILES: Record<string, KindProfile[]> = {
  'great-sword': [
    {
      id: 'charge',
      label: 'Carga',
      icon: 'attack',
      hint: 'Golpes carregados: Foco acelera a carga.',
      skills: (d) => [S.focus, ...d],
    },
    {
      id: 'draw',
      label: 'Saque',
      icon: 'affinity',
      hint: 'Golpe de saque e guarda rápida da lâmina.',
      skills: () => [S.criticalDraw, S.punishingDraw, S.quickSheathe, S.criticalBoost, S.attackBoost],
    },
  ],
  'long-sword': [
    {
      id: 'offense',
      label: 'Ofensivo',
      icon: 'attack',
      hint: 'Dano constante e medidor de espírito por mais tempo.',
      skills: (d) => [...d, S.powerProlonger, S.maximumMight],
    },
    {
      id: 'iai',
      label: 'Iai (saque)',
      icon: 'affinity',
      hint: 'Estilo de saque e guarda rápida.',
      skills: () => [S.criticalDraw, S.quickSheathe, S.punishingDraw, S.criticalBoost, S.weaknessExploit],
    },
    {
      id: 'evade',
      label: 'Esquiva',
      icon: 'utility',
      hint: 'Esquivas precisas com bônus de ataque.',
      skills: (d) => [S.evadeWindow, S.adrenalineRush, ...d],
    },
  ],
  'sword-shield': [
    {
      id: 'offense',
      label: 'Ofensivo',
      icon: 'attack',
      hint: 'Golpes rápidos e contínuos.',
      skills: (d) => [...d, S.burst],
    },
    {
      id: 'stun',
      label: 'Atordoar',
      icon: 'offense',
      hint: 'Escudo e golpes na cabeça para atordoar e exaurir.',
      skills: (d) => [S.slugger, S.staminaThief, ...d],
    },
    {
      id: 'support',
      label: 'Suporte',
      icon: 'item',
      hint: 'Usa itens sem guardar a arma: cura e efeitos para o grupo.',
      skills: () => [S.wideRange, S.freeMeal, S.speedEating, S.recoveryUp, S.divineBlessing],
    },
  ],
  'dual-blades': [
    {
      id: 'evade',
      label: 'Esquiva',
      icon: 'utility',
      hint: 'Mais invencibilidade e distância nas esquivas.',
      skills: (d) => [S.evadeWindow, S.evadeExtender, S.adrenalineRush, ...d],
    },
    {
      id: 'stamina',
      label: 'Fôlego',
      icon: 'stamina',
      hint: 'Modo demoníaco por mais tempo: menos gasto e mais recuperação de vigor.',
      skills: (d) => [S.constitution, S.staminaSurge, S.marathonRunner, ...d],
    },
    {
      id: 'burst',
      label: 'Rajada',
      icon: 'offense',
      hint: 'Muitos golpes seguidos aumentam ataque e elemento.',
      skills: (d) => [S.burst, ...d],
    },
  ],
  hammer: [
    {
      id: 'stun',
      label: 'Atordoar',
      icon: 'offense',
      hint: 'Golpes na cabeça e carga mais forte.',
      skills: (d) => [S.slugger, S.chargeUp, S.focus, ...d],
    },
    {
      id: 'offense',
      label: 'Ofensivo',
      icon: 'attack',
      hint: 'Dano máximo com ataques carregados.',
      skills: (d) => [...d, S.chargeUp],
    },
    {
      id: 'parts',
      label: 'Quebra-partes',
      icon: 'attack',
      hint: 'Quebrar partes e abrir feridas.',
      skills: (d) => [S.partbreaker, S.slugger, ...d],
    },
  ],
  'hunting-horn': [
    {
      id: 'support',
      label: 'Suporte',
      icon: 'item',
      hint: 'Melodias por mais tempo e cura para o grupo.',
      skills: () => [S.hornMaestro, S.wideRange, S.recoveryUp, S.divineBlessing, S.freeMeal],
    },
    {
      id: 'offense',
      label: 'Ofensivo',
      icon: 'attack',
      hint: 'Dano, mantendo as melodias ativas.',
      skills: (d) => [...d, S.hornMaestro],
    },
    {
      id: 'stun',
      label: 'Atordoar',
      icon: 'offense',
      hint: 'Golpes de impacto na cabeça.',
      skills: (d) => [S.slugger, S.hornMaestro, ...d],
    },
  ],
  lance: [
    {
      id: 'defense',
      label: 'Defensivo',
      icon: 'defense',
      hint: 'Bloquear tudo: menos recuo, menos dano e golpes impossíveis de bloquear.',
      skills: () => [S.guard, S.guardUp, S.offensiveGuard, S.defenseBoost, S.divineBlessing, S.recoveryUp],
    },
    {
      id: 'offense',
      label: 'Ofensivo',
      icon: 'attack',
      hint: 'Contra-ataques após bloqueio perfeito.',
      skills: (d) => [S.offensiveGuard, S.guard, ...d],
    },
  ],
  gunlance: [
    {
      id: 'shelling',
      label: 'Artilharia',
      icon: 'offense',
      hint: 'Projéteis e Fogo de Wyvern mais fortes, mais munição.',
      skills: () => [S.artillery, S.loadShells, S.guard, S.attackBoost, S.agitator],
    },
    {
      id: 'defense',
      label: 'Defensivo',
      icon: 'defense',
      hint: 'Bloquear tudo e contra-atacar.',
      skills: () => [S.guard, S.guardUp, S.offensiveGuard, S.defenseBoost, S.divineBlessing],
    },
    {
      id: 'blade',
      label: 'Corte',
      icon: 'attack',
      hint: 'Dano da lâmina em vez dos projéteis.',
      skills: (d) => [...d, S.guard, S.offensiveGuard],
    },
  ],
  'switch-axe': [
    {
      id: 'morph',
      label: 'Transformação',
      icon: 'offense',
      hint: 'Troca de modo mais rápida e modo amplificado por mais tempo.',
      skills: (d) => [S.rapidMorph, S.powerProlonger, S.focus, ...d],
    },
    {
      id: 'offense',
      label: 'Ofensivo',
      icon: 'attack',
      hint: 'Dano contínuo no modo espada.',
      skills: (d) => [...d, S.powerProlonger, S.burst],
    },
  ],
  'charge-blade': [
    {
      id: 'impact',
      label: 'Frasco de impacto',
      icon: 'offense',
      hint: 'Explosões dos frascos (melhor com frasco de impacto).',
      skills: () => [S.artillery, S.loadShells, S.rapidMorph, S.focus, S.guard, S.attackBoost],
    },
    {
      id: 'element',
      label: 'Frasco elemental',
      icon: 'element',
      hint: 'Dano elemental e escudo carregado por mais tempo.',
      skills: (d) => [S.rapidMorph, S.powerProlonger, ...d],
    },
    {
      id: 'guard',
      label: 'Bloqueio',
      icon: 'defense',
      hint: 'Guarda forte e contra-ataque.',
      skills: (d) => [S.guard, S.guardUp, S.offensiveGuard, ...d],
    },
  ],
  'insect-glaive': [
    {
      id: 'aerial',
      label: 'Aéreo',
      icon: 'utility',
      hint: 'Ataques no ar e vigor para saltar.',
      skills: (d) => [S.airborne, S.constitution, S.staminaSurge, ...d],
    },
    {
      id: 'offense',
      label: 'Ofensivo',
      icon: 'attack',
      hint: 'Extratos por mais tempo e dano no chão.',
      skills: (d) => [S.powerProlonger, ...d, S.burst],
    },
  ],
  'light-bowgun': [
    {
      id: 'rapid',
      label: 'Disparo rápido',
      icon: 'ranged',
      hint: 'Munição principal em disparo rápido.',
      skills: (d, w) => [S.rapidFireUp, shotSkill(w), ...d, S.openingShot],
    },
    {
      id: 'special',
      label: 'Munição especial',
      icon: 'ranged',
      hint: 'Munição especial e explosivos mais fortes.',
      skills: (d) => [S.specialAmmoBoost, S.artillery, ...d],
    },
    {
      id: 'mobile',
      label: 'Mobilidade',
      icon: 'utility',
      hint: 'Recarregar esquivando e esquivas mais seguras.',
      skills: (d, w) => [S.evadingReload, S.evadeWindow, S.evadeExtender, shotSkill(w), ...d],
    },
  ],
  'heavy-bowgun': [
    {
      id: 'ammo',
      label: 'Munição',
      icon: 'ranged',
      hint: 'Munição principal no alcance ideal.',
      skills: (d, w) => [shotSkill(w), S.ballistics, S.openingShot, S.tetradShot, ...d],
    },
    {
      id: 'special',
      label: 'Munição especial',
      icon: 'ranged',
      hint: 'Munição especial e explosivos mais fortes.',
      skills: (d) => [S.specialAmmoBoost, S.artillery, ...d],
    },
    {
      id: 'guard',
      label: 'Defensivo',
      icon: 'defense',
      hint: 'Bloquear com o escudo e não ser interrompido.',
      skills: (_d, w) => [S.guard, S.guardUp, S.flinchFree, S.defenseBoost, shotSkill(w)],
    },
  ],
  bow: [
    {
      id: 'shots',
      label: 'Disparos',
      icon: 'ranged',
      hint: 'Flechas carregadas, Disparo Potente e vigor de sobra.',
      skills: (d) => [S.normalShots, S.spreadPowerShots, S.constitution, S.staminaSurge, ...d],
    },
    {
      id: 'pierce',
      label: 'Perfurante',
      icon: 'ranged',
      hint: 'Perfurador de Dragão e Mil Dragões.',
      skills: (d) => [S.piercingShots, S.specialAmmoBoost, ...d],
    },
    {
      id: 'stamina',
      label: 'Fôlego',
      icon: 'stamina',
      hint: 'Esquivar e carregar sem ficar sem vigor.',
      skills: (d) => [S.constitution, S.staminaSurge, S.marathonRunner, S.evadeWindow, ...d],
    },
  ],
};

function generalProfiles(kind: string): Profile[] {
  const comfort = RANGED.has(kind)
    ? [S.flinchFree, S.freeMeal, S.speedEating, BOWGUNS.has(kind) ? S.evadingReload : S.marathonRunner]
    : [S.flinchFree, S.freeMeal, S.speedEating, S.speedSharpening];
  return [
    {
      id: 'survival',
      label: 'Sobrevivência',
      icon: 'defense',
      hint: 'Mais defesa e cura.',
      skills: [S.defenseBoost, S.divineBlessing, S.recoveryUp, S.recoverySpeed],
    },
    {
      id: 'mobility',
      label: 'Mobilidade',
      icon: 'stamina',
      hint: 'Esquivas melhores e vigor.',
      skills: [S.evadeWindow, S.evadeExtender, S.constitution, S.staminaSurge],
    },
    {
      id: 'comfort',
      label: 'Conforto',
      icon: 'utility',
      hint: 'Menos interrupções e itens mais rápidos.',
      skills: comfort,
    },
  ];
}

/** Grupos de perfis para o tipo de arma (e a arma escolhida, se houver). */
export function profileGroups(kind: string, weapon: Weapon | null): ProfileGroup[] {
  const w = weapon?.kind === kind ? weapon : null;
  const dmg = damageSkills(w, kind);
  const kindProfiles = (KIND_PROFILES[kind] ?? []).map(({ skills, ...p }) => ({
    ...p,
    skills: unique(skills(dmg, w)),
  }));
  return [
    { title: weaponKindLabel(kind), profiles: [...(w ? [suggestedProfile(w)] : []), ...kindProfiles] },
    { title: 'Gerais', profiles: generalProfiles(kind) },
  ];
}
