<script lang="ts">
  import CircleHelp from '@lucide/svelte/icons/circle-help';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import X from '@lucide/svelte/icons/x';
  import { Tabs, Tooltip } from 'bits-ui';
  import { onMount } from 'svelte';
  import PriorityList from './components/PriorityList.svelte';
  import Results from './components/Results.svelte';
  import SkillPicker from './components/SkillPicker.svelte';
  import WeaponPicker from './components/WeaponPicker.svelte';
  import Panel from './components/ui/Panel.svelte';
  import SearchSelect from './components/ui/SearchSelect.svelte';
  import { equipmentIconUrl, statIconUrl, weaponIconUrl } from './lib/assets.ts';
  import { baseLevels } from './lib/baseLevels.ts';
  import { BuildConfig, parseBuild } from './lib/build.svelte.ts';
  import { ARMOR_KIND_LABEL } from './lib/labels.ts';
  import { SkillReach, type ReachRules } from './lib/reach.ts';
  import { loadGameData, updateGameData } from './lib/dataStore.ts';
  import { createSolver, type Solver } from './lib/solver.ts';
  import type { TourView } from './lib/tour.ts';
  import type { Charm, GameData, OptimizeResult } from './lib/types.ts';

  const DATA_STATUS = {
    checking: ' (verificando atualizações…)',
    current: ' (atualizada)',
    updated: ' (baixada agora do mhdb.io)',
    offline: ' (não foi possível verificar atualizações)',
  };

  /** Marca no localStorage de que o tutorial já abriu uma vez. */
  const TOUR_SEEN_KEY = 'mhw-tour-seen';

  /** Espera depois da última mudança antes de otimizar. */
  const DEBOUNCE_MS = 250;

  const build = new BuildConfig();

  let data = $state.raw<GameData | null>(null);
  let solver = $state.raw<Solver | null>(null);
  let loadError = $state<string | null>(null);
  /** Conferência da versão dos dados no mhdb.io. */
  let dataStatus = $state<'checking' | 'current' | 'updated' | 'offline'>('checking');

  let result = $state.raw<OptimizeResult | null>(null);
  let error = $state<string | null>(null);
  /** Motivo de ainda não otimizar (falta arma ou habilidade). */
  let hint = $state<string | null>(null);
  let pending = $state(false);
  let tab = $state<'config' | 'build'>('config');

  const skillsById = $derived(new Map((data?.skills ?? []).map((s) => [s.id, s])));
  const armorById = $derived(new Map((data?.armor ?? []).map((a) => [a.id, a])));
  const charmById = $derived(new Map((data?.charms ?? []).map((c) => [c.id, c])));
  const lockedIds = $derived(new Set(build.lockedArmor.values()));
  const targetIds = $derived(new Set(build.targets.map((t) => t.id)));
  const decoById = $derived(new Map((data?.decorations ?? []).map((d) => [d.id, d])));
  const weapon = $derived(build.weaponId != null ? (data?.weapons.find((w) => w.id === build.weaponId) ?? null) : null);
  const charm = $derived(build.charmId != null ? (charmById.get(build.charmId) ?? null) : null);

  /** Pontos que a arma e o amuleto fixo já garantem, por habilidade. */
  const base = $derived(baseLevels(weapon?.skills ?? [], charm?.skills ?? []));

  // Alcance das habilidades com a arma, o amuleto fixo e as peças travadas/excluídas, antes de otimizar
  const reach = $derived(data ? new SkillReach(data) : null);
  const reachRules: ReachRules = $derived({
    weapon,
    charm,
    lockedArmor: lockedIds,
    excludedArmor: build.excludedArmor,
    excludedCharms: build.excludedCharms,
  });
  const reachLimits = $derived(reach?.limits(reachRules));
  const unreachable = $derived(reach ? reach.unreachable(reachRules, reachLimits) : undefined);
  const targetWarnings = $derived(reach ? reach.check(reachRules, build.targets, reachLimits) : undefined);
  // Passos da configuração em accordion: arma e habilidades abertas, amuleto recolhido
  let weaponOpen = $state(true);
  let charmOpen = $state(false);
  let skillsOpen = $state(true);
  /** Tipo de arma marcado no passo 1 (o WeaponPicker começa no da arma escolhida). */
  let weaponKind = $state('great-sword');

  const targetsInResult = $derived(result?.skills.filter((s) => s.isTarget) ?? []);
  const acquired = $derived(targetsInResult.filter((s) => s.level > 0).length);

  onMount(async () => {
    let s: Solver;
    let d: GameData;
    try {
      d = await loadGameData();
      build.load(parseBuild(location.hash), d);
      data = d;
      s = await createSolver(d);
      solver = s;
      // Primeira visita, sem build vinda de link: abre o tutorial
      if (!location.hash && !tourSeen()) void startTour();
    } catch (err) {
      console.error(err);
      loadError = 'Erro ao carregar os dados do jogo.';
      return;
    }
    // Com a página já funcionando, confere se o mhdb.io tem dados mais novos
    try {
      const fresh = await updateGameData(d);
      if (!fresh) {
        dataStatus = 'current';
        return;
      }
      await s.init(fresh);
      build.load(build.snapshot(), fresh);
      data = fresh; // a otimização automática roda de novo com os dados novos
      dataStatus = 'updated';
    } catch (err) {
      console.warn('Não foi possível conferir a versão dos dados:', err);
      dataStatus = 'offline';
    }
  });

  // Mantém a URL igual à configuração, para compartilhar o link
  $effect(() => {
    if (!data) return;
    const hash = build.toHash();
    history.replaceState(history.state, '', hash ? `#${hash}` : location.pathname + location.search);
  });

  // Otimiza sozinho a cada mudança. O resultado anterior fica na tela até o novo chegar;
  // respostas de pedidos antigos são descartadas.
  let seq = 0;
  $effect(() => {
    const req = build.toRequest();
    const s = solver;
    if (!s || !data) return;
    const id = ++seq;
    if (typeof req === 'string') {
      hint = req;
      result = null;
      error = null;
      pending = false;
      return;
    }
    hint = null;
    const timer = setTimeout(async () => {
      pending = true;
      try {
        const r = await s.optimize(req);
        if (id === seq) {
          result = r;
          error = null;
        }
      } catch (err) {
        if (id === seq) error = err instanceof Error ? err.message : String(err);
      } finally {
        if (id === seq) pending = false;
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  function tourSeen() {
    try {
      return localStorage.getItem(TOUR_SEEN_KEY) != null;
    } catch {
      return true; // sem armazenamento, não insiste a cada visita
    }
  }

  let touring = false;

  /** Tutorial com build de exemplo; a build que estava na tela volta no fim. */
  async function startTour() {
    const d = data;
    if (!d || touring) return;
    touring = true;
    try {
      localStorage.setItem(TOUR_SEEN_KEY, '1');
    } catch {
      // sem armazenamento: o tutorial só não fica marcado como visto
    }
    const before = build.snapshot();
    const hadBuild = before.weaponId != null || before.targets.length > 0 || build.hasPieceRules;
    let runTour: typeof import('./lib/tour.ts').runTour;
    try {
      ({ runTour } = await import('./lib/tour.ts'));
    } catch (err) {
      console.error(err);
      touring = false;
      return;
    }
    build.load(
      { weaponId: null, charmId: null, targets: [], lockedArmor: [], excludedArmor: [], excludedCharms: [] },
      d,
    );
    runTour({
      hadBuild,
      show(view: TourView) {
        tab = view === 'build' ? 'build' : 'config';
        if (view === 'build') return;
        weaponOpen = view === 'weapon';
        charmOpen = view === 'charm';
        skillsOpen = view === 'skills';
      },
      setWeaponKind: (kind) => (weaponKind = kind),
      setWeapon: (id) => (build.weaponId = id),
      setSkills: (ids) => (build.targets = ids.map((id) => ({ id, minLevel: null }))),
      onEnd() {
        touring = false;
        tab = 'config';
        if (hadBuild && data) build.load(before, data);
        weaponOpen = true;
        skillsOpen = true;
        charmOpen = false;
      },
    });
  }

  function toggleCharm(id: number) {
    if (build.charmId === id) build.charmId = null;
    else build.fixCharm(id);
  }

  const charmSkillsText = (c: Charm) =>
    c.skills.map(([id, lv]) => `${skillsById.get(id)?.name ?? id} ${lv}`).join(', ');
</script>

{#snippet pieceChip(label: string, name: string, onremove: () => void, kind: 'lock' | 'exclude')}
  <span class={['chip', kind]}>
    <span>{kind === 'lock' ? 'Travada' : 'Excluída'} · {label}: <strong>{name}</strong></span>
    <button type="button" class="icon-btn" aria-label="Remover regra" onclick={onremove}><X size={13} /></button>
  </span>
{/snippet}

<Tooltip.Provider delayDuration={250}>
  <div class="app">
    <header class="topbar">
      <span class="badge">MH WILDS</span>
      <h1>Otimizador de Builds</h1>
      {#if pending}
        <span class="busy" role="status"><LoaderCircle size={15} class="spin" /> Recalculando…</span>
      {/if}
      <button
        type="button"
        class="btn help"
        data-tour="help"
        aria-label="Abrir tutorial"
        disabled={!data}
        onclick={startTour}
      >
        <CircleHelp size={15} /><span class="help-label">Tutorial</span>
      </button>
    </header>

    <Tabs.Root bind:value={tab} class="tabs-root">
      <Tabs.List class="tabs" aria-label="Seções">
        <Tabs.Trigger value="config" class="tab">Configurar</Tabs.Trigger>
        <Tabs.Trigger value="build" class="tab">
          Build
          {#if result}<span class="tab-count">{acquired}/{targetsInResult.length}</span>{/if}
        </Tabs.Trigger>
      </Tabs.List>
    </Tabs.Root>

    <main class="layout">
      <div class={['pane', 'config', tab === 'config' && 'active']}>
        {#if loadError}
          <p class="error">{loadError}</p>
        {:else if !data}
          <p class="loading"><LoaderCircle size={18} class="spin" /> Carregando dados do jogo…</p>
        {:else}
          <Panel step={1} title="Arma" tour="weapon" collapsible bind:open={weaponOpen}>
            {#snippet summary()}
              {weapon ? `${weapon.name} · R${weapon.rarity}` : 'Nenhuma arma escolhida'}
            {/snippet}
            <WeaponPicker weapons={data.weapons} {skillsById} bind:value={build.weaponId} bind:kind={weaponKind} />
          </Panel>

          <Panel
            step={2}
            title="Amuleto"
            tour="charm"
            tag="opcional"
            hint="Fixe um amuleto ou deixe o otimizador escolher."
            collapsible
            bind:open={charmOpen}
          >
            {#snippet summary()}
              {charm ? charm.name : 'Otimizador escolhe'}
            {/snippet}
            <SearchSelect
              items={data.charms}
              bind:value={build.charmId}
              label={(c) => c.name}
              searchText={(c) => `${c.name} ${charmSkillsText(c)}`}
              placeholder="Otimizador escolhe — buscar por nome ou habilidade…"
              ariaLabel="Amuleto"
              clearable
            >
              {#snippet option(c)}
                <span class="charm-opt">
                  <span>{c.name}</span>
                  <small>{charmSkillsText(c)}</small>
                </span>
              {/snippet}
              {#snippet detail(c)}
                <strong class="tip-title">{c.name}</strong>
                <span class="tip-desc">{charmSkillsText(c)}</span>
              {/snippet}
            </SearchSelect>
            {#if charm}
              <div class="charm-row">
                <p class="charm-skills">{charmSkillsText(charm)}</p>
                <button type="button" class="btn remove-charm" onclick={() => (build.charmId = null)}>
                  <X size={14} /> Remover amuleto
                </button>
              </div>
            {/if}
          </Panel>

          <Panel
            step={3}
            title="Habilidades desejadas"
            hint="A primeira da lista tem a maior prioridade."
            collapsible
            bind:open={skillsOpen}
          >
            {#snippet summary()}
              {build.targets.length === 0
                ? 'Nenhuma habilidade'
                : build.targets.map((t) => skillsById.get(t.id)?.name ?? t.id).join(', ')}
            {/snippet}
            <SkillPicker
              skills={data.skills}
              selected={targetIds}
              onadd={(ids) => build.addSkills(ids)}
              {base}
              {weaponKind}
              {weapon}
              {unreachable}
            />
            <PriorityList
              bind:items={build.targets}
              {skillsById}
              {base}
              weaponKind={weapon?.kind ?? null}
              warnings={targetWarnings}
            />
          </Panel>

          {#if build.hasPieceRules}
            <Panel title="Peças travadas e excluídas">
              {#snippet actions()}
                <button type="button" class="btn-text" onclick={() => build.clearPieceRules()}>Limpar todas</button>
              {/snippet}
              <div class="chips">
                {#each build.lockedArmor as [kind, id] (id)}
                  {@render pieceChip(
                    ARMOR_KIND_LABEL[kind] ?? kind,
                    armorById.get(id)?.name ?? String(id),
                    () => build.lockedArmor.delete(kind),
                    'lock',
                  )}
                {/each}
                {#each build.excludedArmor as id (id)}
                  {@const a = armorById.get(id)}
                  {@render pieceChip(
                    a ? (ARMOR_KIND_LABEL[a.kind] ?? a.kind) : 'Peça',
                    a?.name ?? String(id),
                    () => build.excludedArmor.delete(id),
                    'exclude',
                  )}
                {/each}
                {#each build.excludedCharms as id (id)}
                  {@render pieceChip(
                    'Amuleto',
                    charmById.get(id)?.name ?? String(id),
                    () => build.excludedCharms.delete(id),
                    'exclude',
                  )}
                {/each}
              </div>
            </Panel>
          {/if}

          <footer class="footer">
            Dados de <a href="https://wilds.mhdb.io" target="_blank" rel="noreferrer">mhdb.io</a>, versão de
            {new Date(data.version).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}<span role="status">
              {DATA_STATUS[dataStatus]}
            </span>. A otimização roda inteiramente no seu navegador.
          </footer>
        {/if}
      </div>

      <div class={['pane', 'result', tab === 'build' && 'active']} aria-busy={pending}>
        <Panel icon={statIconUrl('skills')} title="Sua build">
          {#if error}
            <div class="error">
              <strong>Não foi possível montar a build.</strong>
              <p>{error}</p>
            </div>
          {/if}
          {#if result}
            <div class={['result-body', pending && 'stale']}>
              <Results
                {result}
                lockedArmor={lockedIds}
                charmFixed={build.charmId != null}
                onlock={(id, kind) => build.toggleLock(id, kind)}
                onexclude={(id, kind) => build.excludeArmor(id, kind)}
                onexcludecharm={(id) => build.excludeCharm(id)}
                ontogglecharm={toggleCharm}
                {skillsById}
                {decoById}
              />
            </div>
          {:else if !error}
            <div class="empty">
              <img src={weaponIconUrl('great-sword')} alt="" />
              {#if pending || (!hint && data)}
                <p><LoaderCircle size={16} class="spin" /> Calculando a melhor combinação…</p>
              {:else}
                <p>{hint ?? 'Escolha a arma e as habilidades: a build aparece aqui na hora.'}</p>
              {/if}
            </div>
          {/if}
        </Panel>
      </div>
    </main>

    <nav class="bottom-bar" aria-label="Resumo da build">
      <span class="bb-summary">
        {#if pending}
          <LoaderCircle size={14} class="spin" /> Recalculando…
        {:else if result}
          <img src={equipmentIconUrl('head')} alt="" />
          <strong>{acquired}/{targetsInResult.length}</strong> habilidades ativadas
        {:else}
          {error ? 'Sem build possível' : (hint ?? 'Calculando…')}
        {/if}
      </span>
      {#if tab === 'config'}
        <button type="button" class="btn" onclick={() => (tab = 'build')}>Ver build →</button>
      {:else}
        <button type="button" class="btn" onclick={() => (tab = 'config')}>← Configurar</button>
      {/if}
    </nav>
  </div>
</Tooltip.Provider>

<style>
  .app {
    display: grid;
    grid-template-rows: var(--header-h) auto 1fr auto;
    height: 100dvh;
    max-width: 1400px;
    margin: 0 auto;
  }

  .topbar {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    padding: 0 var(--sp-4);
    border-bottom: 1px solid var(--border);
  }

  .badge {
    padding: 2px 10px;
    border-radius: 20px;
    background: linear-gradient(135deg, var(--gold), var(--gold-dim));
    color: var(--on-gold);
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 2px;
  }

  h1 {
    color: var(--gold);
    font-family: var(--font-title);
    font-size: 1.3rem;
    white-space: nowrap;
  }

  .busy {
    display: inline-flex;
    align-items: center;
    gap: var(--sp-1);
    margin-left: auto;
    color: var(--text-2);
    font-size: var(--fs-sm);
  }

  .help {
    display: inline-flex;
    align-items: center;
    gap: var(--sp-1);
    margin-left: auto;
    padding: 0.25rem var(--sp-2);
    font-size: var(--fs-sm);
  }

  .busy + .help {
    margin-left: 0;
  }

  .app :global(.spin) {
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* Abas: só em telas estreitas */
  .app :global(.tabs-root) {
    display: none;
  }

  .app :global(.tabs) {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border-bottom: 1px solid var(--border);
  }

  .app :global(.tab) {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--sp-2);
    padding: var(--sp-2);
    border-bottom: 2px solid transparent;
    color: var(--text-2);
    font-family: var(--font-title);
    font-weight: 700;
  }

  .app :global(.tab[data-state='active']) {
    border-bottom-color: var(--gold);
    color: var(--gold);
  }

  .tab-count {
    padding: 0 6px;
    border-radius: 10px;
    background: var(--gold-soft);
    font-family: var(--font-body);
    font-size: var(--fs-xs);
  }

  .layout {
    display: grid;
    grid-template-columns: minmax(380px, 460px) 1fr;
    gap: var(--sp-4);
    min-height: 0;
    padding: var(--sp-4);
  }

  .pane {
    display: flex;
    flex-direction: column;
    gap: var(--sp-4);
    min-height: 0;
    overflow-y: auto;
    padding-right: var(--sp-1);
    scrollbar-gutter: stable;
  }

  .result-body {
    transition: opacity 0.2s;
  }

  .result-body.stale {
    opacity: 0.6;
  }

  .charm-opt {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .charm-opt small {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .tip-title {
    display: block;
    color: var(--gold);
  }

  .tip-desc {
    display: block;
    color: var(--text-2);
  }

  .charm-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--sp-2);
  }

  .remove-charm {
    padding: 0.25rem var(--sp-2);
    font-size: var(--fs-xs);
  }
  .remove-charm:hover {
    border-color: var(--danger);
    color: var(--danger);
  }

  .charm-skills {
    color: var(--ok);
    font-size: var(--fs-sm);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--sp-1);
    padding: 1px 2px 1px var(--sp-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    font-size: var(--fs-xs);
  }

  .chip.lock {
    border-color: var(--gold-dim);
    background: var(--gold-soft);
  }

  .chip.exclude {
    border-color: rgba(212, 106, 92, 0.5);
    background: var(--danger-soft);
  }

  .chip .icon-btn {
    width: 1.3rem;
    height: 1.3rem;
  }

  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--sp-3);
    padding: var(--sp-5) var(--sp-4);
    color: var(--text-2);
    text-align: center;
  }

  .empty img {
    width: 64px;
    opacity: 0.35;
  }

  .empty p,
  .loading {
    display: inline-flex;
    align-items: center;
    gap: var(--sp-2);
  }

  .loading {
    padding: var(--sp-4);
    color: var(--text-2);
  }

  .error {
    padding: var(--sp-3);
    border: 1px solid rgba(212, 106, 92, 0.5);
    border-radius: var(--radius-md);
    background: var(--danger-soft);
    color: var(--text);
    font-size: var(--fs-sm);
  }

  .error strong {
    color: var(--danger);
  }

  .footer {
    padding: 0 var(--sp-2) var(--sp-4);
    color: var(--text-3);
    font-size: var(--fs-xs);
    text-align: center;
  }

  .footer a {
    color: var(--gold-dim);
  }

  .bottom-bar {
    display: none;
  }

  @media (max-width: 1023px) {
    .app :global(.tabs-root) {
      display: block;
    }

    .layout {
      grid-template-columns: 1fr;
      padding: var(--sp-3);
    }

    .pane:not(.active) {
      display: none;
    }

    .bottom-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
      min-height: var(--bottom-bar-h);
      padding: var(--sp-2) var(--sp-3);
      padding-bottom: max(var(--sp-2), env(safe-area-inset-bottom));
      border-top: 1px solid var(--border-strong);
      background: var(--overlay);
    }

    .bb-summary {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-1);
      min-width: 0;
      color: var(--text-2);
      font-size: var(--fs-sm);
    }

    .bb-summary img {
      width: 18px;
      height: 18px;
    }

    .bb-summary strong {
      color: var(--gold);
    }
  }

  @media (max-width: 480px) {
    .badge {
      display: none;
    }

    h1 {
      font-size: 1.1rem;
    }

    .help-label {
      display: none;
    }
  }
</style>
