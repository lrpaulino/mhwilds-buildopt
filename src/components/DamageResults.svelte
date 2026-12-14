<script lang="ts">
  import BadgeCheck from '@lucide/svelte/icons/badge-check';
  import IdCard from '@lucide/svelte/icons/id-card';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import { weaponIconUrl } from '../lib/assets.ts';
  import { SKILL_EFFECTS } from '../lib/damage.ts';
  import type { ComparisonRow } from '../lib/damageMode.ts';
  import type { Skill, Weapon } from '../lib/types.ts';

  interface Props {
    rows: ComparisonRow[];
    /** Linha cuja build aparece em detalhe. */
    selected: string | null;
    weaponsById: Map<number, Weapon>;
    skillsById: Map<number, Skill>;
    /** Armas já calculadas / total, enquanto a busca roda. */
    progress: { done: number; total: number } | null;
    /** Abre a ficha de loadout da linha. */
    onsheet: (key: string) => void;
  }

  let { rows, selected = $bindable(), weaponsById, skillsById, progress, onsheet }: Props = $props();

  const fmt = (x: number) => x.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const pctFmt = (x: number) => `${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

  /** Skills de dano da build, na ordem da tabela de efeitos. */
  const damageSkills = (row: ComparisonRow) =>
    [...row.candidate.levels]
      .filter(([id, lv]) => lv > 0 && SKILL_EFFECTS[id])
      .map(([id, lv]) => `${skillsById.get(id)?.name ?? SKILL_EFFECTS[id].name} ${lv}`);
</script>

{#if progress && progress.done < progress.total}
  <p class="progress" role="status">
    <LoaderCircle size={14} class="spin" /> Calculando arma {progress.done + 1} de {progress.total}…
  </p>
{/if}

<div class="table-wrap">
  <table class="compare">
    <caption class="sr-only">Comparação de builds por dano esperado por golpe</caption>
    <thead>
      <tr>
        <th scope="col">Build</th>
        <th scope="col" class="num">Físico</th>
        <th scope="col" class="num">Elemental</th>
        <th scope="col" class="num">Total</th>
        <th scope="col" class="num">vs. melhor</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as row (row.key)}
        {@const weapon = weaponsById.get(row.weaponId)}
        {@const skills = damageSkills(row)}
        <tr class={[selected === row.key && 'selected']}>
          <th scope="row">
            <button type="button" class="pick" aria-pressed={selected === row.key} onclick={() => (selected = row.key)}>
              <img src={weaponIconUrl(weapon?.kind ?? 'great-sword')} alt="" />
              <span class="name">
                <strong>{row.label}</strong>
                <small>{weapon?.name ?? row.weaponId}</small>
              </span>
            </button>
            {#if row.proven}
              <span class="status ok"><BadgeCheck size={12} /> ótimo comprovado</span>
            {:else if row.gap != null}
              <span class="status">no máximo {pctFmt(row.gap)} abaixo do ótimo</span>
            {/if}
            {#if skills.length}
              <span class="skills">{skills.join(' · ')}</span>
            {/if}
            <button type="button" class="sheet-btn" onclick={() => onsheet(row.key)}>
              <IdCard size={13} /> Ficha
              <span class="sr-only">da build {row.label}</span>
            </button>
          </th>
          <td class="num" data-label="Físico">{fmt(row.candidate.damage.physical)}</td>
          <td class="num" data-label="Elemental">
            {row.candidate.damage.elemental > 0 ? fmt(row.candidate.damage.elemental) : '—'}
          </td>
          <td class="num total" data-label="Total">{fmt(row.candidate.damage.total)}</td>
          <td class="num" data-label="vs. melhor">
            <span class="rel" style:--rel={row.relative}>{pctFmt(row.relative)}</span>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .progress {
    display: inline-flex;
    align-items: center;
    gap: var(--sp-1);
    margin-bottom: var(--sp-2);
    color: var(--text-2);
    font-size: var(--fs-sm);
  }

  .table-wrap {
    overflow-x: auto;
    container: compare / inline-size;
  }

  /* Tela estreita: a build ocupa a linha toda e os números vão para baixo, com rótulo */
  @container compare (max-width: 30rem) {
    .compare thead {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    .compare tr {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      border-bottom: 1px solid var(--border);
    }

    .compare tbody th {
      grid-column: 1 / -1;
      padding-bottom: 0;
      border-bottom: 0;
    }

    .compare tbody td {
      border-bottom: 0;
    }

    .compare tbody td::before {
      content: attr(data-label);
      display: block;
      color: var(--text-3);
      font-size: var(--fs-xs);
      font-weight: 400;
    }
  }

  .compare {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-sm);
  }

  .compare th,
  .compare td {
    padding: var(--sp-2);
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }

  .compare thead th {
    color: var(--text-3);
    font-size: var(--fs-xs);
    font-weight: 600;
    text-align: left;
  }

  .num {
    text-align: right !important;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .total {
    color: var(--gold);
    font-weight: 700;
  }

  tbody th {
    font-weight: 400;
    text-align: left;
  }

  tr.selected {
    background: var(--gold-soft);
  }

  .pick {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
  }

  .pick img {
    width: 26px;
    height: 26px;
  }

  .name {
    display: flex;
    flex-direction: column;
  }

  .name strong {
    color: var(--text);
  }

  .pick:hover strong,
  tr.selected .name strong {
    color: var(--gold);
  }

  .name small,
  .status,
  .skills {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .status {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    margin-top: 2px;
  }

  .status.ok {
    color: var(--ok);
  }

  .skills {
    display: block;
    margin-top: 2px;
    color: var(--text-2);
  }

  .sheet-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-top: var(--sp-1);
    padding: 2px var(--sp-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    color: var(--text-2);
    font-size: var(--fs-xs);
  }

  .sheet-btn:hover {
    border-color: var(--gold-dim);
    color: var(--gold);
  }

  .rel {
    display: inline-block;
    min-width: 3.4rem;
    padding: 0 4px;
    border-radius: var(--radius-sm);
    background: linear-gradient(90deg, var(--gold-soft) calc(var(--rel) * 100%), transparent calc(var(--rel) * 100%));
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
