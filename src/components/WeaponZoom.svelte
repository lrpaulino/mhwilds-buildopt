<!--
  Imagem da arma ampliada num modal. A imagem do cartão e a do modal têm o mesmo
  view-transition-name (só uma por vez), então o navegador anima uma até a outra (efeito "hero").
-->
<script lang="ts">
  import X from '@lucide/svelte/icons/x';
  import { Dialog } from 'bits-ui';
  import { AURA_PAD, auraLayers, elementAura } from '../lib/aura/elementAura.ts';
  import { weaponIconUrl } from '../lib/assets.ts';
  import { weaponKindLabel } from '../lib/labels.ts';
  import type { Weapon } from '../lib/types.ts';

  interface Props {
    weapon: Weapon;
    src: string;
    open: boolean;
    /** Chamado quando o modal pede para fechar (Esc, clique fora, botão). */
    onClose: () => void;
    /** Nome da View Transition compartilhado com a imagem do cartão. */
    heroName: string;
  }

  let { weapon, src, open, onClose, heroName }: Props = $props();

  const rarityColor = $derived(weapon.rarity >= 5 ? `var(--rar-${weapon.rarity})` : 'var(--rar-low)');
  /** Aura de elemento/status em WebGL (até dois); sem elemento, fica só o brilho da raridade. */
  const layers = $derived(auraLayers(weapon.specials));
  /** Quanto o canvas da aura passa da imagem, de cada lado, em % do lado da imagem. */
  const AURA_OUT = `${(AURA_PAD / (1 - 2 * AURA_PAD)) * 100}%`;
</script>

<Dialog.Root bind:open={() => open, (v) => !v && onClose()}>
  <Dialog.Portal>
    <Dialog.Overlay class="zoom-overlay" />
    <Dialog.Content class="zoom-content" style="--rar: {rarityColor}">
      <div class="zoom-stage" style:--aura-out={AURA_OUT}>
        {#if layers.length > 0}
          <canvas class="zoom-aura" aria-hidden="true" {@attach elementAura({ src, layers })}></canvas>
        {/if}
        <img
          class={['zoom-art', layers.length === 0 && 'rarity-glow']}
          {src}
          alt={weapon.name}
          style:view-transition-name={open ? heroName : undefined}
        />
      </div>
      <div class="zoom-caption">
        <img class="zoom-kind" src={weaponIconUrl(weapon.kind)} alt="" />
        <Dialog.Title class="zoom-title">{weapon.name}</Dialog.Title>
        <span class="rarity" data-r={weapon.rarity}>R{weapon.rarity}</span>
      </div>
      <Dialog.Description class="zoom-desc">{weaponKindLabel(weapon.kind)}</Dialog.Description>
      <Dialog.Close class="zoom-close" aria-label="Fechar">
        <X size={18} />
      </Dialog.Close>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
  :global(.zoom-overlay) {
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    background: rgb(8 6 4 / 0.82);
    backdrop-filter: blur(6px);
  }

  :global(.zoom-content) {
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--sp-2);
    padding: var(--sp-4);
    /* Clique fora da imagem fecha: o conteúdo ocupa a tela, mas só a arte e a legenda recebem clique */
    pointer-events: none;
    outline: none;
  }

  :global(.zoom-content > *) {
    pointer-events: auto;
  }

  .zoom-stage {
    position: relative;
    width: min(70vw, 60vh, 600px);
    aspect-ratio: 1;
  }

  /* Canvas maior que a imagem (a aura passa das bordas da arma), por trás dela */
  .zoom-aura {
    position: absolute;
    inset: calc(-1 * var(--aura-out));
    width: calc(100% + 2 * var(--aura-out));
    height: calc(100% + 2 * var(--aura-out));
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.6s ease;
  }

  /* data-ready é posto pelo elementAura quando a máscara fica pronta */
  .zoom-aura:global([data-ready]) {
    opacity: 1;
  }

  .zoom-art {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    filter: drop-shadow(0 10px 22px rgb(0 0 0 / 0.55));
  }

  /* Sem elemento: brilho suave na cor da raridade, atrás da arma */
  .zoom-art.rarity-glow {
    background: radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--rar) 30%, transparent), transparent 62%);
  }

  .zoom-caption {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }

  .zoom-kind {
    width: 24px;
    height: 24px;
  }

  :global(.zoom-title) {
    color: var(--gold);
    font-family: var(--font-title);
    font-size: var(--fs-lg);
    font-weight: 700;
    text-align: center;
  }

  :global(.zoom-desc) {
    color: var(--text-3);
    font-size: var(--fs-sm);
  }

  :global(.zoom-close) {
    position: absolute;
    top: var(--sp-3);
    right: var(--sp-3);
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    color: var(--text-2);
    background: rgb(255 255 255 / 0.06);
    transition:
      background 0.15s,
      color 0.15s;
  }

  :global(.zoom-close:hover) {
    color: var(--gold);
    background: rgb(255 255 255 / 0.12);
  }

  :global(.zoom-close:focus-visible) {
    box-shadow: var(--focus);
  }
</style>
