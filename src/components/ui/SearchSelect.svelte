<!--
  Combobox com busca (Bits UI). Dois modos:
  - seleção: `bind:value` guarda o id escolhido; o campo mostra o rótulo do item;
  - ação: com `onpick`, escolher um item (clique ou Enter) chama `onpick` e limpa o campo.
  A busca exige todas as palavras (sem acentos); sem resultados, cai numa busca aproximada.
-->
<script lang="ts" generics="T extends { id: number }">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import X from '@lucide/svelte/icons/x';
  import { Combobox } from 'bits-ui';
  import Fuse from 'fuse.js';
  import { tick, type Snippet } from 'svelte';
  import { normalize } from '../../lib/text.ts';

  interface Props {
    items: T[];
    /** Id selecionado (modo seleção). */
    value?: number | null;
    /** Texto mostrado no campo e lido por leitores de tela. */
    label: (item: T) => string;
    /** Texto usado na busca (padrão: `label`). */
    searchText?: (item: T) => string;
    placeholder?: string;
    /** Modo ação: chamado ao escolher um item; o campo é limpo em seguida. */
    onpick?: (item: T) => void;
    /** Ids marcados como já escolhidos (modo ação). */
    picked?: Set<number>;
    /** Mostra o botão de limpar quando há seleção. */
    clearable?: boolean;
    /** Máximo de opções renderizadas. */
    limit?: number;
    option: Snippet<[T]>;
    /** Detalhes do item destacado (mouse ou teclado), mostrados como tooltip ao lado da lista. */
    detail?: Snippet<[T]>;
    /** Conteúdo à esquerda do campo, quando há item selecionado. */
    leading?: Snippet<[T]>;
    ariaLabel?: string;
  }

  let {
    items,
    value = $bindable(null),
    label,
    searchText = label,
    placeholder = 'Buscar...',
    onpick,
    picked,
    clearable = false,
    limit = 80,
    option,
    leading,
    detail,
    ariaLabel,
  }: Props = $props();

  let highlightedId = $state<number | null>(null);

  let search = $state('');
  let open = $state(false);
  let input = $state<HTMLInputElement | null>(null);

  const indexed = $derived(
    items.map((item) => ({ item, text: normalize(searchText(item)), name: normalize(label(item)) })),
  );
  const fuse = $derived(new Fuse(indexed, { keys: ['text'], threshold: 0.4, ignoreLocation: true }));
  const byId = $derived(new Map(items.map((i) => [i.id, i])));
  const selected = $derived(value != null ? (byId.get(value) ?? null) : null);
  const highlighted = $derived(highlightedId != null ? (byId.get(highlightedId) ?? null) : null);

  const results = $derived.by(() => {
    const words = normalize(search).split(/\s+/).filter(Boolean);
    if (words.length === 0) return items.slice(0, limit);
    const matches = indexed.filter((e) => words.every((w) => e.text.includes(w)));
    // Quem bate no rótulo vem antes de quem bate só no resto do texto (ex.: descrição)
    const inName = (e: (typeof matches)[number]) => words.every((w) => e.name.includes(w));
    const exact = [...matches.filter(inName), ...matches.filter((e) => !inName(e))].map((e) => e.item);
    const found = exact.length > 0 ? exact : fuse.search(words.join(' ')).map((r) => r.item.item);
    return found.slice(0, limit);
  });
  const hidden = $derived(search ? 0 : Math.max(0, items.length - limit));

  const bitsItems = $derived(items.map((i) => ({ value: String(i.id), label: label(i) })));

  function setValue(v: string) {
    const id = v === '' ? null : Number(v);
    if (onpick) {
      const item = id != null ? byId.get(id) : undefined;
      if (item) onpick(item);
      search = '';
      // O Bits UI escreve o rótulo no campo ao escolher; no modo ação ele volta a ficar vazio.
      tick().then(() => {
        if (input) input.value = '';
      });
      return;
    }
    value = id;
  }

  // O Bits só reescreve o campo quando a escolha muda por dentro dele. Mudanças vindas de fora
  // (ex.: botão "Remover amuleto", link carregado) também precisam atualizar o texto.
  $effect(() => {
    const text = onpick || !selected ? '' : label(selected);
    if (input && document.activeElement !== input) input.value = text;
  });

  function clear() {
    value = null;
    search = '';
    input?.focus();
  }
</script>

<Combobox.Root
  type="single"
  items={bitsItems}
  bind:value={() => (onpick || value == null ? '' : String(value)), setValue}
  bind:open
  inputValue={onpick ? '' : selected ? label(selected) : ''}
  onOpenChange={(o) => {
    if (!o) {
      search = '';
      highlightedId = null;
    }
  }}
>
  <div class={['field', selected && leading && 'has-leading']}>
    {#if selected && leading}
      <span class="leading">{@render leading(selected)}</span>
    {/if}
    <Combobox.Input
      bind:ref={input}
      class="ss-input"
      {placeholder}
      aria-label={ariaLabel ?? placeholder}
      oninput={(e) => {
        search = e.currentTarget.value;
        open = true;
      }}
      onclick={() => (open = true)}
    />
    {#if clearable && selected}
      <button type="button" class="icon-btn" aria-label="Limpar" onclick={clear}><X size={15} /></button>
    {/if}
    <Combobox.Trigger class="ss-trigger" aria-label="Abrir lista"><ChevronDown size={16} /></Combobox.Trigger>
  </div>

  <Combobox.Portal>
    <Combobox.Content class="ss-content" sideOffset={4} collisionPadding={8}>
      <Combobox.Viewport class="ss-viewport">
        {#each results as item (item.id)}
          <Combobox.Item
            value={String(item.id)}
            label={label(item)}
            class="ss-item"
            onHighlight={() => (highlightedId = item.id)}
          >
            {#snippet children({ selected: isSelected })}
              {@render option(item)}
              {#if isSelected || picked?.has(item.id)}
                <span class="ss-check" aria-label="Selecionado">✓</span>
              {/if}
            {/snippet}
          </Combobox.Item>
        {:else}
          <div class="ss-empty">Nada encontrado para “{search}”.</div>
        {/each}
        {#if hidden > 0}
          <div class="ss-more">+{hidden} itens — digite para filtrar</div>
        {/if}
      </Combobox.Viewport>
      {#if detail && highlighted}
        <div class="ss-detail" role="tooltip">{@render detail(highlighted)}</div>
      {/if}
    </Combobox.Content>
  </Combobox.Portal>
</Combobox.Root>

<style>
  .field {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--sp-1);
    min-height: 2.5rem;
    padding: 0 var(--sp-1) 0 var(--sp-3);
    background: var(--surface-sunken);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    transition: border-color 0.15s;
  }

  .field:focus-within {
    border-color: var(--gold-dim);
  }

  .leading {
    display: flex;
    align-items: center;
    gap: var(--sp-1);
    flex-shrink: 0;
  }

  .field :global(.ss-input) {
    flex: 1;
    min-width: 0;
    height: 2.4rem;
    background: none;
    border: none;
    outline: none;
    box-shadow: none;
    font-size: var(--fs-md);
  }

  .field :global(.ss-input::placeholder) {
    color: var(--text-3);
  }

  .icon-btn,
  .field :global(.ss-trigger) {
    display: grid;
    place-items: center;
    width: 1.9rem;
    height: 1.9rem;
    border-radius: var(--radius-sm);
    color: var(--text-2);
  }

  .icon-btn:hover,
  .field :global(.ss-trigger:hover) {
    color: var(--gold);
    background: var(--surface-hover);
  }

  :global(.ss-content) {
    z-index: var(--z-popover);
    width: max(var(--bits-combobox-anchor-width), 340px);
    max-width: calc(100vw - 16px);
    background: var(--overlay);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow);
    animation: ss-in 0.12s ease-out;
  }

  :global(.ss-viewport) {
    max-height: min(360px, var(--bits-combobox-content-available-height));
    overflow-y: auto;
    padding: var(--sp-1);
  }

  /* Tooltip do item destacado: ao lado da lista; embaixo dela em telas estreitas */
  .ss-detail {
    position: absolute;
    top: -1px;
    left: calc(100% + 6px);
    width: 300px;
    padding: var(--sp-2) var(--sp-3);
    background: var(--overlay);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow);
    font-size: var(--fs-sm);
    line-height: 1.4;
    pointer-events: none;
  }

  @media (max-width: 860px) {
    .ss-detail {
      position: static;
      width: auto;
      border: none;
      border-top: 1px solid var(--border);
      border-radius: 0;
      box-shadow: none;
    }
  }

  :global(.ss-item) {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    padding: 0.4rem var(--sp-2);
    border-radius: var(--radius-sm);
    font-size: var(--fs-md);
    cursor: var(--cursor-pointer);
    user-select: none;
  }

  :global(.ss-item[data-highlighted]) {
    background: var(--gold-soft);
  }

  :global(.ss-item[data-selected]) {
    color: var(--gold);
  }

  :global(.ss-check) {
    margin-left: auto;
    padding-left: var(--sp-2);
    color: var(--ok);
    font-weight: 700;
  }

  :global(.ss-empty),
  :global(.ss-more) {
    padding: var(--sp-2) var(--sp-3);
    color: var(--text-3);
    font-size: var(--fs-sm);
  }

  @keyframes ss-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }
</style>
