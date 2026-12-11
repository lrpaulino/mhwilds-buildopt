import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** Arma (Ajara-Bhadra, glaive R8) e habilidades de um link de exemplo. */
export const SAMPLE_HASH = '#w=646&s=72,57:3,22';

/** Abre a página sem rede externa: a versão do mhdb.io é sempre antiga, então os dados do build valem. */
export async function openPage(page: Page, hash = '') {
  await page.route('https://wilds.mhdb.io/**', (route) =>
    route.fulfill({ json: { version: '2000-01-01T00:00:00+00:00' } }),
  );
  // O tutorial abre sozinho na primeira visita: marca como visto para não cobrir a página
  await page.addInitScript(() => localStorage.setItem('mhw-tour-seen', '1'));
  await page.goto(`/${hash}`);
}

/** Abre a página e espera a primeira build ficar pronta. */
export async function openBuild(page: Page, hash = SAMPLE_HASH) {
  await openPage(page, hash);
  // No celular a build fica escondida na aba "Build": espera ela existir, visível ou não
  await page.locator('.pane.result .equip > li').first().waitFor({ state: 'attached', timeout: 20_000 });
}

/** Falhas de acessibilidade sérias ou críticas (axe-core, regras WCAG 2.1 A/AA). */
export async function axeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ id: v.id, help: v.help, nodes: v.nodes.slice(0, 5).map((n) => n.target.join(' ')) }));
}
