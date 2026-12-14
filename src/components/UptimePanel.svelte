<script lang="ts">
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import { CONDITIONAL_SKILLS } from '../lib/damageMode.ts';
  import type { Skill } from '../lib/types.ts';

  interface Props {
    /** % de tempo ativo (0..1) por skill; ausente = padrão. */
    uptime: Record<number, number>;
    skillsById: Map<number, Skill>;
  }

  let { uptime = $bindable(), skillsById }: Props = $props();

  const edited = $derived(Object.keys(uptime).length > 0);
  const pct = (x: number) => Math.round(x * 100);

  function set(id: number, value: number, standard: number) {
    const next = { ...uptime };
    if (value === pct(standard)) delete next[id];
    else next[id] = value / 100;
    uptime = next;
  }
</script>

<div class="head">
  <p class="hint">Quanto tempo cada skill condicional fica ativa na luta. Afeta só o cálculo de dano.</p>
  <button type="button" class="btn-text" disabled={!edited} onclick={() => (uptime = {})}>
    <RotateCcw size={12} /> Padrões
  </button>
</div>
<ul class="list">
  {#each CONDITIONAL_SKILLS as c (c.id)}
    {@const value = pct(uptime[c.id] ?? c.uptime)}
    <li>
      <label for="up-{c.id}" title={skillsById.get(c.id)?.description}>{skillsById.get(c.id)?.name ?? c.name}</label>
      <input
        id="up-{c.id}"
        type="range"
        min="0"
        max="100"
        step="5"
        {value}
        oninput={(e) => set(c.id, e.currentTarget.valueAsNumber, c.uptime)}
      />
      <output for="up-{c.id}" class={[c.id in uptime && 'changed']}>{value}%</output>
    </li>
  {/each}
</ul>

<style>
  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--sp-2);
  }

  .hint {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .btn-text {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 4px;
  }

  .list {
    display: grid;
    gap: 2px;
    margin: var(--sp-2) 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 10.5rem 1fr 2.6rem;
    align-items: center;
    gap: var(--sp-2);
    font-size: var(--fs-sm);
  }

  label {
    overflow: hidden;
    color: var(--text-2);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  output {
    color: var(--text-3);
    text-align: right;
  }

  output.changed {
    color: var(--gold);
  }
</style>
