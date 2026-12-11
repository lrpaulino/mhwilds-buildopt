import { afterEach, describe, expect, it, vi } from 'vitest';

/** Importa animate.ts de novo, com "prefers-reduced-motion" ligado ou não (a media query é lida na importação). */
async function load(reduced: boolean) {
  const real = window.matchMedia;
  vi.stubGlobal('matchMedia', (query: string) => ({
    ...real(query),
    matches: reduced && query.includes('prefers-reduced-motion'),
  }));
  vi.resetModules();
  return import('../../src/lib/animate.ts');
}

const node = () => document.createElement('li');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('animate', () => {
  it('a linha entra e sai abrindo a altura e esmaecendo', async () => {
    const { ANIMATION_MS, motionMs, rowTransition } = await load(false);
    expect(motionMs()).toBe(ANIMATION_MS);
    const t = rowTransition(node());
    expect(t.duration).toBe(ANIMATION_MS);
    // O CSS gerado precisa ser válido: cada declaração vira uma propriedade
    const style = document.createElement('li').style;
    style.cssText = t.css!(0, 1);
    expect(style.overflow).toBe('hidden');
    expect(style.minHeight).toBe('0px');
    expect(style.opacity).toBe('0');
    style.cssText = t.css!(1, 0);
    expect(style.opacity).toBe('1');
  });

  it('não anima durante um arraste', async () => {
    const { rowTransition } = await load(false);
    expect(rowTransition(node(), { skip: true })).toEqual({ duration: 0 });
  });

  it('respeita prefers-reduced-motion', async () => {
    const { motionMs, rowTransition } = await load(true);
    expect(motionMs()).toBe(0);
    expect(rowTransition(node())).toEqual({ duration: 0 });
  });
});
