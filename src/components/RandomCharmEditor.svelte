<!-- Cadastro do amuleto aleatório: até 3 habilidades com nível e até 3 encaixes de arma ou armadura. -->
<script lang="ts">
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import { CUSTOM_CHARM_MAX } from '../lib/build.svelte.ts';
  import { customCharm } from '../lib/buildHash.ts';
  import type { Charm, CharmSlot, Skill, SkillPair } from '../lib/types.ts';
  import SkillDetail from './SkillDetail.svelte';
  import SlotLevelSelect from './SlotLevelSelect.svelte';
  import SearchSelect from './ui/SearchSelect.svelte';
  import Tip from './ui/Tip.svelte';

  interface Props {
    value: Charm | null;
    skills: Skill[];
    skillsById: Map<number, Skill>;
  }

  let { value = $bindable(), skills, skillsById }: Props = $props();

  const pairs = $derived(value?.skills ?? []);
  const slots = $derived(value?.slots ?? []);
  const options = $derived(
    skills.filter((s) => (s.kind === 'weapon' || s.kind === 'armor') && !pairs.some(([id]) => id === s.id)),
  );

  const set = (p: SkillPair[], s: CharmSlot[]) => (value = customCharm(p, s));
</script>

{#if !value}
  <button type="button" class="btn add-charm" onclick={() => set([], [])}>
    <Plus size={14} /> Cadastrar amuleto aleatório
  </button>
{:else}
  <div class="random-charm" role="group" aria-label="Amuleto aleatório">
    <div class="rc-head">
      <strong>Amuleto aleatório</strong>
      <button type="button" class="btn-text" onclick={() => (value = null)}>remover</button>
    </div>

    <span class="label">Habilidades</span>
    <ul class="rc-skills">
      {#each pairs as [id, lv], i (id)}
        {@const skill = skillsById.get(id)}
        <li>
          <span class="name">
            <Tip>
              {#snippet content()}{#if skill}<SkillDetail {skill} level={lv} />{/if}{/snippet}
              {skill?.name ?? id}
            </Tip>
          </span>
          <select
            aria-label="Nível de {skill?.name ?? id}"
            value={lv}
            onchange={(e) =>
              set(
                pairs.map((p, k) => (k === i ? [id, Number(e.currentTarget.value)] : p)),
                slots,
              )}
          >
            {#each { length: skill?.maxLevel ?? 1 } as _, n (n)}
              <option value={n + 1}>Nv {n + 1}</option>
            {/each}
          </select>
          <button
            type="button"
            class="icon-btn"
            aria-label="Remover {skill?.name ?? id}"
            onclick={() =>
              set(
                pairs.filter((_, k) => k !== i),
                slots,
              )}
          >
            <X size={13} />
          </button>
        </li>
      {/each}
    </ul>
    {#if pairs.length < CUSTOM_CHARM_MAX}
      <SearchSelect
        items={options}
        label={(s) => s.name}
        placeholder="Adicionar habilidade…"
        ariaLabel="Adicionar habilidade ao amuleto aleatório"
        onpick={(s) => set([...pairs, [s.id, 1]], slots)}
      >
        {#snippet option(s)}<span>{s.name}</span>{/snippet}
        {#snippet detail(s)}<SkillDetail skill={s} />{/snippet}
      </SearchSelect>
    {/if}

    <span class="label">Encaixes</span>
    <div class="rc-slots">
      {#each slots as slot, i (i)}
        {@const other = slot.kind === 'weapon' ? 'armor' : 'weapon'}
        <div class="rc-slot">
          <SlotLevelSelect
            bind:value={
              () => slot.size,
              (size) =>
                set(
                  pairs,
                  slots.map((s, k) => (k === i ? { ...s, size } : s)),
                )
            }
            kind={slot.kind}
            label="Encaixe {i + 1}"
            ontogglekind={() =>
              set(
                pairs,
                slots.map((s, k) => (k === i ? { ...s, kind: other } : s)),
              )}
          />
          <button
            type="button"
            class="icon-btn"
            aria-label="Remover encaixe {i + 1}"
            onclick={() =>
              set(
                pairs,
                slots.filter((_, k) => k !== i),
              )}
          >
            <X size={11} />
          </button>
        </div>
      {/each}
      {#if slots.length < CUSTOM_CHARM_MAX}
        <button
          type="button"
          class="icon-btn"
          aria-label="Adicionar encaixe"
          onclick={() => set(pairs, [...slots, { kind: 'armor', size: 1 }])}
        >
          <Plus size={16} />
        </button>
      {/if}
    </div>
    <p class="hint">
      O otimizador escolhe entre este e os amuletos do jogo. Para obrigar o uso, fixe-o na lista acima.
    </p>
  </div>
{/if}

<style>
  .add-charm {
    align-self: flex-start;
    margin-top: var(--sp-2);
    padding: 0.25rem var(--sp-2);
    font-size: var(--fs-xs);
  }

  .random-charm {
    display: flex;
    flex-direction: column;
    gap: var(--sp-1);
    margin-top: var(--sp-2);
    padding: var(--sp-2);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
  }

  .rc-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--gold);
  }

  .label {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .rc-skills {
    display: flex;
    flex-direction: column;
    gap: var(--sp-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rc-skills li {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }

  .rc-skills .name {
    flex: 1;
    min-width: 0;
    font-size: var(--fs-sm);
  }

  select {
    padding: 2px 4px;
    background: var(--overlay);
    color: var(--text);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    font-size: var(--fs-xs);
  }

  .rc-slots {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--sp-2);
  }

  .rc-slot {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 0 var(--sp-1);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
  }

  .hint {
    margin: 0;
    color: var(--text-3);
    font-size: var(--fs-xs);
  }
</style>
