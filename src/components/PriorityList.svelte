<!--
  Lista de prioridades: uma linha por habilidade. Arraste pelo ⠿ (mouse, toque ou teclado)
  para reordenar; o passo − N + define o nível mínimo exigido.
-->
<script lang="ts">
  import GripVertical from '@lucide/svelte/icons/grip-vertical';
  import ListX from '@lucide/svelte/icons/list-x';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import TriangleAlert from '@lucide/svelte/icons/triangle-exclamation-point';
  import X from '@lucide/svelte/icons/x';
  import { tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { dragHandle, dragHandleZone, type DndEvent, type TransformDraggedElementFunction } from 'svelte-dnd-action';
  import { motionMs, rowTransition } from '../lib/animate.ts';
  import { equipmentIconUrl, iconUrl, weaponIconUrl } from '../lib/assets.ts';
  import type { ReachWarning } from '../lib/reach.ts';
  import type { BaseLevels, Skill, TargetSkill } from '../lib/types.ts';
  import SkillDetail from './SkillDetail.svelte';
  import Tip from './ui/Tip.svelte';

  interface Props {
    items: TargetSkill[];
    skillsById: Map<number, Skill>;
    /** Por id de habilidade. */
    base?: Map<number, BaseLevels>;
    /** Tipo da arma escolhida, para o ícone. */
    weaponKind?: string | null;
    /** Habilidades que não saem (ou não chegam ao nível exigido) com a arma, o amuleto e as peças atuais. */
    warnings?: Map<number, ReachWarning>;
  }

  let { items = $bindable(), skillsById, base, weaponKind, warnings }: Props = $props();

  /** Ordem provisória enquanto arrasta; só vira `items` ao soltar (evita otimizar a cada passo). */
  let dragging = $state.raw<TargetSkill[] | null>(null);
  const shown = $derived(dragging ?? items);

  /**
   * Ao começar e ao terminar um arraste, a biblioteca troca a linha por um placeholder de outra chave
   * (e vice-versa). Isso não é uma entrada nem uma saída de verdade, então não anima.
   */
  let inDrag = false;
  const row = (node: Element) => rowTransition(node, { skip: inDrag });

  function onconsider(e: CustomEvent<DndEvent<TargetSkill>>) {
    inDrag = true;
    dragging = e.detail.items;
  }

  async function onfinalize(e: CustomEvent<DndEvent<TargetSkill>>) {
    inDrag = true;
    items = e.detail.items.map(({ id, minLevel }) => ({ id, minLevel }));
    dragging = null;
    await tick();
    inDrag = false;
  }

  /** A cópia que segue o ponteiro não é renderizada pelo Svelte: o número dela é a posição onde vai cair. */
  const showDropRank: TransformDraggedElementFunction = (el, _data, index) => {
    const rank = el?.querySelector('.rank');
    if (rank && index !== undefined) rank.textContent = String(index + 1);
  };

  function step(t: TargetSkill, delta: number, max: number) {
    const next = (t.minLevel ?? 0) + delta;
    t.minLevel = next <= 0 ? null : Math.min(next, max);
  }

  function remove(id: number) {
    items = items.filter((t) => t.id !== id);
  }
</script>

{#if shown.length > 0}
  <div class="toolbar">
    <span class="count">{shown.length} {shown.length === 1 ? 'habilidade' : 'habilidades'}</span>
    <button type="button" class="btn-text clear" onclick={() => (items = [])}>
      <ListX size={13} /> Limpar lista
    </button>
  </div>
{/if}

<ol
  class="list"
  aria-label="Habilidades em ordem de prioridade"
  data-tour="priority-list"
  use:dragHandleZone={{
    items: shown,
    flipDurationMs: motionMs(),
    dropTargetStyle: {},
    transformDraggedElement: showDropRank,
  }}
  {onconsider}
  {onfinalize}
>
  {#each shown as t, i (t.id)}
    {@const s = skillsById.get(t.id)}
    {@const max = s?.maxLevel ?? 1}
    {@const b = base?.get(t.id)}
    {@const warn = warnings?.get(t.id)}
    <li class={['row', warn && `warn-${warn.kind}`]} animate:flip={{ duration: motionMs() }} in:row out:row>
      <span class="handle" use:dragHandle aria-label="Arrastar para reordenar {s?.name ?? ''}">
        <GripVertical size={16} />
      </span>
      <span class="rank">{i + 1}</span>
      {#if s}<img class="icon" src={iconUrl(s.iconKind)} alt="" />{/if}
      {#if warn}
        <Tip text={warn.message}>
          {#snippet trigger(props)}
            <span
              class="warn"
              role="img"
              aria-label={warn.kind === 'none' ? 'Habilidade inalcançável' : 'Nível exigido inalcançável'}
              {...props}
            >
              <TriangleAlert size={15} />
            </span>
          {/snippet}
        </Tip>
      {/if}
      <Tip>
        {#snippet content()}
          {#if s}<SkillDetail skill={s} required={t.minLevel} warning={warn} />{/if}
        {/snippet}
        <span class="name">{s?.name ?? `Habilidade ${t.id}`}</span>
      </Tip>

      {#if b}
        <Tip
          text={[b.weapon && `Arma: +${b.weapon}`, b.charm && `Amuleto: +${b.charm}`].filter(Boolean).join(' · ') +
            ' (já garantido)'}
        >
          <span class="base">
            {#if b.weapon}<img src={weaponKind ? weaponIconUrl(weaponKind) : ''} alt="Arma" />{/if}
            {#if b.charm}<img src={equipmentIconUrl('charm')} alt="Amuleto" />{/if}
            +{b.weapon + b.charm}
          </span>
        </Tip>
      {/if}

      <span class={['stepper', t.minLevel && 'on']} role="group" aria-label="Nível mínimo exigido">
        <button
          type="button"
          class="icon-btn"
          aria-label="Diminuir nível mínimo"
          disabled={!t.minLevel}
          onclick={() => step(t, -1, max)}
        >
          <Minus size={13} />
        </button>
        <span class="value" title={t.minLevel ? `Exige nível ${t.minLevel} ou mais` : 'Sem nível mínimo'}>
          <span class="min">{t.minLevel ?? '–'}</span><small>/{max}</small>
        </span>
        <button
          type="button"
          class="icon-btn"
          aria-label="Aumentar nível mínimo"
          disabled={(t.minLevel ?? 0) >= max}
          onclick={() => step(t, 1, max)}
        >
          <Plus size={13} />
        </button>
      </span>

      <button type="button" class="icon-btn danger" aria-label="Remover {s?.name ?? ''}" onclick={() => remove(t.id)}>
        <X size={15} />
      </button>
    </li>
  {/each}
</ol>

{#if shown.length === 0}
  <p class="empty">Nenhuma habilidade na lista. Busque acima ou use um perfil.</p>
{:else}
  <p class="hint">Arraste pelo <GripVertical size={12} /> para reordenar. − N + define o nível mínimo exigido.</p>
{/if}

<style>
  .empty {
    padding: var(--sp-4);
    border: 1px dashed var(--border);
    border-radius: var(--radius-md);
    color: var(--text-3);
    font-size: var(--fs-sm);
    text-align: center;
  }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .count {
    color: var(--text-2);
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .clear {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .base {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    flex-shrink: 0;
    padding: 0 4px 0 2px;
    border-radius: var(--radius-sm);
    background: var(--ok-soft);
    color: var(--ok);
    font-size: var(--fs-xs);
    font-weight: 700;
    cursor: var(--cursor-help);
  }

  .base img {
    width: 16px;
    height: 16px;
  }

  .list:empty {
    display: none;
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 3px;
    list-style: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    min-height: 2.3rem;
    padding: 0 var(--sp-1) 0 0;
    background: var(--surface-sunken);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
  }

  .row:hover {
    border-color: var(--border-strong);
  }

  .handle {
    display: grid;
    place-items: center;
    align-self: stretch;
    width: 1.6rem;
    color: var(--text-3);
    /* O svelte-dnd-action põe `cursor: grab` inline na alça; só !important vence */
    cursor: var(--cursor-move) !important;
    touch-action: none;
  }

  /* Cópia que segue o mouse durante o arraste (também recebe cursor inline) */
  :global(#dnd-action-dragged-el),
  :global(#dnd-action-dragged-el *) {
    cursor: var(--cursor-move) !important;
  }

  .handle:hover {
    color: var(--gold);
  }

  .rank {
    min-width: 1.1rem;
    color: var(--gold-dim);
    font-family: var(--font-title);
    font-size: var(--fs-sm);
    font-weight: 700;
    text-align: right;
  }

  .icon {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
  }

  .row :global(.tip-anchor) {
    flex: 1;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-size: var(--fs-md);
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: var(--cursor-help);
  }

  .warn {
    display: inline-flex;
    flex-shrink: 0;
    margin-right: -2px;
    color: var(--danger);
    cursor: var(--cursor-help);
  }

  .warn-none {
    border-color: rgba(212, 106, 92, 0.4);
  }

  .warn-none .name {
    color: var(--text-3);
    text-decoration: line-through;
    text-decoration-color: var(--danger);
  }

  .warn-level .min {
    color: var(--danger);
    text-decoration: line-through;
  }

  .stepper {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
  }

  .stepper.on {
    border-color: var(--gold-dim);
    background: var(--gold-soft);
  }

  .stepper .icon-btn {
    width: 1.4rem;
    height: 1.6rem;
  }

  .value {
    min-width: 2.1rem;
    color: var(--text-2);
    font-size: var(--fs-sm);
    font-weight: 700;
    text-align: center;
  }

  .stepper.on .value {
    color: var(--gold-bright);
  }

  .value small {
    color: var(--text-3);
    font-weight: 400;
  }

  .hint {
    display: flex;
    align-items: center;
    gap: 3px;
    color: var(--text-3);
    font-size: var(--fs-xs);
  }
</style>
