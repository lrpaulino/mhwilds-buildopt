// Alcance das habilidades antes de otimizar: com a arma, o amuleto fixo e as peças travadas ou
// excluídas, até que nível cada habilidade pode chegar? Habilidades de arma só vêm da arma e das
// gemas de arma; as de armadura, das armaduras, amuletos e gemas de armadura. Aqui só entram
// limites certos: se o aviso aparece, nenhuma build atende o pedido.
import { levelFromPieces, pieceThresholds } from './bonus.ts';
import type { Armor, Charm, Decoration, GameData, Skill, SkillPair, TargetSkill, Weapon } from './types.ts';

/** Onde uma habilidade pode aparecer nos dados. */
type Source = 'weapon' | 'weaponDeco' | 'armor' | 'armorDeco' | 'charm';

export interface ReachRules {
  weapon: Weapon | null;
  /** Amuleto fixo (null: o otimizador escolhe). */
  charm: Charm | null;
  lockedArmor: Iterable<number>;
  excludedArmor: ReadonlySet<number>;
  excludedCharms: ReadonlySet<number>;
  /** Amuleto aleatório do jogador, candidato junto com os do jogo. */
  customCharm?: Charm | null;
}

/** Maior nível que cada fonte permitida pode dar a uma habilidade, isoladamente. */
export interface ReachLimit {
  weapon: number;
  weaponDecos: number;
  charm: number;
  /** Peças de armadura com as gemas que cabem nelas (nos bônus de conjunto e de grupo, o número de peças). */
  armor: number;
  /** Soma, limitada ao nível máximo da habilidade (nos bônus, o nível que essas peças ativam). */
  max: number;
}

export interface ReachWarning {
  /** `none`: nenhum nível é alcançável; `level`: não chega ao nível exigido. */
  kind: 'none' | 'level';
  /** Maior nível alcançável. */
  max: number;
  message: string;
}

const SLOT_SIZES = 3;

const listPt = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`);
const levelOf = (pairs: SkillPair[], id: number) => pairs.reduce((n, [sid, lv]) => (sid === id ? n + lv : n), 0);

/** Maior nível de cada habilidade por tamanho de encaixe (índice 1..3), entre as gemas de um tipo. */
function bestDecoBySlot(decos: Decoration[]): Map<number, number[]> {
  const best = new Map<number, number[]>();
  for (const d of decos) {
    for (const [sid, lv] of d.skills) {
      let row = best.get(sid);
      if (!row) best.set(sid, (row = Array<number>(SLOT_SIZES + 1).fill(0)));
      for (let size = d.slot; size <= SLOT_SIZES; size++) row[size] = Math.max(row[size], lv);
    }
  }
  return best;
}

export class SkillReach {
  private skillById = new Map<number, Skill>();
  private sources = new Map<number, Set<Source>>();
  private weaponDecos: Decoration[];
  private bestWeaponDeco: Map<number, number[]>;
  private bestArmorDeco: Map<number, number[]>;
  private armorByKind = new Map<string, Armor[]>();
  private charms: Charm[];

  constructor(data: GameData) {
    for (const s of data.skills) this.skillById.set(s.id, s);
    const add = (pairs: SkillPair[], src: Source) => {
      for (const [sid] of pairs) {
        let set = this.sources.get(sid);
        if (!set) this.sources.set(sid, (set = new Set()));
        set.add(src);
      }
    };
    data.weapons.forEach((w) => add(w.skills, 'weapon'));
    data.armor.forEach((a) => add(a.skills, 'armor'));
    data.charms.forEach((c) => add(c.skills, 'charm'));
    data.decorations.forEach((d) => add(d.skills, d.kind === 'weapon' ? 'weaponDeco' : 'armorDeco'));

    this.weaponDecos = data.decorations.filter((d) => d.kind === 'weapon');
    this.bestWeaponDeco = bestDecoBySlot(this.weaponDecos);
    this.bestArmorDeco = bestDecoBySlot(data.decorations.filter((d) => d.kind === 'armor'));
    for (const a of data.armor) {
      const list = this.armorByKind.get(a.kind) ?? [];
      list.push(a);
      this.armorByKind.set(a.kind, list);
    }
    this.charms = data.charms;
  }

  private src(id: number): Set<Source> {
    return this.sources.get(id) ?? new Set();
  }

  /** A habilidade só vem da arma e das gemas de arma. */
  private weaponOnly(id: number): boolean {
    const s = this.src(id);
    return s.size > 0 && [...s].every((x) => x === 'weapon' || x === 'weaponDeco');
  }

  /** Limite de cada habilidade com as regras atuais. */
  limits(rules: ReachRules): Map<number, ReachLimit> {
    const { weapon, charm } = rules;
    const out = new Map<number, ReachLimit>();
    const get = (id: number) => {
      let l = out.get(id);
      if (!l) out.set(id, (l = { weapon: 0, weaponDecos: 0, charm: 0, armor: 0, max: 0 }));
      return l;
    };

    if (weapon) {
      for (const [sid, lv] of weapon.skills) get(sid).weapon += lv;
      for (const [sid, row] of this.bestWeaponDeco) {
        const lv = weapon.slots.reduce((n, size) => n + row[Math.min(size, SLOT_SIZES)], 0);
        if (lv > 0) get(sid).weaponDecos = lv;
      }
    }

    // Amuleto: as habilidades dele mais as melhores gemas nos encaixes dele (o fixo, ou o melhor candidato)
    const candidates = charm
      ? [charm]
      : [...this.charms, ...(rules.customCharm ? [rules.customCharm] : [])].filter(
          (c) => !rules.excludedCharms.has(c.id),
        );
    for (const c of candidates) {
      const lv = new Map<number, number>();
      for (const [sid, n] of c.skills) lv.set(sid, (lv.get(sid) ?? 0) + n);
      for (const slot of c.slots ?? []) {
        for (const [sid, row] of slot.kind === 'weapon' ? this.bestWeaponDeco : this.bestArmorDeco) {
          if (row[slot.size] > 0) lv.set(sid, (lv.get(sid) ?? 0) + row[slot.size]);
        }
      }
      for (const [sid, n] of lv) get(sid).charm = Math.max(get(sid).charm, n);
    }

    // Por tipo de peça: a melhor peça permitida, com as melhores gemas nos encaixes dela
    const locked = new Set(rules.lockedArmor);
    for (const pieces of this.armorByKind.values()) {
      const lockedPiece = pieces.find((a) => locked.has(a.id));
      const allowed = lockedPiece ? [lockedPiece] : pieces.filter((a) => !rules.excludedArmor.has(a.id));
      const best = new Map<number, number>();
      for (const a of allowed) {
        const lv = new Map<number, number>();
        for (const [sid, n] of a.skills) lv.set(sid, (lv.get(sid) ?? 0) + n);
        if (a.slots.length) {
          for (const [sid, row] of this.bestArmorDeco) {
            const n = a.slots.reduce((sum, size) => sum + row[Math.min(size, SLOT_SIZES)], 0);
            if (n > 0) lv.set(sid, (lv.get(sid) ?? 0) + n);
          }
        }
        for (const [sid, n] of lv) best.set(sid, Math.max(best.get(sid) ?? 0, n));
      }
      for (const [sid, n] of best) get(sid).armor += n;
    }

    for (const [sid, l] of out) {
      const skill = this.skillById.get(sid);
      const maxLevel = skill?.maxLevel ?? Infinity;
      const points = l.weapon + l.weaponDecos + l.charm + l.armor;
      // Bônus de conjunto/grupo: uma peça por tipo, e o nível só sobe com as peças exigidas
      const thresholds = pieceThresholds(skill);
      l.max = Math.min(maxLevel, thresholds ? levelFromPieces(thresholds, points) : points);
    }
    return out;
  }

  /**
   * Habilidades que não chegam a nenhum nível com as regras atuais, com o motivo.
   * Sem arma escolhida, as que vêm da arma ficam de fora (ainda não dá para saber).
   */
  unreachable(rules: ReachRules, limits = this.limits(rules)): Map<number, ReachWarning> {
    const out = new Map<number, ReachWarning>();
    for (const s of this.skillById.values()) {
      if (!rules.weapon && this.hasWeaponSource(s.id)) continue;
      const l = limits.get(s.id);
      if ((l?.max ?? 0) > 0) continue;
      out.set(s.id, { kind: 'none', max: 0, message: this.noneReason(s, rules, l) });
    }
    return out;
  }

  /** Avisos para a lista de prioridades: o que não sai, ou não chega ao nível exigido. */
  check(rules: ReachRules, targets: TargetSkill[], limits = this.limits(rules)): Map<number, ReachWarning> {
    const out = new Map<number, ReachWarning>();
    const slotted: { id: number; need: number; required: number }[] = [];

    for (const t of targets) {
      const s = this.skillById.get(t.id);
      if (!s) continue;
      if (!rules.weapon && this.hasWeaponSource(t.id)) continue;
      const required = Math.max(1, Math.min(t.minLevel ?? 1, s.maxLevel));
      const l = limits.get(t.id);
      const max = l?.max ?? 0;
      if (max === 0) {
        out.set(t.id, { kind: 'none', max, message: this.noneReason(s, rules, l) });
      } else if (max < required) {
        const thresholds = pieceThresholds(s);
        out.set(t.id, {
          kind: 'level',
          max,
          message: thresholds
            ? `Pede nível ${required}, que exige ${thresholds[Math.min(required, thresholds.length) - 1]} peças, mas só ${piecesText(l!)} ` +
              `${s.kind === 'set' ? 'do conjunto' : 'do grupo'} cabem na build, e elas ativam no máximo o nível ${max}. ` +
              'Assim a otimização não tem solução.'
            : `Pede nível ${required}, mas dá para chegar no máximo a ${max} (${this.parts(t.id, l!)}). ` +
              'Assim a otimização não tem solução.',
        });
      } else if (rules.weapon && this.weaponOnly(t.id) && !l?.charm) {
        // Com o amuleto dando a habilidade (ou encaixes de arma), a conta só com a arma não vale
        const need = required - (l?.weapon ?? 0);
        if (need > 0) slotted.push({ id: t.id, need, required });
      }
    }

    // Habilidades de arma disputam os mesmos encaixes. O otimizador atende primeiro os níveis
    // exigidos e depois a lista em ordem; quem não cabe junto com os anteriores fica de fora.
    const weapon = rules.weapon;
    if (weapon && slotted.length > 1) {
      const hard = new Set(targets.filter((t) => t.minLevel != null).map((t) => t.id));
      const order = [...slotted].sort((a, b) => Number(hard.has(b.id)) - Number(hard.has(a.id)));
      const kept = new Map<number, number>();
      for (const c of order) {
        const native = limits.get(c.id)?.weapon ?? 0;
        let best = c.required;
        while (best > native && !this.fitsWeaponSlots(weapon, new Map([...kept, [c.id, best - native]]))) best--;
        if (best >= c.required) {
          kept.set(c.id, c.need);
          continue;
        }
        const names = listPt([...kept.keys()].map((id) => this.skillById.get(id)?.name ?? String(id)));
        const tail = hard.has(c.id)
          ? best > 0
            ? ` Juntas, ela chega no máximo ao nível ${best}, e a otimização não tem solução.`
            : ' Assim a otimização não tem solução.'
          : ' Ela vai ficar de fora da build.';
        out.set(c.id, {
          kind: best > 0 ? 'level' : 'none',
          max: best,
          message: `Os encaixes da arma (${slotsText(weapon.slots)}) não comportam esta habilidade junto com ${names}.${tail}`,
        });
      }
    }
    return out;
  }

  private hasWeaponSource(id: number): boolean {
    const s = this.src(id);
    return s.has('weapon') || s.has('weaponDeco');
  }

  /** Dá para encaixar gemas de arma que somem pelo menos `needs` (habilidade → nível)? */
  private fitsWeaponSlots(weapon: Weapon, needs: Map<number, number>): boolean {
    const ids = [...needs.keys()];
    // Só interessa o que cada gema dá às habilidades pedidas; gemas iguais nesse recorte contam uma vez
    const seen = new Set<string>();
    const decos: { slot: number; gives: number[] }[] = [];
    for (const d of this.weaponDecos) {
      const gives = ids.map((id) => levelOf(d.skills, id));
      if (gives.every((g) => g === 0)) continue;
      const key = `${d.slot}:${gives.join(',')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      decos.push({ slot: d.slot, gives });
    }
    const slots = [...weapon.slots].sort((a, b) => b - a);
    const left = ids.map((id) => needs.get(id)!);
    const done = () => left.every((n) => n <= 0);
    const search = (i: number): boolean => {
      if (done()) return true;
      if (i === slots.length) return false;
      for (const d of decos) {
        if (d.slot > slots[i]) continue;
        d.gives.forEach((g, k) => (left[k] -= g));
        const ok = search(i + 1);
        d.gives.forEach((g, k) => (left[k] += g));
        if (ok) return true;
      }
      return search(i + 1);
    };
    return search(0);
  }

  /** "arma +1, gemas de arma +2, ..." */
  private parts(id: number, l: ReachLimit): string {
    const src = this.src(id);
    const out: string[] = [];
    if (l.weapon) out.push(`arma +${l.weapon}`);
    if (l.weaponDecos) out.push(`gemas de arma +${l.weaponDecos}`);
    if (l.armor) out.push(`${src.has('armorDeco') ? 'armaduras com gemas' : 'armaduras'} +${l.armor}`);
    if (l.charm) out.push(`amuleto +${l.charm}`);
    return out.join(', ');
  }

  private noneReason(s: Skill, rules: ReachRules, limit?: ReachLimit): string {
    const src = this.src(s.id);
    const { weapon, charm } = rules;
    if (src.size === 0) return 'Nenhum equipamento ou gema dá esta habilidade.';

    // Bônus com algumas peças livres, mas não as exigidas para o nível 1
    const thresholds = pieceThresholds(s);
    if (thresholds && limit && limit.armor > 0) {
      const what = s.kind === 'set' ? 'Bônus de conjunto' : 'Bônus de grupo';
      const blockers = listPt(
        [
          [...rules.lockedArmor].length > 0 && 'as peças travadas',
          rules.excludedArmor.size > 0 && 'as peças excluídas',
        ].filter((x): x is string => !!x),
      );
      return (
        `${what}: o nível 1 pede ${thresholds[0]} peças, ` +
        `${blockers ? `e ${blockers} só deixam` : 'e só há'} ${piecesText(limit)} livre${limit.armor > 1 ? 's' : ''}.`
      );
    }

    if (this.weaponOnly(s.id) && weapon) {
      if (!src.has('weaponDeco')) return `Só vem embutida em algumas armas, e ${weapon.name} não tem.`;
      const minSlot = Math.min(...this.weaponDecos.filter((d) => levelOf(d.skills, s.id) > 0).map((d) => d.slot));
      return weapon.slots.length
        ? `Só vem da arma ou de gemas de arma: ${weapon.name} não tem a habilidade, e os encaixes dela ` +
            `(${slotsText(weapon.slots)}) são pequenos para a gema, que pede encaixe nv ${minSlot}.`
        : `Só vem da arma ou de gemas de arma: ${weapon.name} não tem a habilidade nem encaixes.`;
    }

    if (!this.hasWeaponSource(s.id)) {
      const from =
        s.kind === 'set'
          ? 'Bônus de conjunto: só vem de peças de armadura do conjunto'
          : s.kind === 'group'
            ? 'Bônus de grupo: só vem de peças de armadura do grupo'
            : `Habilidade de armadura: só vem de ${listPt(
                [
                  src.has('armor') && 'armaduras',
                  src.has('charm') && 'amuletos',
                  src.has('armorDeco') && 'gemas de armadura',
                ].filter((x): x is string => !!x),
              )}`;
      const blockers = [
        [...rules.lockedArmor].length > 0 && 'as peças travadas',
        rules.excludedArmor.size > 0 && 'as peças excluídas',
        src.has('charm') &&
          (charm ? `o amuleto fixo (${charm.name})` : rules.excludedCharms.size > 0 && 'os amuletos excluídos'),
      ].filter((x): x is string => !!x);
      return blockers.length
        ? `${from}, e ${listPt(blockers)} não deixam nenhuma fonte livre.`
        : `${from}, e nenhuma fonte está disponível.`;
    }
    return 'Nenhuma fonte disponível com a arma, o amuleto e as peças escolhidas.';
  }
}

/** Peças disponíveis de um bônus de conjunto ou de grupo: "1 peça", "3 peças". */
function piecesText(l: ReachLimit): string {
  return l.armor === 1 ? '1 peça' : `${l.armor} peças`;
}

/** [3, 1, 1] → "nv 3, 1 e 1" */
function slotsText(slots: number[]): string {
  return `nv ${listPt(slots.map(String))}`;
}
