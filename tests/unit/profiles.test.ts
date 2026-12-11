import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WEAPON_KINDS } from '../../src/lib/labels.ts';
import { S, SPECIAL_SKILL, damageSkills, profileGroups, suggestedProfile } from '../../src/lib/profiles.ts';
import type { GameData, Weapon } from '../../src/lib/types.ts';

const data: GameData = JSON.parse(readFileSync('public/data/gamedata.json', 'utf8'));
const skillIds = new Set(data.skills.map((s) => s.id));

const weapon = (over: Partial<Weapon>): Weapon => ({
  id: 1,
  name: 'Teste',
  kind: 'great-sword',
  rarity: 8,
  attack: 1000,
  affinity: 0,
  specials: [],
  slots: [],
  skills: [],
  ...over,
});

describe('perfis', () => {
  it('todas as habilidades dos perfis existem nos dados', () => {
    const used = new Set<number>([...Object.values(S), ...Object.values(SPECIAL_SKILL)]);
    expect([...used].filter((id) => !skillIds.has(id))).toEqual([]);
  });

  it('cada tipo de arma tem ao menos dois perfis próprios, mais os gerais', () => {
    for (const { kind } of WEAPON_KINDS) {
      const [own, general] = profileGroups(kind, null);
      expect(own.profiles.length, kind).toBeGreaterThanOrEqual(2);
      expect(general.profiles.map((p) => p.id)).toEqual(['survival', 'mobility', 'comfort']);
      for (const p of [...own.profiles, ...general.profiles]) {
        expect(p.skills.length, `${kind}/${p.id}`).toBeGreaterThan(0);
        expect(new Set(p.skills).size, `${kind}/${p.id} sem repetidas`).toBe(p.skills.length);
      }
    }
  });

  it('o sugerido só aparece com uma arma do tipo marcado', () => {
    const gs = weapon({});
    expect(profileGroups('great-sword', gs)[0].profiles[0].id).toBe('suggested');
    expect(profileGroups('bow', gs)[0].profiles.map((p) => p.id)).not.toContain('suggested');
  });
});

describe('base de dano', () => {
  it('arma sem elemento: dano bruto, Olho Crítico primeiro com afinidade baixa', () => {
    expect(damageSkills(weapon({ affinity: -15 }), 'great-sword').slice(0, 3)).toEqual([
      S.attackBoost,
      S.criticalEye,
      S.weaknessExploit,
    ]);
  });

  it('afinidade alta: Reforço Crítico antes de Olho Crítico', () => {
    const skills = damageSkills(weapon({ affinity: 20 }), 'great-sword');
    expect(skills.indexOf(S.criticalBoost)).toBeLessThan(skills.indexOf(S.criticalEye));
  });

  it('elemento e status puxam a habilidade certa; elemento oculto é ignorado', () => {
    const fire = weapon({ specials: [{ type: 'fire', value: 300, hidden: false }] });
    expect(damageSkills(fire, 'dual-blades').slice(0, 2)).toEqual([SPECIAL_SKILL.fire, S.criticalElement]);
    expect(damageSkills(fire, 'great-sword')).not.toContain(S.criticalElement);
    const para = weapon({ specials: [{ type: 'paralysis', value: 200, hidden: false }] });
    expect(damageSkills(para, 'hammer').slice(0, 2)).toEqual([SPECIAL_SKILL.paralysis, S.criticalStatus]);
    const hidden = weapon({ specials: [{ type: 'ice', value: 200, hidden: true }] });
    expect(damageSkills(hidden, 'hammer')[0]).toBe(S.attackBoost);
  });
});

describe('sugerido', () => {
  it('Artesanato entra quando leva o fio ao branco', () => {
    const w = weapon({ sharpness: [40, 80, 30, 120, 40, 40, 0], handicraft: [5] });
    expect(suggestedProfile(w).skills).toContain(S.handicraft);
    expect(suggestedProfile(weapon({ sharpness: [400, 0, 0, 0, 0, 0, 0], handicraft: [] })).skills).not.toContain(
      S.handicraft,
    );
  });

  it('lâmina dínamo de impacto pede Artilharia primeiro', () => {
    const cb = weapon({ kind: 'charge-blade', phial: { type: 'impact', value: null } });
    expect(suggestedProfile(cb).skills[0]).toBe(S.artillery);
  });

  it('fuzilarco leve usa a munição principal e o disparo rápido', () => {
    const lbg = weapon({
      kind: 'light-bowgun',
      ammo: [
        { kind: 'normal', level: 1, capacity: 6, rapid: false },
        { kind: 'pierce', level: 2, capacity: 3, rapid: true },
      ],
    });
    expect(suggestedProfile(lbg).skills.slice(0, 2)).toEqual([S.piercingShots, S.rapidFireUp]);
  });

  it('funciona para todas as armas dos dados', () => {
    for (const w of data.weapons) expect(suggestedProfile(w).skills.length, w.name).toBeGreaterThan(3);
  });
});
