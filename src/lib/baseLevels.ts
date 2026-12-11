import type { BaseLevels, SkillPair } from './types.ts';

/** Soma, por habilidade, os pontos que a arma e o amuleto fixo já garantem. */
export function baseLevels(weaponSkills: SkillPair[], charmSkills: SkillPair[]): Map<number, BaseLevels> {
  const map = new Map<number, BaseLevels>();
  const add = (pairs: SkillPair[], from: keyof BaseLevels) => {
    for (const [id, lv] of pairs) {
      const b = map.get(id) ?? { weapon: 0, charm: 0 };
      b[from] += lv;
      map.set(id, b);
    }
  };
  add(weaponSkills, 'weapon');
  add(charmSkills, 'charm');
  return map;
}
