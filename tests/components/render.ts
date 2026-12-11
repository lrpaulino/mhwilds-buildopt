import { render } from '@testing-library/svelte';
import type { Component, ComponentProps } from 'svelte';
import WithProviders from './WithProviders.svelte';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- aceita qualquer componente; as props são checadas abaixo
type AnyComponent = Component<any, any, any>;

/** Renderiza o componente dentro dos provedores do App, com as props tipadas por ele. */
export function renderWithProviders<C extends AnyComponent>(component: C, props: ComponentProps<C>) {
  const harness = WithProviders as unknown as Component<{ component: C; props: ComponentProps<C> }>;
  return render(harness, { props: { component, props } });
}
