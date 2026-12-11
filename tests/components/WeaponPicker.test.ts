import { readFileSync } from 'node:fs';
import { screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import WeaponPicker from '../../src/components/WeaponPicker.svelte';
import type { GameData, Weapon } from '../../src/lib/types.ts';
import { renderWithProviders } from './render.ts';

const data: GameData = JSON.parse(readFileSync('public/data/gamedata.json', 'utf8'));
const skillsById = new Map(data.skills.map((s) => [s.id, s]));

function setup() {
  renderWithProviders(WeaponPicker, { weapons: data.weapons, skillsById, value: null });
  return userEvent.setup();
}

const count = (pred: (w: Weapon) => boolean) => data.weapons.filter((w) => w.rarity === 8 && pred(w)).length;
const greatSword = (pred: (w: Weapon) => boolean = () => true) => count((w) => w.kind === 'great-sword' && pred(w));
const label = (n: number) => `${n} ${n === 1 ? 'arma' : 'armas'}`;

describe('WeaponPicker', () => {
  it('começa no espadão, raridade 8', () => {
    setup();
    expect(screen.getByRole('radio', { name: 'Espadão' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(label(greatSword()))).toBeInTheDocument();
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '8');
  });

  it('sempre há um tipo marcado: clicar no tipo ativo não desmarca', async () => {
    const user = setup();
    await user.click(screen.getByRole('radio', { name: 'Espadão' }));
    expect(screen.getByRole('radio', { name: 'Espadão' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(label(greatSword()))).toBeInTheDocument();
  });

  it('filtra por tipo e por elemento', async () => {
    const user = setup();
    await user.click(screen.getByRole('radio', { name: 'Arco' }));
    expect(screen.getByText(label(count((w) => w.kind === 'bow')))).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Fogo' }));
    const fireBows = count((w) => w.kind === 'bow' && w.specials.some((s) => s.type === 'fire'));
    expect(screen.getByText(label(fireBows))).toBeInTheDocument();
    // Clicar de novo no elemento ativo limpa o filtro
    await user.click(screen.getByRole('radio', { name: 'Fogo' }));
    expect(screen.getByText(label(count((w) => w.kind === 'bow')))).toBeInTheDocument();
  });

  it('filtra por encaixes, até 3', async () => {
    const user = setup();
    const add = () => user.click(screen.getByRole('button', { name: 'Adicionar encaixe' }));
    await add();
    await add();
    expect(screen.getByText(label(greatSword((w) => w.slots.length >= 2)))).toBeInTheDocument();
    await add();
    expect(screen.queryByRole('button', { name: 'Adicionar encaixe' })).not.toBeInTheDocument();
    expect(screen.getByText(label(greatSword((w) => w.slots.length >= 3)))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remover encaixe 1' }));
    expect(screen.getByText(label(greatSword((w) => w.slots.length >= 2)))).toBeInTheDocument();
  });

  it('clicar na imagem da arma abre o zoom, e Esc fecha', async () => {
    const weapon = data.weapons.find((w) => w.kind === 'great-sword' && w.rarity === 8)!;
    renderWithProviders(WeaponPicker, { weapons: data.weapons, skillsById, value: weapon.id });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: `Ampliar imagem de ${weapon.name}` }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(weapon.name);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
