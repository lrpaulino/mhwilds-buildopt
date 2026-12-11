<!--
  Barra de fio da arma: o fio base em cores sólidas e o ganho com Artesanato no máximo, listrado.
-->
<script lang="ts">
  import { HANDICRAFT_STEP, sharpnessWithHandicraft } from '../lib/gamedata.ts';
  import { SHARPNESS_LABEL } from '../lib/labels.ts';

  interface Props {
    base: number[];
    handicraft: number[];
  }

  let { base, handicraft }: Props = $props();

  /** Fio máximo no jogo (base 400 + Artesanato 5 × 10). */
  const MAX = 400 + 5 * HANDICRAFT_STEP;

  const full = $derived(sharpnessWithHandicraft(base, handicraft));
  const segments = $derived(
    base.flatMap((points, i) => [
      { color: i, points, extra: false },
      { color: i, points: full[i] - points, extra: true },
    ]),
  );
  const describe = (list: number[]) =>
    list
      .map((p, i) => (p > 0 ? `${SHARPNESS_LABEL[i]} ${p}` : ''))
      .filter(Boolean)
      .join(', ');
  const label = $derived(
    `Fio: ${describe(base)}. Com Artesanato no máximo: ${describe(full.map((p, i) => p - base[i]))}.`,
  );
</script>

<div class="sharpness" role="img" aria-label={label} title={label}>
  {#each segments as s, i (i)}
    {#if s.points > 0}
      <span class={['seg', `c${s.color}`, s.extra && 'extra']} style:width="{(s.points / MAX) * 100}%"></span>
    {/if}
  {/each}
</div>

<style>
  .sharpness {
    display: flex;
    width: 100%;
    max-width: 260px;
    height: 8px;
    overflow: hidden;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 2px;
  }

  .seg {
    height: 100%;
  }

  .c0 {
    --c: #d6453b;
  }
  .c1 {
    --c: #e3892d;
  }
  .c2 {
    --c: #e8d23c;
  }
  .c3 {
    --c: #6fc03c;
  }
  .c4 {
    --c: #3d8fe0;
  }
  .c5 {
    --c: #f2f2ee;
  }
  .c6 {
    --c: #a660e3;
  }

  .seg {
    background: var(--c);
  }

  .seg.extra {
    background: repeating-linear-gradient(-45deg, var(--c) 0 2px, transparent 2px 4px);
  }
</style>
