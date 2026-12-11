<!--
  Escolha de habilidades: filtro por categoria, busca única (clique ou Enter adiciona direto)
  e perfis prontos (sugerido para a arma, do tipo de arma e gerais).
-->
<script lang="ts">
  import TriangleAlert from '@lucide/svelte/icons/triangle-exclamation-point';
  import { ToggleGroup } from 'bits-ui';
  import { equipmentIconUrl, iconUrl, weaponIconUrl } from '../lib/assets.ts';
  import { profileGroups, type Profile } from '../lib/profiles.ts';
  import type { ReachWarning } from '../lib/reach.ts';
  import type { BaseLevels, Skill, Weapon } from '../lib/types.ts';
  import SkillDetail from './SkillDetail.svelte';
  import SearchSelect from './ui/SearchSelect.svelte';
  import Tip from './ui/Tip.svelte';

  interface Props {
    skills: Skill[];
    /** Ids já na lista de prioridades. */
    selected: Set<number>;
    /** Recebe os ids a adicionar, na ordem. */
    onadd: (ids: number[]) => void;
    /** Pontos que a arma e o amuleto fixo já dão, por id de habilidade. */
    base: Map<number, BaseLevels>;
    /** Tipo de arma marcado no passo 1 (define os perfis). */
    weaponKind: string;
    weapon: Weapon | null;
    /** Habilidades que não saem com a arma, o amuleto e as peças atuais. */
    unreachable?: Map<number, ReachWarning>;
  }

  let { skills, selected, onadd, base, weaponKind, weapon, unreachable }: Props = $props();

  const CATEGORIES = [
    { kind: 'attack', label: 'Ataque' },
    { kind: 'affinity', label: 'Afinidade' },
    { kind: 'element', label: 'Elemento' },
    { kind: 'handicraft', label: 'Afiação' },
    { kind: 'ranged', label: 'Distância' },
    { kind: 'defense', label: 'Defesa' },
    { kind: 'health', label: 'Saúde' },
    { kind: 'stamina', label: 'Vigor' },
    { kind: 'offense', label: 'Ofensivo' },
    { kind: 'utility', label: 'Utilidade' },
    { kind: 'item', label: 'Itens' },
    { kind: 'gathering', label: 'Coleta' },
    { kind: 'group', label: 'Grupo' },
    { kind: 'set', label: 'Conjunto' },
  ];
  const ALL = CATEGORIES.map((c) => c.kind);

  let categories = $state<string[]>([...ALL]);

  const visible = $derived.by(() => {
    const active = new Set(categories);
    return skills.filter((s) => active.has(s.iconKind)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  });

  const skillIds = $derived(new Set(skills.map((s) => s.id)));
  const skillsById = $derived(new Map(skills.map((s) => [s.id, s])));
  const granted = $derived(
    [...base]
      .map(([id, b]) => ({ skill: skillsById.get(id), ...b }))
      .filter((g): g is BaseLevels & { skill: Skill } => g.skill != null)
      .sort((a, b) => b.weapon + b.charm - (a.weapon + a.charm) || a.skill.name.localeCompare(b.skill.name, 'pt-BR')),
  );

  function toggleAll() {
    categories = categories.length === ALL.length ? [] : [...ALL];
  }

  const groups = $derived(
    profileGroups(weaponKind, weapon).map((g) => ({
      ...g,
      profiles: g.profiles.map((p) => ({ ...p, skills: p.skills.filter((id) => skillIds.has(id)) })),
    })),
  );

  const addProfile = (p: Profile) => onadd(p.skills.filter((id) => !selected.has(id)));
</script>

<div class="picker">
  <div class="search-block" data-tour="skill-search">
    <div class="row-head">
      <span class="label">Filtrar Habilidades por Categoria</span>
      <button type="button" class="btn-text" onclick={toggleAll}>
        {categories.length === ALL.length ? 'Desmarcar todas' : 'Marcar todas'}
      </button>
    </div>
    <ToggleGroup.Root type="multiple" bind:value={categories} class="cat-grid" aria-label="Categorias de habilidade">
      {#each CATEGORIES as cat (cat.kind)}
        <ToggleGroup.Item value={cat.kind} class="cat-btn" aria-label={cat.label}>
          <img src={iconUrl(cat.kind)} alt="" />
          <span>{cat.label}</span>
        </ToggleGroup.Item>
      {/each}
    </ToggleGroup.Root>

    <SearchSelect
      items={visible}
      label={(s) => s.name}
      searchText={(s) => `${s.name} ${s.description}`}
      placeholder={visible.length ? 'Buscar habilidade por nome ou efeito…' : 'Nenhuma categoria marcada'}
      ariaLabel="Buscar e adicionar habilidade"
      picked={selected}
      onpick={(s) => onadd([s.id])}
    >
      {#snippet detail(s)}
        {@const b = base.get(s.id)}
        <SkillDetail
          skill={s}
          meta={[b && `arma e amuleto já dão +${b.weapon + b.charm}`, selected.has(s.id) && 'já está na lista']
            .filter(Boolean)
            .join(' · ')}
          warning={unreachable?.get(s.id)}
        />
      {/snippet}
      {#snippet option(s)}
        {@const out = unreachable?.has(s.id)}
        <img class="skill-icon" src={iconUrl(s.iconKind)} alt="" />
        <span class="opt-text">
          <span class={['opt-name', out && 'out']}>
            {#if out}<TriangleAlert size={13} aria-label="Inalcançável com a arma atual" />{/if}
            <span class="opt-label">{s.name}</span> <small>máx. {s.maxLevel}</small>
          </span>
          <span class="opt-desc">{s.description}</span>
        </span>
      {/snippet}
    </SearchSelect>
  </div>

  {#if granted.length > 0}
    <div class="granted" data-tour="skill-granted">
      <span class="label">Já garantidas pela arma e amuleto</span>
      <div class="granted-list">
        {#each granted as g (g.skill.id)}
          <Tip
            text={`${g.skill.name}: ${[g.weapon && `arma +${g.weapon}`, g.charm && `amuleto +${g.charm}`]
              .filter(Boolean)
              .join(', ')}. ${selected.has(g.skill.id) ? 'Já está na lista.' : 'Clique para adicionar à lista.'}`}
            onclick={() => onadd([g.skill.id])}
          >
            {#snippet trigger(props)}
              <button type="button" class={['grant', selected.has(g.skill.id) && 'in-list']} {...props}>
                <img src={iconUrl(g.skill.iconKind)} alt="" />
                <span class="grant-name">{g.skill.name}</span>
                <strong>{g.weapon + g.charm}<small>/{g.skill.maxLevel}</small></strong>
                {#if g.weapon && weaponKind}<img class="src" src={weaponIconUrl(weaponKind)} alt="Arma" />{/if}
                {#if g.charm}<img class="src" src={equipmentIconUrl('charm')} alt="Amuleto" />{/if}
              </button>
            {/snippet}
          </Tip>
        {/each}
      </div>
    </div>
  {/if}

  <div class="presets" data-tour="skill-presets">
    <span class="label">Perfis</span>
    {#each groups as g (g.title)}
      <div class="preset-group" role="group" aria-label="Perfis: {g.title}">
        <span class="group-title">{g.title}</span>
        {#each g.profiles as p (p.id)}
          <Tip onclick={() => addProfile(p)} side="bottom">
            {#snippet content()}
              <strong class="tip-title">{p.label}</strong>
              <span class="tip-desc">{p.hint}</span>
              <ol class="tip-list">
                {#each p.skills as id (id)}
                  <li class={[selected.has(id) && 'in-list']}>{skillsById.get(id)?.name ?? id}</li>
                {/each}
              </ol>
              <span class="tip-meta">Clique para adicionar à lista, nesta ordem.</span>
            {/snippet}
            {#snippet trigger(props)}
              <button
                type="button"
                class={['btn', 'preset', p.id === 'suggested' && 'suggested']}
                aria-label="Perfil {p.label}: adiciona {p.skills.length} habilidades"
                {...props}
              >
                <img src={p.icon === 'weapon' ? weaponIconUrl(weaponKind) : iconUrl(p.icon)} alt="" />{p.label}
              </button>
            {/snippet}
          </Tip>
        {/each}
      </div>
    {/each}
  </div>
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }

  .search-block {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }

  .row-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .label {
    color: var(--text-2);
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .picker :global(.cat-grid) {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 3px;
  }

  .picker :global(.cat-btn) {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 0.3rem 0.1rem;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    color: var(--text-3);
    font-size: 0.62rem;
    line-height: 1.1;
    opacity: 0.55;
    transition:
      opacity 0.15s,
      background 0.15s;
  }

  .picker :global(.cat-btn img) {
    width: 22px;
    height: 22px;
  }

  .picker :global(.cat-btn:hover) {
    opacity: 0.9;
  }

  .picker :global(.cat-btn[data-state='on']) {
    background: var(--gold-soft);
    border-color: var(--border);
    color: var(--text);
    opacity: 1;
  }

  .skill-icon {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
  }

  .opt-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .opt-name.out {
    color: var(--text-3);
  }

  .opt-name.out .opt-label {
    text-decoration: line-through;
    text-decoration-color: var(--danger);
  }

  .opt-name.out :global(svg) {
    color: var(--danger);
    vertical-align: -2px;
  }

  .opt-name small {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .opt-desc {
    overflow: hidden;
    color: var(--text-3);
    font-size: var(--fs-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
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

  .tip-desc {
    display: block;
    margin-top: var(--sp-1);
    color: var(--text-2);
  }

  .granted {
    display: flex;
    flex-direction: column;
    gap: var(--sp-1);
  }

  .granted-list {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1);
  }

  .grant {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    padding: 2px 6px 2px 3px;
    border: 1px solid rgba(138, 184, 154, 0.35);
    border-radius: var(--radius-sm);
    background: var(--ok-soft);
    font-size: var(--fs-xs);
  }

  .grant:hover {
    border-color: var(--ok);
  }

  .grant.in-list {
    opacity: 0.55;
  }

  .grant img {
    width: 18px;
    height: 18px;
  }

  .grant img.src {
    width: 15px;
    height: 15px;
  }

  .grant-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .grant strong {
    color: var(--ok);
  }

  .grant small {
    color: var(--text-3);
    font-weight: 400;
  }

  .presets {
    display: flex;
    flex-direction: column;
    gap: var(--sp-1);
  }

  .preset-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--sp-1);
  }

  .group-title {
    min-width: 6.5rem;
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .preset.suggested {
    border-color: var(--gold-dim);
    color: var(--gold-bright);
  }

  :global(.tip-list) {
    margin: var(--sp-1) 0;
    padding-left: 1.2rem;
    font-size: var(--fs-xs);
  }

  :global(.tip-list .in-list) {
    color: var(--text-3);
    text-decoration: line-through;
  }

  .preset {
    padding: 0.2rem var(--sp-2);
    font-size: var(--fs-xs);
    gap: var(--sp-1);
  }

  .preset img {
    width: 16px;
    height: 16px;
  }

  @media (max-width: 420px) {
    .picker :global(.cat-btn span) {
      display: none;
    }
  }
</style>
