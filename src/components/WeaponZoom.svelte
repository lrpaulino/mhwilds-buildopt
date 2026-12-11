<!--
  Imagem da arma ampliada num modal. A imagem do cartão e o palco do modal (arma + aura) têm o
  mesmo view-transition-name (só um por vez), então o navegador anima um até o outro (efeito
  "hero"). A aura já vem pronta (prepareAura, ao escolher a arma) e cresce junto com a arma.
  Clicar em qualquer lugar ou apertar Esc fecha.
-->
<script lang="ts">
  import { Dialog } from 'bits-ui';
  import { AURA_PAD, auraLayers, auraSlot } from '../lib/aura/elementAura.ts';
  import { weaponIconUrl } from '../lib/assets.ts';
  import { weaponKindLabel } from '../lib/labels.ts';
  import type { Weapon } from '../lib/types.ts';

  interface Props {
    weapon: Weapon;
    src: string;
    open: boolean;
    /** Chamado quando o modal pede para fechar (Esc ou clique em qualquer lugar). */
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
    <Dialog.Content class="zoom-content" style="--rar: {rarityColor}" onclick={onClose}>
      <div class="zoom-stage" style:--aura-out={AURA_OUT} style:view-transition-name={open ? heroName : undefined}>
        {#if layers.length > 0}
          <div class="zoom-aura" {@attach auraSlot(src, layers)}></div>
        {/if}
        <img class={['zoom-art', layers.length === 0 && 'rarity-glow']} {src} alt={weapon.name} />
      </div>
      <div class="zoom-caption">
        <img class="zoom-kind" src={weaponIconUrl(weapon.kind)} alt="" />
        <Dialog.Title class="zoom-title">{weapon.name}</Dialog.Title>
        <span class="rarity" data-r={weapon.rarity}>R{weapon.rarity}</span>
      </div>
      <Dialog.Description class="zoom-desc">
        {weaponKindLabel(weapon.kind)}<span class="sr-only">. Clique em qualquer lugar ou aperte Esc para fechar.</span>
      </Dialog.Description>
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
    outline: none;
    /* Clicar em qualquer lugar fecha */
    cursor: var(--cursor-pointer);
  }

  .zoom-stage {
    position: relative;
    width: min(70vw, 60vh, 600px);
    aspect-ratio: 1;
  }

  /* Slot da aura, maior que a imagem (a aura passa das bordas da arma), por trás dela */
  .zoom-aura {
    position: absolute;
    inset: calc(-1 * var(--aura-out));
    pointer-events: none;
  }

  /* O canvas vem pronto do prepareAura (elementAura.ts) */
  .zoom-aura :global(.aura-canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }

  /* Só quando o zoom abre antes de a aura terminar de carregar */
  .zoom-aura :global(.aura-fade-in) {
    animation: aura-in 0.5s ease both;
  }

  @keyframes aura-in {
    from {
      opacity: 0;
    }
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
</style>
