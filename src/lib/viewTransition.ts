import { tick } from 'svelte';

/** Se o navegador não começar a transição nesse prazo (ex.: aba sem desenhar quadros), pula a animação. */
const START_TIMEOUT_MS = 400;

/** Transição em andamento, para quem precisa esperar ela acabar antes de um trabalho pesado. */
let current: Promise<void> = Promise.resolve();

/**
 * Aplica uma mudança de estado dentro de uma View Transition, para o navegador animar entre
 * o antes e o depois (ex.: animação "hero" de elementos com o mesmo `view-transition-name`).
 * Sem suporte à API, ou com "reduzir movimento" ligado, só aplica a mudança.
 */
export function withViewTransition(update: () => void): void {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduced) {
    update();
    return;
  }
  let started = false;
  const transition = document.startViewTransition(async () => {
    started = true;
    update();
    await tick(); // o navegador fotografa o "depois" só quando o DOM já mudou
  });
  // skipTransition e estados inválidos rejeitam `ready`; a mudança já foi aplicada, então só ignora
  transition.ready.catch(() => {});
  current = transition.finished.then(
    () => {},
    () => {},
  );
  // A transição só começa depois de o navegador fotografar a tela num quadro; sem quadros
  // ela ficaria parada e o clique pareceria não funcionar. skipTransition ainda roda a mudança.
  setTimeout(() => {
    if (!started) transition.skipTransition();
  }, START_TIMEOUT_MS);
}

/** Resolve quando a View Transition em andamento (se houver) termina. */
export function viewTransitionDone(): Promise<void> {
  return current;
}
