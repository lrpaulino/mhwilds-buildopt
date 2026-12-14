<script lang="ts">
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import { specialIconUrl } from '../lib/assets.ts';
  import { DEFAULT_MOTION_VALUE, physicalKind, type ElementKind } from '../lib/damage.ts';
  import { partWeightsFor, type DamageSettings } from '../lib/damageMode.ts';
  import { specialLabel, weaponKindLabel } from '../lib/labels.ts';
  import type { Monster } from '../lib/types.ts';
  import SearchSelect from './ui/SearchSelect.svelte';

  interface Props {
    monsters: Monster[];
    settings: DamageSettings;
    /** Tipo de arma testado (define corte ou impacto e o motion value padrão). */
    weaponKind: string;
  }

  let { monsters, settings = $bindable(), weaponKind }: Props = $props();

  const ELEMENTS: ElementKind[] = ['fire', 'water', 'thunder', 'ice', 'dragon'];

  const monster = $derived(monsters.find((m) => m.id === settings.monsterId) ?? null);
  const pk = $derived(physicalKind(weaponKind));
  const weights = $derived(monster ? partWeightsFor(settings, monster, weaponKind) : []);
  const totalWeight = $derived(weights.reduce((a, b) => a + b, 0));
  const defaultMv = $derived(DEFAULT_MOTION_VALUE[weaponKind] ?? 30);

  const weaknessText = (m: Monster) =>
    m.weaknesses.map((w) => `${specialLabel(w.element)} ${'★'.repeat(w.level)}`).join(', ');
  const pct = (x: number) => Math.round(x * 100);

  function setWeight(i: number, value: number) {
    const next = [...weights];
    next[i] = Math.max(0, Math.min(100, Number.isFinite(value) ? Math.round(value) : 0));
    settings.partWeights = next;
  }

  function selectMonster(id: number | null) {
    settings.monsterId = id;
    settings.partWeights = null;
  }
</script>

<SearchSelect
  items={monsters}
  bind:value={() => settings.monsterId, selectMonster}
  label={(m) => m.name}
  searchText={(m) => `${m.name} ${weaknessText(m)}`}
  placeholder="Buscar monstro por nome ou fraqueza…"
  ariaLabel="Monstro"
>
  {#snippet option(m)}
    <span class="opt">
      <span>{m.name}</span>
      {#if m.weaknesses.length}
        <small>Fraco a {weaknessText(m)}</small>
      {/if}
    </span>
  {/snippet}
</SearchSelect>

{#if monster}
  <div class="parts-head">
    <span class="label" id="parts-label">Onde você bate</span>
    <button
      type="button"
      class="btn-text"
      disabled={settings.partWeights === null}
      onclick={() => (settings.partWeights = null)}
    >
      <RotateCcw size={12} /> Automático
    </button>
  </div>
  <div class="table-wrap">
    <table class="parts" aria-labelledby="parts-label">
      <thead>
        <tr>
          <th scope="col">Parte</th>
          <th scope="col" title="Hitzone físico ({pk === 'blunt' ? 'impacto' : 'corte'})">
            {pk === 'blunt' ? 'Imp.' : 'Corte'}
          </th>
          {#each ELEMENTS as el (el)}
            <th scope="col" title="Hitzone de {specialLabel(el)}">
              <img src={specialIconUrl(el)} alt={specialLabel(el)} />
            </th>
          {/each}
          <th scope="col">Peso</th>
        </tr>
      </thead>
      <tbody>
        {#each monster.parts as part, i (part.key + i)}
          <tr class={[weights[i] > 0 && 'hit']}>
            <th scope="row">{part.name}</th>
            <td class={['hz', part.hitzones[pk] >= 0.45 && 'weak']}>{pct(part.hitzones[pk])}</td>
            {#each ELEMENTS as el (el)}
              <td class={['hz', 'elem', part.hitzones[el] >= 0.2 && 'weak']}>{pct(part.hitzones[el])}</td>
            {/each}
            <td>
              <input
                type="number"
                class="weight"
                min="0"
                max="100"
                step="5"
                value={weights[i]}
                aria-label="Peso de {part.name}"
                onchange={(e) => setWeight(i, e.currentTarget.valueAsNumber)}
              />
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="note">
    {#if totalWeight > 0}
      Os pesos viram a fração dos golpes em cada parte. Destaque: ponto fraco (hitzone ≥ 45) e elemento ≥ 20.
    {:else}
      <span class="warn">Dê peso a pelo menos uma parte.</span>
    {/if}
  </p>
{/if}

<div class="field">
  <label for="wound-rate">Golpes em feridas</label>
  <input
    id="wound-rate"
    type="range"
    min="0"
    max="100"
    step="5"
    value={pct(settings.woundRate)}
    oninput={(e) => (settings.woundRate = e.currentTarget.valueAsNumber / 100)}
  />
  <output for="wound-rate">{pct(settings.woundRate)}%</output>
</div>

<div class="field">
  <label for="motion-value">Golpe de referência (MV)</label>
  <input
    id="motion-value"
    type="number"
    class="mv"
    min="1"
    max="500"
    placeholder={String(defaultMv)}
    value={settings.motionValue ?? ''}
    onchange={(e) => {
      const v = e.currentTarget.valueAsNumber;
      settings.motionValue = Number.isFinite(v) && v > 0 ? Math.round(v) : null;
    }}
  />
  <span class="mv-hint">
    {settings.motionValue == null ? `padrão de ${weaponKindLabel(weaponKind)}` : `padrão: ${defaultMv}`}
  </span>
</div>

<style>
  .opt {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .opt small,
  .note,
  .mv-hint {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .parts-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: var(--sp-3);
  }

  .label,
  .field label {
    color: var(--text-2);
    font-size: var(--fs-sm);
    font-weight: 600;
  }

  .btn-text {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .table-wrap {
    overflow-x: auto;
  }

  .parts {
    width: 100%;
    margin-top: var(--sp-1);
    border-collapse: collapse;
    font-size: var(--fs-xs);
  }

  .parts th,
  .parts td {
    padding: 2px 4px;
    border-bottom: 1px solid var(--border);
    text-align: center;
  }

  .parts thead th {
    color: var(--text-3);
    font-weight: 600;
  }

  .parts thead img {
    width: 14px;
    height: 14px;
    vertical-align: middle;
  }

  .parts tbody th {
    color: var(--text-2);
    font-weight: 500;
    text-align: left;
    white-space: nowrap;
  }

  .parts tr.hit th {
    color: var(--text);
  }

  .hz {
    color: var(--text-3);
    font-variant-numeric: tabular-nums;
  }

  .hz.weak {
    color: var(--gold);
    font-weight: 600;
  }

  .weight {
    width: 3.4rem;
    padding: 1px 4px;
    text-align: right;
  }

  .note {
    margin-top: var(--sp-1);
  }

  .warn {
    color: var(--warn);
  }

  .field {
    display: grid;
    grid-template-columns: 10.5rem 1fr auto;
    align-items: center;
    gap: var(--sp-2);
    margin-top: var(--sp-3);
  }

  .field output {
    min-width: 2.6rem;
    color: var(--gold);
    font-size: var(--fs-sm);
    text-align: right;
  }

  .mv {
    width: 5rem;
  }
</style>
