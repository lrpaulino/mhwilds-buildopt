// Animações de entrada, saída e reordenação de listas, com as ferramentas do próprio Svelte
// (animate:flip e transições). Com "prefers-reduced-motion" ligado, as durações viram zero.
import { cubicOut } from 'svelte/easing';
import { prefersReducedMotion } from 'svelte/motion';
import { slide, type TransitionConfig } from 'svelte/transition';

export const ANIMATION_MS = 180;

/** Duração de uma animação, ou zero se o usuário pediu menos movimento. */
export function motionMs(ms = ANIMATION_MS) {
  return prefersReducedMotion.current ? 0 : ms;
}

/**
 * Entrada e saída de uma linha (`in:` / `out:`): abre ou fecha a altura enquanto esmaece.
 * Com `skip` não anima, ex.: durante um arraste, em que a linha é trocada por um placeholder.
 */
export function rowTransition(node: Element, { skip = false } = {}): TransitionConfig {
  const duration = skip ? 0 : motionMs();
  if (duration === 0) return { duration: 0 };
  const base = slide(node, { duration, easing: cubicOut });
  // O CSS do slide não termina em ";"
  return { ...base, css: (t, u) => `${base.css?.(t, u) ?? ''}; opacity: ${t};` };
}
