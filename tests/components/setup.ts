// Ambiente dos testes de componente (jsdom): matchers do jest-dom e APIs que o jsdom não tem.
import '@testing-library/jest-dom/vitest';

if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};

// As animações do Svelte usam a Web Animations API, que o jsdom não implementa: a animação termina na hora
Element.prototype.getAnimations ??= () => [];
Element.prototype.animate ??= function () {
  const anim = {
    playState: 'finished',
    finished: Promise.resolve(),
    cancel() {},
    play() {},
    pause() {},
    finish() {},
    addEventListener(type: string, cb: () => void) {
      if (type === 'finish') queueMicrotask(cb);
    },
    removeEventListener() {},
    // O Svelte espera o fim pelo onfinish (e o troca por noop ao cancelar)
    set onfinish(cb: (() => void) | null) {
      queueMicrotask(() => {
        if (this.cb === cb) cb?.();
      });
      this.cb = cb;
    },
    cb: null as (() => void) | null,
  };
  return anim as unknown as Animation;
};
