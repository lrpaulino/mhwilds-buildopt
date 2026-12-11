<!-- Escolha do nível de um encaixe (1 a 3) num Select do Bits UI; as opções mostram só o ícone. -->
<script lang="ts">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { Select } from 'bits-ui';
  import { slotIconUrl } from '../lib/assets.ts';

  interface Props {
    value: number;
    /** Nome acessível do campo. */
    label: string;
    owner?: 'weapon' | 'armor';
  }

  let { value = $bindable(), label, owner = 'weapon' }: Props = $props();

  const LEVELS = [1, 2, 3];
  const items = LEVELS.map((l) => ({ value: String(l), label: `Nível ${l}` }));
</script>

<Select.Root type="single" {items} bind:value={() => String(value), (v) => v && (value = Number(v))}>
  <Select.Trigger class="sl-trigger" aria-label="{label}: nível {value}">
    <img src={slotIconUrl(owner, value)} alt="" />
    <ChevronDown size={12} />
  </Select.Trigger>
  <Select.Portal>
    <Select.Content class="sl-content" sideOffset={4} collisionPadding={8}>
      <Select.Viewport class="sl-viewport">
        {#each LEVELS as l (l)}
          <Select.Item value={String(l)} label="Nível {l}" class="sl-item">
            <img src={slotIconUrl(owner, l)} alt="Nível {l}" />
          </Select.Item>
        {/each}
      </Select.Viewport>
    </Select.Content>
  </Select.Portal>
</Select.Root>

<style>
  :global(.sl-trigger) {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    padding: 2px 2px 2px 4px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    color: var(--text-2);
  }

  :global(.sl-trigger:hover),
  :global(.sl-trigger[data-state='open']) {
    border-color: var(--gold-dim);
    color: var(--gold);
  }

  :global(.sl-trigger img) {
    width: 24px;
    height: 24px;
  }

  :global(.sl-content) {
    z-index: var(--z-popover);
    padding: 3px;
    background: var(--overlay);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow);
  }

  :global(.sl-viewport) {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  :global(.sl-item) {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-sm);
    cursor: var(--cursor-pointer);
  }

  :global(.sl-item img) {
    width: 24px;
    height: 24px;
  }

  :global(.sl-item[data-highlighted]) {
    background: var(--gold-soft);
  }

  :global(.sl-item[data-selected]) {
    outline: 1px solid var(--gold);
  }
</style>
