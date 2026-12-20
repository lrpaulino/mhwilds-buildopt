<!--
  Encaixe editável: o desenho é sempre o mesmo e mostra o nível (cada clique sobe um, e do 3 volta
  ao 1); o tipo (arma ou armadura) vem só do selo no canto. Com `ontogglekind`, o selo troca o tipo.
-->
<script lang="ts">
  import { slotBadgeUrl, slotIconUrl } from '../lib/assets.ts';

  interface Props {
    value: number;
    /** Nome acessível do campo. */
    label: string;
    kind: 'weapon' | 'armor';
    /** Clique no selo: troca o tipo. Sem ele, o selo é só imagem. */
    ontogglekind?: () => void;
  }

  let { value = $bindable(), label, kind, ontogglekind }: Props = $props();

  const KIND_LABEL = { weapon: 'arma', armor: 'armadura' } as const;
</script>

<span class="slot">
  <button
    type="button"
    class="level"
    aria-label="{label}: nível {value}. Clique para trocar o nível"
    onclick={() => (value = (value % 3) + 1)}
  >
    <!-- O ícone de encaixe de armadura é o neutro: o de arma já traz uma espada desenhada -->
    <img src={slotIconUrl('armor', value)} alt="" />
  </button>
  {#if ontogglekind}
    <button
      type="button"
      class="badge"
      aria-label="{label}: tipo {KIND_LABEL[kind]}. Clique para trocar para {KIND_LABEL[
        kind === 'weapon' ? 'armor' : 'weapon'
      ]}"
      onclick={ontogglekind}
    >
      <img src={slotBadgeUrl(kind)} alt="" />
    </button>
  {:else}
    <img class="badge" src={slotBadgeUrl(kind)} alt="Encaixe de {KIND_LABEL[kind]}" />
  {/if}
</span>

<style>
  .slot {
    position: relative;
    display: inline-flex;
  }

  .level {
    display: inline-grid;
    place-items: center;
    padding: 2px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: none;
    cursor: var(--cursor-pointer);
  }

  .level:hover,
  button.badge:hover {
    border-color: var(--gold-dim);
  }

  .level img {
    width: 24px;
    height: 24px;
  }

  /* Selo no canto superior direito do encaixe, como no jogo */
  .badge {
    position: absolute;
    top: -5px;
    right: -6px;
    height: 18px;
  }

  button.badge {
    display: grid;
    place-items: center;
    width: 16px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: none;
    cursor: var(--cursor-pointer);
  }

  img.badge {
    top: -3px;
    right: -3px;
    height: 14px;
    pointer-events: none;
  }

  button.badge img {
    height: 14px;
  }
</style>
