import { expect, test } from '@playwright/test';
import { axeViolations, openBuild, openPage } from './fixtures.ts';

test.describe('desktop', { tag: '@desktop' }, () => {
  test('abre a build do link e otimiza sozinho', async ({ page }) => {
    await openBuild(page);
    const result = page.locator('.pane.result');
    await expect(result.getByText('Equipamentos')).toBeVisible();
    await expect(result.locator('.equip > li')).toHaveCount(7); // arma, 5 peças e amuleto
    await expect(result.getByText(/Resolvido em \d+ ms/)).toBeVisible();
    await expect(page.locator('.pane.config ol.list > li')).toHaveCount(3);
  });

  test('tutorial monta o exemplo e devolve a build anterior no fim', async ({ page }) => {
    await openBuild(page);
    await page.getByRole('button', { name: 'Abrir tutorial' }).click();
    const popover = page.locator('.driver-popover');
    await expect(popover).toContainText('Bem-vindo');
    const next = popover.getByRole('button', { name: /Próximo|Concluir/ });
    for (const title of ['Tipo de arma', 'Busca da arma', 'Lista de prioridade', 'Sua build', 'Pronto!']) {
      while (!(await popover.locator('.driver-popover-title').textContent())?.includes(title)) {
        await next.click();
        await expect(next).toBeEnabled({ timeout: 20_000 });
      }
      if (title === 'Lista de prioridade') await expect(page).toHaveURL(/#w=265&s=72,3,50$/);
    }
    await next.click();
    await expect(popover).toBeHidden();
    await expect(page).toHaveURL(/#w=646&s=72,57:3,22$/);
  });

  test('busca e adiciona uma habilidade com Enter, e a URL acompanha', async ({ page }) => {
    await openBuild(page);
    const search = page.getByRole('combobox', { name: 'Buscar e adicionar habilidade' });
    await search.fill('olho cr');
    await expect(page.getByRole('tooltip').filter({ hasText: 'Olho Crítico' })).toBeVisible();
    await search.press('Enter');
    await expect(page.locator('.pane.config ol.list > li')).toHaveCount(4);
    await expect(search).toHaveValue('');
    await expect(page).toHaveURL(/s=72,57:3,22,3\b/);
  });

  test('arrastar com o mouse reordena, numera a linha segurada e nenhuma linha some', async ({ page }) => {
    await openBuild(page, '#w=646&s=72,57:3,22,3,1,2,4,5');
    const rows = page.locator('.pane.config ol.list > li');
    await expect(rows).toHaveCount(8);
    await rows.last().scrollIntoViewIfNeeded();
    const hiddenRows = () =>
      rows.evaluateAll(
        (lis) =>
          lis.filter((li) => {
            const s = getComputedStyle(li);
            return s.opacity !== '1' || s.visibility !== 'visible' || li.getBoundingClientRect().height < 30;
          }).length,
      );

    // [de, para]; null solta fora da lista (a linha sai da zona e volta)
    for (const [from, to] of [
      [0, 5],
      [6, 1],
      [3, null],
      [7, 2],
    ] as const) {
      const a = (await rows.nth(from).locator('.handle').boundingBox())!;
      const x = a.x + a.width / 2;
      await page.mouse.move(x, a.y + a.height / 2);
      await page.mouse.down();
      if (to === null) {
        await page.mouse.move(x + 700, a.y + a.height / 2, { steps: 20 });
      } else {
        const b = (await rows.nth(to).boundingBox())!;
        await page.mouse.move(x, b.y + b.height / 2 + (to > from ? 8 : -8), { steps: 20 });
        // A linha segurada mostra a posição onde vai cair
        await expect(page.locator('#dnd-action-dragged-el .rank')).toHaveText(String(to + 1));
      }
      await page.mouse.up();
      await expect(rows).toHaveCount(8);
      await expect.poll(hiddenRows).toBe(0);
    }
    await expect(page).toHaveURL(/#w=646&s=(?!72,57:3,22,3,1,2,4,5$)/);
  });

  test('travar uma peça cria a regra e muda a URL', async ({ page }) => {
    await openBuild(page);
    await page
      .getByRole('button', { name: /^Travar / })
      .first()
      .click();
    await expect(page.getByText(/Travada · Cabeça/)).toBeVisible();
    await expect(page).toHaveURL(/&l=\d+/);
  });

  test('os passos são accordions; o amuleto começa fechado', async ({ page }) => {
    await openBuild(page);
    const charm = page.getByRole('combobox', { name: 'Amuleto' });
    await expect(charm).toBeHidden();
    await page
      .getByRole('button', { name: /Amuleto/ })
      .first()
      .click();
    await expect(charm).toBeVisible();
    await page.getByRole('button', { name: /^1\s*Arma/ }).click();
    await expect(page.getByRole('combobox', { name: 'Arma' })).toBeHidden();
    await expect(page.getByRole('button', { name: /^1\s*Arma/ })).toContainText('Ajara-Bhadra');
  });

  test('remover o amuleto escolhido volta para "Otimizador escolhe"', async ({ page }) => {
    await openBuild(page);
    await page
      .getByRole('button', { name: /Amuleto/ })
      .first()
      .click();
    const charm = page.getByRole('combobox', { name: 'Amuleto' });
    await expect(page.getByRole('button', { name: 'Remover amuleto' })).toHaveCount(0);
    await charm.fill('a');
    await page.getByRole('option').first().click();
    await expect(page).toHaveURL(/&c=\d+/);
    await page.getByRole('button', { name: 'Remover amuleto' }).click();
    await expect(charm).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Remover amuleto' })).toHaveCount(0);
    await expect(page).not.toHaveURL(/&c=/);
  });

  test('perfis do tipo de arma: o sugerido adiciona as habilidades em ordem', async ({ page }) => {
    await openPage(page, '#w=243'); // Sieglinde: espadão de veneno
    const group = page.getByRole('group', { name: 'Perfis: Espadão' });
    await expect(group.getByRole('button')).toHaveText(['Sugerido', 'Carga', 'Saque']);
    await group.getByRole('button', { name: /Perfil Sugerido/ }).click();
    const names = page.locator('.pane.config ol.list > li .name');
    await expect(names.first()).toHaveText('Ataque de Veneno');
    await expect(names.nth(1)).toHaveText('Status Crítico');
    await expect(page.locator('.footer')).toContainText('versão de 15/04/2026 (atualizada)');
  });

  test('filtro de encaixes: cada clique no ícone sobe o nível, e do 3 volta ao 1', async ({ page }) => {
    await openBuild(page);
    const count = page.locator('.filter-head .count');
    const before = await count.textContent();
    for (const n of [1, 2, 3]) {
      await page.getByRole('button', { name: 'Adicionar encaixe' }).click();
      const slot = page.getByRole('button', { name: new RegExp(`^Encaixe ${n}: nível`) });
      await expect(slot).toHaveAccessibleName(/nível 1/);
      await slot.click();
      await slot.click();
      await expect(slot).toHaveAccessibleName(/nível 3/);
    }
    await expect(page.getByRole('button', { name: 'Adicionar encaixe' })).toHaveCount(0);
    await expect(count).not.toHaveText(before ?? '');
    await page.getByRole('button', { name: /^Encaixe 1: nível/ }).click();
    await expect(page.getByRole('button', { name: /^Encaixe 1: nível/ })).toHaveAccessibleName(/nível 1/);
  });

  test('sem violações sérias de acessibilidade', async ({ page }) => {
    await openBuild(page);
    expect(await axeViolations(page)).toEqual([]);
  });

  test('modo dano: compara as armas e mostra a build da linha escolhida', async ({ page }) => {
    // Martelo contra Rey Dau, 2 armas, Abafadores 3 obrigatório
    await openPage(page, '#m=d&k=hammer&mo=-1547364608&n=2&s=80:3');
    const table = page.getByRole('table', { name: /Comparação de builds/ });
    const rows = table.locator('tbody tr');
    await expect(rows.first()).toContainText('Melhor geral', { timeout: 30_000 });
    await expect(page.getByText(/Calculando arma/)).toHaveCount(0, { timeout: 30_000 });
    await expect(rows.filter({ hasText: 'Melhor com' })).toHaveCount(1);
    await expect(rows.first().getByText('ótimo comprovado')).toBeVisible();

    const second = rows.filter({ hasText: 'Melhor com' }).locator('button[aria-pressed]');
    const label = (await second.locator('strong').textContent())!;
    await second.click();
    await expect(second).toHaveAttribute('aria-pressed', 'true');
    const result = page.locator('.pane.result');
    await expect(result.getByRole('heading', { name: label })).toBeVisible();
    await expect(result.getByRole('heading', { name: 'Skills de dano' })).toBeVisible();
    await expect(result.getByText('Abafadores', { exact: false }).first()).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    // Ficha de loadout: blocos estruturados primeiro, texto depois; Esc fecha
    await rows.first().getByRole('button', { name: /Ficha/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Ficha da build' });
    await expect(sheet).toBeVisible();
    for (const block of [
      'Arma',
      'Stats efetivos',
      'Armadura e amuleto',
      'Matriz de skills',
      'Gemas e encaixes',
      'Bônus de conjunto',
      'Trade-offs',
      'Descrição',
    ]) {
      await expect(sheet.getByRole('heading', { name: block, exact: true })).toBeVisible();
    }
    await expect(sheet.getByRole('table', { name: /Pontos de cada skill/ })).toContainText('Abafadores');
    await expect(sheet.getByLabel(/Notas/)).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  });

  test('modo dano pede monstro e recusa armas à distância', async ({ page }) => {
    await openPage(page);
    await page.getByRole('button', { name: 'Dano contra monstro' }).click();
    await expect(page).toHaveURL(/m=d/);
    await expect(page.locator('.pane.result')).toContainText('Escolha um monstro');
    const monster = page.getByRole('combobox', { name: 'Monstro' });
    await monster.fill('Rey Dau');
    await monster.press('Enter');
    await page.getByRole('radio', { name: 'Arco', exact: true }).click();
    await expect(page.locator('.pane.result')).toContainText('só armas corpo a corpo');
  });
});

test.describe('celular', { tag: '@mobile' }, () => {
  test('abas Configurar e Build com resumo no rodapé', async ({ page }) => {
    await openBuild(page);
    const bar = page.getByRole('navigation', { name: 'Resumo da build' });
    await expect(bar).toContainText(/habilidades ativadas/);
    await bar.getByRole('button', { name: /Ver build/ }).click();
    await expect(page.locator('.pane.result').getByText('Equipamentos')).toBeVisible();
    await expect(page.locator('.pane.config')).toBeHidden();
    await bar.getByRole('button', { name: /Configurar/ }).click();
    await expect(page.locator('.pane.config')).toBeVisible();
  });

  test('toque numa gema abre a dica (popover)', async ({ page }) => {
    await openBuild(page);
    await page.getByRole('tab', { name: /Build/ }).tap();
    await page.locator('.pane.result .gem').first().tap();
    await expect(page.locator('.ui-tip')).toBeVisible();
  });

  test('sem violações sérias de acessibilidade', async ({ page }) => {
    await openBuild(page);
    expect(await axeViolations(page)).toEqual([]);
  });
});
