<!--
  Dica contextual. Com mouse é um Tooltip (Bits UI). Em telas de toque, que não têm hover,
  vira um Popover aberto com um toque; gatilhos que já têm ação (`onclick`) ficam sem dica
  no toque, para o toque executar a ação.

  Sem `trigger`, envolve `children` num <span>. Com `trigger`, o consumidor renderiza o próprio
  elemento e espalha as props recebidas; atributos e eventos extras passados ao Tip são mesclados nelas.
-->
<script module lang="ts">
  import { MediaQuery } from 'svelte/reactivity';

  /** Dispositivo sem hover (toque). Uma instância para todas as dicas. */
  const touch = new MediaQuery('(hover: none)', false);
</script>

<script lang="ts">
  import { Popover, Tooltip, mergeProps } from 'bits-ui';
  import type { Snippet } from 'svelte';

  interface Props {
    /** Texto simples da dica. */
    text?: string;
    /** Conteúdo rico da dica (tem prioridade sobre `text`). */
    content?: Snippet;
    side?: 'top' | 'bottom' | 'left' | 'right';
    trigger?: Snippet<[Record<string, unknown>]>;
    children?: Snippet;
    /** O gatilho executa uma ação ao ser tocado (ex.: botão de filtro): no toque, fica sem dica. */
    action?: boolean;
    [key: string]: unknown;
  }

  let { text, content, side = 'top', trigger, children, action = false, ...rest }: Props = $props();

  const hasTip = $derived(Boolean(content || text));
  const isAction = $derived(action || typeof rest.onclick === 'function');
  const mode = $derived(!hasTip ? 'none' : !touch.current ? 'tooltip' : isAction ? 'none' : 'popover');
</script>

{#snippet anchor(props: Record<string, unknown>)}
  {#if trigger}
    {@render trigger(props)}
  {:else}
    <span class="tip-anchor" {...props}>{@render children?.()}</span>
  {/if}
{/snippet}

{#snippet body()}
  {#if content}{@render content()}{:else}{text}{/if}
{/snippet}

{#if mode === 'tooltip'}
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        {@render anchor(mergeProps(rest, props))}
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content {side} sideOffset={6} collisionPadding={8} class="ui-tip">
        {@render body()}
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
{:else if mode === 'popover'}
  <Popover.Root>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render anchor(mergeProps(rest, trigger ? {} : { role: 'button', tabindex: 0 }, props))}
      {/snippet}
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content {side} sideOffset={6} collisionPadding={8} class="ui-tip">
        {@render body()}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
{:else}
  {@render anchor(rest)}
{/if}

<style>
  .tip-anchor {
    display: inline-flex;
    align-items: center;
  }

  :global(.ui-tip) {
    z-index: var(--z-popover);
    max-width: min(320px, calc(100vw - 16px));
    padding: var(--sp-2) var(--sp-3);
    background: var(--overlay);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow);
    color: var(--text);
    font-size: var(--fs-sm);
    line-height: 1.4;
    animation: tip-in 0.12s ease-out;
  }

  :global(.ui-tip:focus-visible) {
    outline: none;
  }

  @keyframes tip-in {
    from {
      opacity: 0;
      transform: translateY(2px);
    }
  }
</style>
