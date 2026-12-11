<!--
  Cartão de seção: número do passo, título, descrição curta e ações à direita.
  Com `collapsible`, vira um accordion (Bits UI) fechado por padrão; `summary` aparece no
  cabeçalho para mostrar o valor atual sem abrir.
-->
<script lang="ts">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { Accordion } from 'bits-ui';
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    step?: number;
    icon?: string;
    hint?: string;
    tag?: string;
    actions?: Snippet;
    collapsible?: boolean;
    open?: boolean;
    summary?: Snippet;
    /** Âncora do tutorial (`data-tour`). */
    tour?: string;
    children: Snippet;
  }

  let {
    title,
    step,
    icon,
    hint,
    tag,
    actions,
    collapsible = false,
    open = $bindable(false),
    summary,
    tour,
    children,
  }: Props = $props();

  const ITEM = 'panel';
</script>

{#snippet heading(asSpans: boolean)}
  {#if step != null}
    <span class="step">{step}</span>
  {:else if icon}
    <img class="icon" src={icon} alt="" />
  {/if}
  <span class="titles">
    {#if asSpans}
      <span class="h2">
        {title}
        {#if tag}<small>{tag}</small>{/if}
      </span>
    {:else}
      <h2 class="h2">
        {title}
        {#if tag}<small>{tag}</small>{/if}
      </h2>
    {/if}
    {#if hint}<span class="hint">{hint}</span>{/if}
  </span>
{/snippet}

{#if collapsible}
  <Accordion.Root
    type="single"
    bind:value={() => (open ? ITEM : ''), (v) => (open = v === ITEM)}
    class="panel"
    data-tour={tour}
  >
    <Accordion.Item value={ITEM}>
      <Accordion.Header level={2} class="acc-header">
        <Accordion.Trigger class="acc-trigger">
          {@render heading(true)}
          {#if summary && !open}<span class="summary">{@render summary()}</span>{/if}
          <ChevronDown size={18} class={open ? 'chev open' : 'chev'} />
        </Accordion.Trigger>
      </Accordion.Header>
      <Accordion.Content class="acc-content">
        {@render children()}
      </Accordion.Content>
    </Accordion.Item>
  </Accordion.Root>
{:else}
  <section class="panel" data-tour={tour}>
    <header>
      {@render heading(false)}
      {#if actions}<div class="actions">{@render actions()}</div>{/if}
    </header>
    {@render children()}
  </section>
{/if}

<style>
  .panel,
  :global(.panel) {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
    padding: var(--sp-4);
    background: linear-gradient(135deg, var(--surface-raised), rgba(20, 17, 14, 0.97));
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow);
  }

  header,
  :global(.acc-trigger) {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    width: 100%;
    text-align: left;
  }

  :global(.acc-content[hidden]) {
    display: none;
  }

  :global(.acc-content) {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
    padding-top: var(--sp-3);
  }

  .step {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 1.75rem;
    height: 1.75rem;
    border: 1px solid var(--gold-dim);
    border-radius: 50%;
    color: var(--gold);
    font-family: var(--font-title);
    font-weight: 700;
    font-size: var(--fs-md);
  }

  .icon {
    width: 1.6rem;
    height: 1.6rem;
    object-fit: contain;
  }

  .titles {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .h2 {
    color: var(--gold);
    font-family: var(--font-title);
    font-size: var(--fs-lg);
    font-weight: 700;
    line-height: 1.2;
  }

  small {
    color: var(--text-3);
    font-family: var(--font-body);
    font-size: var(--fs-xs);
    font-weight: 400;
  }

  .hint {
    color: var(--text-2);
    font-size: var(--fs-sm);
  }

  .summary {
    overflow: hidden;
    max-width: 50%;
    color: var(--text-2);
    font-size: var(--fs-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :global(.acc-trigger .chev) {
    flex-shrink: 0;
    color: var(--text-3);
    transition: transform 0.15s;
  }

  :global(.acc-trigger:hover .chev) {
    color: var(--gold);
  }

  :global(.acc-trigger .chev.open) {
    transform: rotate(180deg);
  }

  .actions {
    display: flex;
    flex-shrink: 0;
    gap: var(--sp-2);
  }
</style>
