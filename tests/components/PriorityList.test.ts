import { fireEvent, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import PriorityList from '../../src/components/PriorityList.svelte';
import type { ReachWarning } from '../../src/lib/reach.ts';
import type { BaseLevels, Skill, TargetSkill } from '../../src/lib/types.ts';
import { renderWithProviders } from './render.ts';

const skill = (id: number, name: string, maxLevel = 5): Skill => ({
  id,
  name,
  description: `Descrição de ${name}`,
  iconKind: 'attack',
  kind: 'armor',
  maxLevel,
  levels: Array.from({ length: maxLevel }, (_, i) => ({ level: i + 1, description: `Efeito ${i + 1}` })),
});
const skillsById = new Map([
  [1, skill(1, 'Reforço de Ataque')],
  [2, skill(2, 'Olho Crítico')],
]);

function setup(extra: { base?: Map<number, BaseLevels>; warnings?: Map<number, ReachWarning> } = {}) {
  const items: TargetSkill[] = [
    { id: 1, minLevel: null },
    { id: 2, minLevel: null },
  ];
  renderWithProviders(PriorityList, { items, skillsById, ...extra });
  return userEvent.setup();
}

const rows = () => screen.queryAllByRole('listitem').map((li) => li.textContent?.replace(/\s+/g, ' ').trim());

describe('PriorityList', () => {
  it('mostra uma linha por habilidade, na ordem', () => {
    setup();
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain('1 Reforço de Ataque');
    expect(rows()[1]).toContain('2 Olho Crítico');
    expect(screen.getByText('2 habilidades')).toBeInTheDocument();
  });

  it('o passo − N + define o nível mínimo', async () => {
    const user = setup();
    const [minus] = screen.getAllByRole('button', { name: 'Diminuir nível mínimo' });
    const [plus] = screen.getAllByRole('button', { name: 'Aumentar nível mínimo' });
    expect(minus).toBeDisabled();
    await user.click(plus);
    await user.click(plus);
    expect(rows()[0]).toContain('2/5');
    expect(minus).toBeEnabled();
    await user.click(minus);
    await user.click(minus);
    expect(rows()[0]).toContain('–/5');
  });

  it('remove uma habilidade e limpa a lista', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Remover Reforço de Ataque' }));
    // A linha sai animada antes de deixar o DOM
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]).toContain('1 Olho Crítico');
    await user.click(screen.getByRole('button', { name: /Limpar lista/ }));
    await waitFor(() => expect(rows()).toHaveLength(0));
    expect(screen.getByText(/Nenhuma habilidade na lista/)).toBeInTheDocument();
  });

  it('reordena pelo teclado e mantém todas as linhas visíveis', async () => {
    setup();
    const handle = screen.getByRole('button', { name: /Arrastar para reordenar Reforço de Ataque/ });
    handle.focus();
    await fireEvent.keyDown(handle, { key: ' ', code: 'Space' });
    await fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown', code: 'ArrowDown' });
    await fireEvent.keyDown(document.activeElement!, { key: ' ', code: 'Space' });
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain('1 Olho Crítico');
    expect(rows()[1]).toContain('2 Reforço de Ataque');
    for (const li of screen.getAllByRole('listitem')) {
      expect(li).toBeVisible();
      expect(li.style.opacity).not.toBe('0');
    }
  });

  it('mostra o que a arma e o amuleto já garantem', () => {
    setup({ base: new Map([[2, { weapon: 2, charm: 1 }]]) });
    expect(rows()[1]).toContain('+3');
    expect(rows()[0]).not.toContain('+');
  });

  it('marca habilidades inalcançáveis e níveis exigidos fora de alcance', () => {
    setup({
      warnings: new Map<number, ReachWarning>([
        [1, { kind: 'none', max: 0, message: 'Só vem da arma ou de gemas de arma.' }],
        [2, { kind: 'level', max: 2, message: 'Pede nível 4.' }],
      ]),
    });
    expect(screen.getByRole('img', { name: 'Habilidade inalcançável' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Nível exigido inalcançável' })).toBeInTheDocument();
    const [first, second] = screen.getAllByRole('listitem');
    expect(first).toHaveClass('warn-none');
    expect(second).toHaveClass('warn-level');
  });
});
