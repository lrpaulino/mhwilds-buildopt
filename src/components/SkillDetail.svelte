<!--
  Conteúdo da dica de uma habilidade: tipo, nível máximo, descrição, o que cada nível dá e,
  quando houver, o aviso de alcance (níveis que não dá para alcançar ficam riscados). Com `level`
  (resultado da build), os níveis ativos ficam em destaque e os demais apagados.
-->
<script lang="ts">
  import TriangleAlert from '@lucide/svelte/icons/triangle-exclamation-point';
  import type { Snippet } from 'svelte';
  import type { ReachWarning } from '../lib/reach.ts';
  import type { Skill } from '../lib/types.ts';

  interface Props {
    skill: Skill;
    /** Texto extra na linha de metadados. */
    meta?: string;
    /** Nível mínimo exigido, destacado na lista de níveis. */
    required?: number | null;
    warning?: ReachWarning;
    /** Nível obtido na build: troca "nível máximo" por "nível N de M" e destaca os níveis ativos. */
    level?: number | null;
    /** Seções extras depois da lista de níveis (origem dos pontos, por exemplo). */
    children?: Snippet;
  }

  let { skill, meta, required = null, warning, level = null, children }: Props = $props();

  const KIND_LABEL: Record<Skill['kind'], string> = {
    weapon: 'Habilidade de arma',
    armor: 'Habilidade de armadura',
    set: 'Bônus de conjunto',
    group: 'Bônus de grupo',
  };

  const bonus = $derived(skill.kind === 'set' || skill.kind === 'group');
</script>

<strong class="title">{skill.name}</strong>
<span class="meta">
  {KIND_LABEL[skill.kind] ?? 'Habilidade'} · {level != null
    ? `nível ${level} de ${skill.maxLevel}`
    : `nível máximo ${skill.maxLevel}`}{meta ? ` · ${meta}` : ''}
</span>
{#if skill.description}<span class="desc">{skill.description}</span>{/if}

{#if skill.levels?.length}
  <ol class="levels" aria-label="Efeito por nível">
    {#each skill.levels as lv (lv.level)}
      <li
        class={[
          lv.level === required && 'required',
          warning && lv.level > warning.max && 'out',
          level != null && (lv.level <= level ? 'active' : 'inactive'),
        ]}
      >
        <span class="lv">{bonus && lv.pieces ? `${lv.pieces} peças` : `Nv ${lv.level}`}</span>
        <span class="effect">
          {#if lv.name}<b>{lv.name}:</b>{/if}
          {lv.description}
        </span>
      </li>
    {/each}
  </ol>
{/if}

{@render children?.()}

{#if warning}
  <p class="warning"><TriangleAlert size={14} />{warning.message}</p>
{/if}

<style>
  .title {
    display: block;
    color: var(--gold);
  }

  .meta {
    display: block;
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .desc {
    display: block;
    margin-top: var(--sp-1);
    color: var(--text-2);
  }

  .levels {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px var(--sp-2);
    margin-top: var(--sp-2);
    padding-top: var(--sp-2);
    border-top: 1px solid var(--border);
    font-size: var(--fs-xs);
    list-style: none;
  }

  .levels li {
    display: contents;
  }

  .lv {
    color: var(--gold-dim);
    font-weight: 700;
    white-space: nowrap;
  }

  .effect {
    color: var(--text-2);
  }

  .effect b {
    color: var(--text);
    font-weight: 600;
  }

  .required .lv,
  .required .effect {
    color: var(--gold-bright);
  }

  .active .lv {
    color: var(--ok);
  }

  .active .effect {
    color: var(--text);
  }

  .inactive .lv,
  .inactive .effect {
    color: var(--text-3);
  }

  .out .lv,
  .out .effect {
    color: var(--text-3);
    text-decoration: line-through;
  }

  .warning {
    display: flex;
    gap: var(--sp-1);
    margin-top: var(--sp-2);
    padding: var(--sp-1) var(--sp-2);
    border-radius: var(--radius-sm);
    background: var(--danger-soft);
    color: var(--danger);
    font-size: var(--fs-xs);
  }

  .warning :global(svg) {
    flex-shrink: 0;
    margin-top: 1px;
  }
</style>
