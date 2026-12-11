// Animações de entrada, saída e reordenação de listas (auto-animate).
// Respeita "prefers-reduced-motion" por padrão.
import autoAnimate from '@formkit/auto-animate';

export const ANIMATION_MS = 180;

/** Attachment (`{@attach animateList}`) que anima os filhos diretos do elemento. */
export function animateList(el: HTMLElement) {
  const ctrl = autoAnimate(el, { duration: ANIMATION_MS, easing: 'ease-out' });
  return () => ctrl.disable();
}
