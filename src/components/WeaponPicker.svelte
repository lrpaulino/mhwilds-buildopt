<!--
  Seletor de arma: grade de tipos (7×2), filtros de raridade (exata), elemento e encaixes,
  busca e cartão da arma escolhida.
-->
<script lang="ts">
  import CircleOff from '@lucide/svelte/icons/circle-off';
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import { Slider, ToggleGroup } from 'bits-ui';
  import { untrack } from 'svelte';
  import { slotIconUrl, specialIconUrl, statIconUrl, weaponIconUrl, weaponImageUrl } from '../lib/assets.ts';
  import {
    AMMO_LABEL,
    COATING_LABEL,
    PHIAL_LABEL,
    SHELL_LABEL,
    SPECIAL_AMMO_LABEL,
    SPECIAL_LABEL,
    WEAPON_KINDS,
    labelOf,
    specialLabel,
    weaponKindLabel,
  } from '../lib/labels.ts';
  import type { Skill, Weapon } from '../lib/types.ts';
  import { auraLayers, prepareAura } from '../lib/aura/elementAura.ts';
  import { withViewTransition } from '../lib/viewTransition.ts';
  import SharpnessBar from './SharpnessBar.svelte';
  import SlotLevelSelect from './SlotLevelSelect.svelte';
  import WeaponZoom from './WeaponZoom.svelte';
  import SearchSelect from './ui/SearchSelect.svelte';
  import Tip from './ui/Tip.svelte';

  interface Props {
    weapons: Weapon[];
    skillsById: Map<number, Skill>;
    value: number | null;
    /** Tipo de arma marcado. Sempre há um: começa no da arma escolhida ou no Espadão. */
    kind?: string;
  }

  let { weapons, skillsById, value = $bindable(), kind = $bindable(WEAPON_KINDS[0].kind) }: Props = $props();

  const ELEMENTS = Object.keys(SPECIAL_LABEL);
  /** Valor do filtro de elemento para armas sem elemento nem status. */
  const NO_ELEMENT = 'none';
  const MAX_SLOTS = 3;

  const current = $derived(weapons.find((w) => w.id === value) ?? null);
  /** Arma cuja imagem não carregou (nem toda arma tem): o cartão mostra o ícone do tipo. */
  let failedImage = $state<number | null>(null);
  /** Imagem ampliada no modal (WeaponZoom). */
  let zoomOpen = $state(false);
  /** view-transition-name da imagem: fica no cartão ou no modal, nunca nos dois. */
  const HERO = 'weapon-hero';
  // Filtros começam na arma já escolhida (ex.: vinda do link)
  const initial = untrack(() => current);
  if (initial) kind = initial.kind;
  let rarity = $state(initial?.rarity ?? 8);
  let element = $state('');
  /** Encaixes exigidos, em fila: `level` é o nível mínimo do encaixe (1 a 3). */
  let slotFilter = $state<{ key: number; level: number }[]>([]);
  let nextKey = 0;
  const emptySlots = $derived(Array.from({ length: MAX_SLOTS - slotFilter.length }, (_, i) => slotFilter.length + i));

  /** A arma tem encaixes que comportam todos os pedidos (comparando do maior para o menor). */
  function fitsSlots(w: Weapon) {
    if (slotFilter.length === 0) return true;
    const have = [...w.slots].sort((a, b) => b - a);
    const want = slotFilter.map((s) => s.level).sort((a, b) => b - a);
    return want.length <= have.length && want.every((lv, i) => lv <= have[i]);
  }

  function hasElement(w: Weapon) {
    if (!element) return true;
    if (element === NO_ELEMENT) return w.specials.length === 0;
    return w.specials.some((s) => s.type === element);
  }

  const matching = $derived(
    weapons
      .filter((w) => w.kind === kind && w.rarity === rarity && hasElement(w) && fitsSlots(w))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  );
  // A arma escolhida continua na lista mesmo fora dos filtros, para o campo mostrar o nome
  const filtered = $derived(current && !matching.includes(current) ? [current, ...matching] : matching);

  function addSlot() {
    if (slotFilter.length < MAX_SLOTS) slotFilter.push({ key: nextKey++, level: 1 });
  }

  const skillName = (id: number) => skillsById.get(id)?.name ?? `Habilidade ${id}`;
  const searchText = (w: Weapon) =>
    [
      w.name,
      weaponKindLabel(w.kind),
      ...w.skills.map(([id]) => skillName(id)),
      ...w.specials.map((s) => specialLabel(s.type)),
    ].join(' ');

  /** Detalhes do tipo de arma (projétil, frasco, inseto, munições, revestimentos, melodias). */
  function kindDetails(w: Weapon): { label: string; value: string }[] {
    const out: { label: string; value: string }[] = [];
    if (w.shell) out.push({ label: 'Projétil', value: `${labelOf(SHELL_LABEL, w.shell.type)} nv ${w.shell.level}` });
    if (w.phial) {
      const name = labelOf(PHIAL_LABEL, w.phial.type);
      out.push({ label: 'Frasco', value: w.phial.value ? `${name} ${w.phial.value}` : name });
    }
    if (w.kinsectLevel != null) out.push({ label: 'Inseto', value: `nv ${w.kinsectLevel}` });
    if (w.ammo) {
      const main = w.ammo.filter((a) => a.kind !== 'tranq');
      out.push({
        label: 'Munição',
        value: main.map((a) => `${labelOf(AMMO_LABEL, a.kind)} ${a.level}${a.rapid ? ' (rápida)' : ''}`).join(', '),
      });
    }
    if (w.specialAmmo) out.push({ label: 'Especial', value: labelOf(SPECIAL_AMMO_LABEL, w.specialAmmo) });
    if (w.coatings) {
      out.push({ label: 'Revestimentos', value: w.coatings.map((c) => labelOf(COATING_LABEL, c)).join(', ') });
    }
    if (w.songs) out.push({ label: 'Melodias', value: w.songs.join(', ') });
    return out;
  }

  function setKind(k: string) {
    // Clicar no tipo já marcado não desmarca: sempre há um tipo escolhido
    if (!k || k === kind) return;
    kind = k;
    if (current && current.kind !== k) value = null;
  }
</script>

{#snippet specials(w: Weapon)}
  {#each w.specials as s, i (i)}
    <span class={['special', s.hidden && 'hidden']} title={s.hidden ? 'Elemento oculto' : specialLabel(s.type)}>
      <img src={specialIconUrl(s.type)} alt={specialLabel(s.type)} />{s.hidden ? `(${s.value})` : s.value}
    </span>
  {/each}
{/snippet}

{#snippet slots(list: number[])}
  {#if list.length > 0}
    <span class="slots">
      {#each list as s, i (i)}
        <img src={slotIconUrl('weapon', s)} alt="Encaixe {s}" title="Encaixe nível {s}" />
      {/each}
    </span>
  {/if}
{/snippet}

<div class="weapon-picker">
  <ToggleGroup.Root
    type="single"
    bind:value={() => kind, setKind}
    class="kind-grid"
    aria-label="Tipo de arma"
    data-tour="weapon-kinds"
  >
    {#each WEAPON_KINDS as k (k.kind)}
      <Tip text={k.label} side="bottom" action>
        {#snippet trigger(tipProps)}
          <ToggleGroup.Item
            {...tipProps}
            value={k.kind}
            aria-label={k.label}
            class={['kind-btn', kind === k.kind && 'active']}
          >
            <img src={weaponIconUrl(k.kind)} alt="" />
          </ToggleGroup.Item>
        {/snippet}
      </Tip>
    {/each}
  </ToggleGroup.Root>

  <div class="main">
    <div class="filter-head">
      <span class="kind-name">{weaponKindLabel(kind)}</span>
      <span class="count">{matching.length} {matching.length === 1 ? 'arma' : 'armas'}</span>
    </div>

    <div class="filters" data-tour="weapon-filters">
      <span class="label" id="rarity-label">Raridade</span>
      <Slider.Root
        type="single"
        bind:value={rarity}
        min={1}
        max={8}
        step={1}
        class="rar-slider"
        aria-labelledby="rarity-label"
      >
        {#snippet children({ tickItems })}
          <span class="rar-track"></span>
          <Slider.Range class="rar-range" />
          {#each tickItems as { index, value: tick } (index)}
            <Slider.TickLabel {index} position="bottom" class={['rar-tick-label', tick === rarity && 'active']}>
              {tick}
            </Slider.TickLabel>
          {/each}
          <Slider.Thumb index={0} class="rar-thumb" aria-label="Raridade {rarity}" />
        {/snippet}
      </Slider.Root>

      <span class="label">Elemento</span>
      <ToggleGroup.Root type="single" bind:value={element} class="elem-group" aria-label="Elemento ou status">
        {#each ELEMENTS as el (el)}
          <Tip text={specialLabel(el)} action>
            {#snippet trigger(tipProps)}
              <ToggleGroup.Item
                {...tipProps}
                value={el}
                aria-label={specialLabel(el)}
                class={['elem-btn', element === el && 'active']}
              >
                <img src={specialIconUrl(el)} alt="" />
              </ToggleGroup.Item>
            {/snippet}
          </Tip>
        {/each}
        <Tip text="Sem elemento" action>
          {#snippet trigger(tipProps)}
            <ToggleGroup.Item
              {...tipProps}
              value={NO_ELEMENT}
              aria-label="Sem elemento"
              class={['elem-btn', element === NO_ELEMENT && 'active']}
            >
              <CircleOff size={15} />
            </ToggleGroup.Item>
          {/snippet}
        </Tip>
      </ToggleGroup.Root>

      <span class="label">Encaixes</span>
      <div class="slot-filter" role="group" aria-label="Encaixes mínimos da arma">
        <div class="slot-boxes">
          {#each slotFilter as slot, i (slot.key)}
            <div class="slot-box filled">
              <SlotLevelSelect bind:value={slot.level} kind="weapon" label="Encaixe {i + 1}" />
              <button
                type="button"
                class="remove"
                aria-label="Remover encaixe {i + 1}"
                onclick={() => slotFilter.splice(i, 1)}
              >
                <X size={11} />
              </button>
            </div>
          {/each}
          {#each emptySlots as n (`empty-${n}`)}
            <div class="slot-box empty">
              {#if n === slotFilter.length}
                <Tip text="Adicionar encaixe (nível 1)" onclick={addSlot}>
                  {#snippet trigger(props)}
                    <button type="button" class="add" aria-label="Adicionar encaixe" {...props}>
                      <Plus size={16} />
                    </button>
                  {/snippet}
                </Tip>
              {/if}
            </div>
          {/each}
        </div>
        {#if slotFilter.length > 0}
          <button type="button" class="btn-text" onclick={() => (slotFilter = [])}>limpar</button>
        {/if}
      </div>
    </div>

    <div data-tour="weapon-search">
      <SearchSelect
        items={filtered}
        bind:value
        label={(w) => w.name}
        {searchText}
        placeholder="Buscar arma por nome, elemento ou habilidade…"
        ariaLabel="Arma"
      >
        {#snippet detail(w)}
          <strong class="tip-title">{w.name}</strong>
          <span class="tip-meta">{weaponKindLabel(w.kind)} · Raridade {w.rarity}</span>
          <span class="tip-stats">
            <img src={statIconUrl('attack')} alt="Ataque" />{w.attack}
            <img src={statIconUrl('affinity')} alt="Afinidade" />{w.affinity > 0 ? '+' : ''}{w.affinity}%
            {@render specials(w)}
            {@render slots(w.slots)}
          </span>
          {#if w.skills.length > 0}
            <span class="tip-meta">{w.skills.map(([id, lv]) => `${skillName(id)} +${lv}`).join(' · ')}</span>
          {/if}
        {/snippet}
        {#snippet leading(w)}
          <span class="rarity" data-r={w.rarity}>R{w.rarity}</span>
        {/snippet}
        {#snippet option(w)}
          <img class="kind-icon" src={weaponIconUrl(w.kind)} alt={weaponKindLabel(w.kind)} />
          <span class="rarity" data-r={w.rarity}>R{w.rarity}</span>
          <span class="opt-name">{w.name}</span>
          {@render specials(w)}
          {@render slots(w.slots)}
        {/snippet}
      </SearchSelect>
    </div>

    {#if current}
      {@const details = kindDetails(current)}
      {@const hasImage = failedImage !== current.id}
      <div class="weapon-card" data-tour="weapon-card">
        {#if hasImage}
          <button
            type="button"
            class="card-art-btn"
            aria-label="Ampliar imagem de {current.name}"
            onclick={() => withViewTransition(() => (zoomOpen = true))}
          >
            <img
              class="card-art"
              src={weaponImageUrl(current.id)}
              alt=""
              style:view-transition-name={zoomOpen ? undefined : HERO}
              onerror={() => (failedImage = current.id)}
              {@attach () => void prepareAura(weaponImageUrl(current.id), auraLayers(current.specials))}
            />
          </button>
          <WeaponZoom
            weapon={current}
            src={weaponImageUrl(current.id)}
            open={zoomOpen}
            heroName={HERO}
            onClose={() => withViewTransition(() => (zoomOpen = false))}
          />
        {:else}
          <img class="card-art fallback" src={weaponIconUrl(current.kind)} alt={weaponKindLabel(current.kind)} />
        {/if}
        <div class="card-body">
          <div class="card-head">
            <strong class="card-name">{current.name}</strong>
            <span class="rarity" data-r={current.rarity}>R{current.rarity}</span>
          </div>
          <div class="stats">
            <span class="stat" title="Ataque">
              <img src={statIconUrl('attack')} alt="Ataque" /><strong>{current.attack}</strong>
            </span>
            <span class="stat" title="Afinidade">
              <img src={statIconUrl('affinity')} alt="Afinidade" />
              <strong class={[current.affinity > 0 && 'pos', current.affinity < 0 && 'neg']}>
                {current.affinity > 0 ? '+' : ''}{current.affinity}%
              </strong>
            </span>
            {#if current.specials.length > 0}<span class="stat">{@render specials(current)}</span>{/if}
            {@render slots(current.slots)}
          </div>
          {#if current.sharpness}
            <SharpnessBar base={current.sharpness} handicraft={current.handicraft ?? []} />
          {/if}
          {#if details.length > 0 || current.series}
            <dl class="details">
              {#if current.series}<div>
                  <dt>Árvore</dt>
                  <dd>{current.series}</dd>
                </div>{/if}
              {#each details as d (d.label)}
                <div>
                  <dt>{d.label}</dt>
                  <dd>{d.value}</dd>
                </div>
              {/each}
            </dl>
          {/if}
          {#if current.skills.length > 0}
            <ul class="skills">
              {#each current.skills as [id, level] (id)}
                <li>{skillName(id)} <strong>+{level}</strong></li>
              {/each}
            </ul>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .weapon-picker {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--sp-3);
    align-items: start;
  }

  .weapon-picker :global(.kind-grid) {
    display: grid;
    grid-template-columns: repeat(2, 38px);
    grid-auto-rows: 38px;
    gap: 3px;
  }

  .weapon-picker :global(.kind-btn) {
    display: grid;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    transition:
      border-color 0.15s,
      background 0.15s;
  }

  .weapon-picker :global(.kind-btn img) {
    width: 28px;
    height: 28px;
    object-fit: contain;
    opacity: 0.6;
    filter: grayscale(0.4);
  }

  .weapon-picker :global(.kind-btn:hover) {
    border-color: var(--gold-dim);
  }

  .weapon-picker :global(.kind-btn:hover img),
  .weapon-picker :global(.kind-btn.active img) {
    opacity: 1;
    filter: none;
  }

  .weapon-picker :global(.kind-btn.active) {
    border-color: var(--gold);
    background: var(--gold-soft);
  }

  .main {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
    min-width: 0;
  }

  .filter-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .kind-name {
    color: var(--gold);
    font-family: var(--font-title);
    font-weight: 700;
  }

  .count,
  .label {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .filters {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: var(--sp-2) var(--sp-3);
  }

  /* Raridade: Slider do Bits UI com os números embaixo */
  .filters :global(.rar-slider) {
    position: relative;
    display: block;
    height: 18px;
    margin: 0 8px 16px;
    touch-action: none;
    cursor: var(--cursor-pointer);
  }

  .rar-track,
  .filters :global(.rar-range) {
    position: absolute;
    top: 7px;
    height: 4px;
    border-radius: 2px;
  }

  .rar-track {
    left: 0;
    right: 0;
    background: var(--border);
  }

  .filters :global(.rar-range) {
    background: var(--gold);
  }

  .filters :global(.rar-thumb) {
    top: 1px;
    width: 16px;
    height: 16px;
    border: 2px solid var(--bg);
    border-radius: 50%;
    background: var(--gold);
    cursor: var(--cursor-move);
  }

  .filters :global(.rar-thumb:focus-visible) {
    box-shadow: var(--focus);
  }

  .filters :global(.rar-tick-label) {
    margin-top: 1px;
    color: var(--text-3);
    font-size: var(--fs-xs);
    font-weight: 700;
  }

  .filters :global(.rar-tick-label.active) {
    color: var(--gold-bright);
  }

  /* Elemento */
  /* Linha 1: elementos; linha 2: status e "sem elemento" */
  .filters :global(.elem-group) {
    display: grid;
    grid-template-columns: repeat(5, 26px);
    gap: 2px;
  }

  .filters :global(.elem-btn) {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    color: var(--text-2);
    opacity: 0.6;
  }

  .filters :global(.elem-btn img) {
    width: 18px;
    height: 18px;
  }

  .filters :global(.elem-btn:hover) {
    opacity: 1;
  }

  .filters :global(.elem-btn.active) {
    border-color: var(--gold);
    background: var(--gold-soft);
    opacity: 1;
  }

  /* Encaixes: 3 caixinhas; o "x" de remover aparece só no hover (ou foco) da caixinha */
  .slot-filter {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }

  .slot-boxes {
    display: flex;
    gap: 4px;
  }

  .slot-box {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 52px;
    height: 50px;
    border-radius: var(--radius-sm);
  }

  .slot-box.empty {
    border: 1px dashed var(--border);
  }

  .slot-box.filled {
    border: 1px solid var(--gold-dim);
    background: var(--gold-soft);
  }

  .remove {
    position: absolute;
    top: -6px;
    right: -6px;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border: 1px solid var(--border-strong);
    border-radius: 50%;
    background: var(--bg);
    color: var(--text-2);
    opacity: 0;
    transform: scale(0.7);
    pointer-events: none;
    transition:
      opacity 0.15s,
      transform 0.15s;
  }

  .slot-box:hover .remove,
  .slot-box:focus-within .remove {
    opacity: 1;
    transform: scale(1);
    pointer-events: auto;
  }

  /* Telas de toque não têm hover: o "x" fica sempre visível */
  @media (hover: none) {
    .remove {
      opacity: 1;
      transform: none;
      pointer-events: auto;
    }
  }

  .remove:hover {
    border-color: var(--danger);
    color: var(--danger);
  }

  .add {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    color: var(--text-3);
  }

  .add:hover {
    color: var(--gold);
  }

  .tip-title {
    display: block;
    color: var(--gold);
  }

  .tip-meta {
    display: block;
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .tip-stats {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px var(--sp-1);
    margin: 3px 0;
  }

  .tip-stats > img {
    width: 16px;
    height: 16px;
  }

  .kind-icon {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
  }

  .opt-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .special {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--text-2);
    font-size: var(--fs-xs);
    white-space: nowrap;
  }

  .special.hidden {
    opacity: 0.6;
  }

  .special img,
  .slots img {
    width: 16px;
    height: 16px;
  }

  .slots {
    display: inline-flex;
    gap: 1px;
  }

  .weapon-card {
    display: flex;
    gap: var(--sp-3);
    padding: var(--sp-3);
    background: var(--surface-sunken);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
  }

  /* Arte da arma solta no cartão, sem moldura; clicar amplia (WeaponZoom) */
  .card-art-btn {
    flex-shrink: 0;
    align-self: center;
    border-radius: var(--radius-md);
    cursor: var(--cursor-pointer);
  }

  .card-art-btn:focus-visible {
    box-shadow: var(--focus);
  }

  .card-art-btn .card-art {
    transition: transform 0.2s ease;
  }

  .card-art-btn:hover .card-art {
    transform: scale(1.05);
  }

  .card-art {
    display: block;
    width: 104px;
    height: 104px;
    flex-shrink: 0;
    align-self: center;
    object-fit: contain;
    filter: drop-shadow(0 6px 10px rgb(0 0 0 / 0.45));
  }

  .card-art.fallback {
    width: 48px;
    height: 48px;
    margin: 28px;
    opacity: 0.5;
    filter: none;
  }

  .card-body {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
    min-width: 0;
  }

  .card-head {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }

  .card-name {
    min-width: 0;
    color: var(--gold);
    font-family: var(--font-title);
    line-height: 1.2;
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--sp-2) var(--sp-3);
  }

  .stat {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .stat > img {
    width: 18px;
    height: 18px;
  }

  .pos {
    color: var(--ok);
  }

  .neg {
    color: var(--danger);
  }

  .details {
    display: flex;
    flex-wrap: wrap;
    gap: 2px var(--sp-3);
    font-size: var(--fs-xs);
  }

  .details div {
    display: flex;
    gap: 4px;
  }

  .details dt {
    color: var(--text-3);
  }

  .details dd {
    color: var(--text-2);
  }

  .skills {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1) var(--sp-3);
    color: var(--text-2);
    font-size: var(--fs-sm);
    list-style: none;
  }

  .skills strong {
    color: var(--gold);
  }

  @media (max-width: 520px) {
    .weapon-picker {
      grid-template-columns: 1fr;
    }

    .weapon-picker :global(.kind-grid) {
      grid-template-columns: repeat(7, 1fr);
    }

    .card-art {
      width: 80px;
      height: 80px;
    }

    .card-art.fallback {
      margin: 16px;
    }
  }
</style>
