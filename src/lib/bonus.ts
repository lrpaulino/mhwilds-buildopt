// Bônus de conjunto e de grupo: cada peça do conjunto soma 1 ponto, mas o nível só sobe quando o
// número de peças chega ao exigido por nível (ex.: conjunto nv 1 com 2 peças e nv 2 com 4).
import type { Skill } from './types.ts';

/**
 * Peças exigidas para cada nível, em ordem crescente, nos bônus de conjunto e de grupo.
 * Nas demais habilidades (ou sem o número de peças nos dados), null: o nível é a soma dos pontos.
 */
export function pieceThresholds(skill: Skill | undefined): number[] | null {
  if (!skill || (skill.kind !== 'set' && skill.kind !== 'group')) return null;
  const levels = [...skill.levels].sort((a, b) => a.level - b.level);
  if (levels.length === 0 || levels.some((l) => !l.pieces)) return null;
  return levels.map((l) => l.pieces!);
}

/** Nível ativo com `pieces` peças: quantos limiares foram atingidos. */
export function levelFromPieces(thresholds: number[], pieces: number): number {
  return thresholds.filter((t) => pieces >= t).length;
}
