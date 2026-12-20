import { ARMOR_KIND_LABEL, weaponKindLabel } from './labels.ts';
import type { OptimizeResult, SlotEntry } from './types.ts';

const gems = (slots: SlotEntry[]) => {
  const names = slots.filter((s) => s.decoration).map((s) => s.decoration!.name);
  const free = slots.filter((s) => !s.decoration).map((s) => s.slotSize);
  const parts = [...names];
  if (free.length) parts.push(`${free.length} livre(s) [${free.join('-')}]`);
  return parts.length ? ` — ${parts.join(', ')}` : '';
};

/** Build em texto simples, pronta para colar num chat. */
export function buildText(r: OptimizeResult): string {
  const lines = ['MH Wilds – Build', ''];
  lines.push(`Arma (${weaponKindLabel(r.weapon.kind)}): ${r.weapon.name}${gems(r.weapon.slots)}`);
  for (const a of r.armor) lines.push(`${ARMOR_KIND_LABEL[a.kind] ?? a.kind}: ${a.name}${gems(a.slots)}`);
  lines.push(`Amuleto: ${r.charm?.name ?? 'nenhum'}${r.charm ? gems(r.charm.slots) : ''}`);
  lines.push('', 'Habilidades:');
  for (const s of r.skills) {
    if (s.level <= 0) continue;
    const tag = s.isTarget ? ` (prioridade #${s.priority})` : '';
    lines.push(`- ${s.name} ${s.level}/${s.maxLevel}${tag}`);
  }
  const missing = r.skills.filter((s) => s.status === 'target_unacquired');
  if (missing.length) lines.push('', `Não ativadas: ${missing.map((s) => s.name).join(', ')}`);
  return lines.join('\n');
}
