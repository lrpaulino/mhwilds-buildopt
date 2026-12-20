<!--
  Resultado: resumo, equipamentos em tabela compacta (gemas como ícones, travar/excluir)
  e habilidades em linhas com barra de nível e origem dos pontos. Extras ficam recolhidas.
-->
<script lang="ts">
  import Ban from '@lucide/svelte/icons/ban';
  import Check from '@lucide/svelte/icons/check';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Copy from '@lucide/svelte/icons/copy';
  import Link from '@lucide/svelte/icons/link';
  import Lock from '@lucide/svelte/icons/lock';
  import LockOpen from '@lucide/svelte/icons/lock-open';
  import { Collapsible } from 'bits-ui';
  import { equipmentIconUrl, iconUrl, slotIconUrl, statIconUrl, weaponIconUrl } from '../lib/assets.ts';
  import { buildText } from '../lib/buildText.ts';
  import { ARMOR_KIND_LABEL, weaponKindLabel } from '../lib/labels.ts';
  import type {
    Decoration,
    EquipResult,
    NamedLevel,
    OptimizeResult,
    Skill,
    SkillSource,
    SkillSummary,
    SlotEntry,
  } from '../lib/types.ts';
  import SkillDetail from './SkillDetail.svelte';
  import Tip from './ui/Tip.svelte';

  interface Props {
    result: OptimizeResult;
    /** Ids das peças travadas. */
    lockedArmor: Set<number>;
    /** O amuleto foi fixado pelo usuário (e não escolhido pelo otimizador). */
    charmFixed: boolean;
    onlock: (armorId: number, kind: string) => void;
    onexclude: (armorId: number, kind: string) => void;
    onexcludecharm: (charmId: number) => void;
    ontogglecharm: (charmId: number) => void;
    skillsById: Map<number, Skill>;
    decoById: Map<number, Decoration>;
    /** Modo dano: skills que entram no cálculo (mostradas à parte); ausente no modo habilidades. */
    damageSkills?: ReadonlySet<number>;
  }

  let {
    result,
    lockedArmor,
    charmFixed,
    onlock,
    onexclude,
    onexcludecharm,
    ontogglecharm,
    skillsById,
    decoById,
    damageSkills,
  }: Props = $props();

  const decoSkills = (id: number) =>
    (decoById.get(id)?.skills ?? []).map(([sid, lv]) => `${skillsById.get(sid)?.name ?? sid} +${lv}`).join(', ');

  const targets = $derived(result.skills.filter((s) => s.isTarget));
  const extras = $derived(result.skills.filter((s) => !s.isTarget && !damageSkills?.has(s.id)));
  const damageList = $derived(result.skills.filter((s) => !s.isTarget && damageSkills?.has(s.id)));
  const showTargets = $derived(!damageSkills || targets.length > 0);
  const acquired = $derived(targets.filter((s) => s.level > 0).length);
  const maxed = $derived(targets.filter((s) => s.level >= s.maxLevel).length);
  const allSlots = $derived([
    ...result.weapon.slots,
    ...result.armor.flatMap((a) => a.slots),
    ...(result.charm?.slots ?? []),
  ]);
  const gemCount = $derived(allSlots.filter((s) => s.decoration).length);
  const freeSlots = $derived(allSlots.length - gemCount);

  let showExtras = $state(false);
  let copied = $state<'text' | 'link' | null>(null);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  async function copy(what: 'text' | 'link') {
    try {
      await navigator.clipboard.writeText(what === 'text' ? buildText(result) : location.href);
      copied = what;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copied = null), 2000);
    } catch {
      alert('Não foi possível copiar para a área de transferência.');
    }
  }

  function sourceIcon(src: SkillSource): string {
    if (src.type === 'weapon_native') return weaponIconUrl(src.kind);
    if (src.type === 'decoration') return slotIconUrl(src.kind === 'weapon' ? 'weapon' : 'armor', src.slot ?? 1);
    return equipmentIconUrl(src.kind);
  }

  const sourceLabel: Record<SkillSource['type'], string> = {
    weapon_native: 'Arma',
    armor_native: 'Armadura',
    charm_native: 'Amuleto',
    decoration: 'Gema',
  };
</script>

{#snippet gems(slots: SlotEntry[], owner: 'weapon' | 'armor')}
  <span class="gems">
    {#each slots as s, i (i)}
      <Tip>
        {#snippet content()}
          {#if s.decoration}
            <strong class="tip-title">{s.decoration.name}</strong>
            <span class="tip-meta">Gema nível {s.decoration.slot} · encaixe {s.slotSize}</span>
            <span class="tip-desc">{decoSkills(s.decoration.id)}</span>
          {:else}
            <span class="tip-meta">Encaixe nível {s.slotSize} vazio</span>
          {/if}
        {/snippet}
        {#snippet trigger(props)}
          <button type="button" class={['gem', !s.decoration && 'empty']} {...props}>
            <img
              src={slotIconUrl(s.kind ?? owner, s.slotSize)}
              alt={s.decoration?.name ?? `Encaixe ${s.slotSize} vazio`}
            />
          </button>
        {/snippet}
      </Tip>
    {/each}
  </span>
{/snippet}

{#snippet equipTip(
  kind: string,
  piece: { name: string; skills: NamedLevel[]; slots: SlotEntry[] },
  owner: 'weapon' | 'armor',
)}
  <strong class="tip-title">{piece.name}</strong>
  <span class="tip-meta">{kind}</span>
  {#if piece.skills.length > 0}
    <span class="tip-section">Habilidades</span>
    {#each piece.skills as sk (sk.name)}
      <span class="tip-line">{sk.name} <strong>+{sk.level}</strong></span>
    {/each}
  {/if}
  {#if piece.slots.length > 0}
    <span class="tip-section">Gemas sugeridas</span>
    {#each piece.slots as sl, i (i)}
      <span class={['tip-line', 'with-icon', !sl.decoration && 'muted']}>
        <img src={slotIconUrl(sl.kind ?? owner, sl.slotSize)} alt="" />
        {#if sl.decoration}
          {sl.decoration.name} <small>{decoSkills(sl.decoration.id)}</small>
        {:else}
          Encaixe {sl.slotSize} vazio
        {/if}
      </span>
    {/each}
  {/if}
{/snippet}

{#snippet pieceName(
  kind: string,
  piece: EquipResult | { name: string; skills: NamedLevel[]; slots: SlotEntry[] },
  owner: 'weapon' | 'armor',
)}
  <Tip side="left">
    {#snippet content()}{@render equipTip(kind, piece, owner)}{/snippet}
    <span class="name-inner">
      <span class="kind">{kind}</span>
      <strong>{piece.name}</strong>
      {@render skillsLine(piece.skills)}
    </span>
  </Tip>
{/snippet}

{#snippet skillsLine(skills: NamedLevel[])}
  {#if skills.length > 0}
    <span class="native">{skills.map((s) => `${s.name} ${s.level}`).join(' · ')}</span>
  {/if}
{/snippet}

{#snippet skillRow(info: SkillSummary)}
  <li class={['skill', info.status === 'target_unacquired' && 'missing', info.overflow > 0 && 'overflow']}>
    <span class="rank">{info.priority ?? ''}</span>
    <img class="skill-icon" src={iconUrl(info.iconKind)} alt="" />
    <Tip>
      {#snippet content()}
        {@const skill = skillsById.get(info.id)}
        {#snippet details()}
          {#if info.sources.length > 0}
            <span class="tip-section">Origem dos pontos</span>
            {#each info.sources as src, i (i)}
              <span class="tip-line with-icon">
                <img src={sourceIcon(src)} alt="" />{sourceLabel[src.type]}: {src.source} <strong>+{src.level}</strong>
              </span>
            {/each}
          {/if}
          {#if info.overflow > 0}
            <span class="tip-meta warn">{info.overflow} ponto(s) além do máximo.</span>
          {/if}
        {/snippet}
        {#if skill}
          <SkillDetail
            {skill}
            level={info.level}
            required={info.minRequired}
            meta={[
              info.priority && `prioridade #${info.priority}`,
              info.minRequired && `mínimo exigido ${info.minRequired}`,
            ]
              .filter(Boolean)
              .join(' · ')}
            children={details}
          />
        {:else}
          <strong class="tip-title">{info.name}</strong>
          <span class="tip-meta">Nível {info.level} de {info.maxLevel}</span>
          {@render details()}
        {/if}
      {/snippet}
      <span class="skill-name">
        {info.name}
        {#if info.minRequired}<small class="req">mín. {info.minRequired}</small>{/if}
      </span>
    </Tip>
    <span class="bar" role="img" aria-label="Nível {info.level} de {info.maxLevel}">
      {#each { length: info.maxLevel }, i (i)}
        <span class={['pip', i < info.level && 'on', info.minRequired === i + 1 && 'req-mark']}></span>
      {/each}
    </span>
    <span class="lv">{info.level}/{info.maxLevel}</span>
    <span class="sources">
      {#each info.sources as src, i (i)}
        <Tip text={`${sourceLabel[src.type]}: ${src.source} +${src.level}`}>
          {#snippet trigger(props)}
            <button type="button" class="src" {...props}>
              <img src={sourceIcon(src)} alt={src.source} /><small>{src.level}</small>
            </button>
          {/snippet}
        </Tip>
      {/each}
      {#if info.overflow > 0}
        <Tip text={`${info.overflow} ponto(s) além do máximo (${info.maxLevel}) desperdiçado(s)`}>
          <span class="waste">+{info.overflow}</span>
        </Tip>
      {/if}
    </span>
  </li>
{/snippet}

<div class="results">
  <header class="head" data-tour="result-head">
    <div class="summary">
      {#if showTargets}
        <span class="stat" title="Habilidades desejadas ativadas">
          <strong>{acquired}/{targets.length}</strong> ativadas
        </span>
        <span class="stat" title="Habilidades desejadas no nível máximo">
          <strong>{maxed}/{targets.length}</strong> no máx.
        </span>
      {/if}
      <span class="stat" title="Gemas usadas">
        <img src={statIconUrl('decoration')} alt="" /><strong>{gemCount}</strong> gemas
      </span>
      <span class="stat" title="Encaixes livres">
        <img src={slotIconUrl('armor', 1)} alt="" /><strong>{freeSlots}</strong> livres
      </span>
    </div>
    <div class="copy">
      <button type="button" class="btn" onclick={() => copy('text')}>
        {#if copied === 'text'}<Check size={14} /> Copiado{:else}<Copy size={14} /> Texto{/if}
      </button>
      <button type="button" class="btn" onclick={() => copy('link')}>
        {#if copied === 'link'}<Check size={14} /> Copiado{:else}<Link size={14} /> Link{/if}
      </button>
    </div>
  </header>

  <section data-tour="result-equip">
    <h3><img src={statIconUrl('defense')} alt="" /> Equipamentos</h3>
    <ul class="equip">
      <li class="piece">
        <span class="ico"><img src={weaponIconUrl(result.weapon.kind)} alt="" /></span>
        <span class="name">{@render pieceName(weaponKindLabel(result.weapon.kind), result.weapon, 'weapon')}</span>
        <span class="gems-cell">{@render gems(result.weapon.slots, 'weapon')}</span>
        <span class="acts"></span>
      </li>
      {#each result.armor as a (a.id)}
        {@const locked = lockedArmor.has(a.id)}
        <li class={['piece', locked && 'locked']}>
          <span class="ico"><img src={equipmentIconUrl(a.kind)} alt="" /></span>
          <span class="name">{@render pieceName(ARMOR_KIND_LABEL[a.kind] ?? a.kind, a, 'armor')}</span>
          <span class="gems-cell">{@render gems(a.slots, 'armor')}</span>
          <span class="acts">
            <Tip
              text={locked ? 'Destravar' : 'Travar esta peça e otimizar o resto'}
              onclick={() => onlock(a.id, a.kind)}
            >
              {#snippet trigger(props)}
                <button type="button" class="icon-btn" aria-label="Travar {a.name}" aria-pressed={locked} {...props}>
                  {#if locked}<Lock size={15} />{:else}<LockOpen size={15} />{/if}
                </button>
              {/snippet}
            </Tip>
            <Tip text="Não tenho esta peça: excluir" onclick={() => onexclude(a.id, a.kind)}>
              {#snippet trigger(props)}
                <button type="button" class="icon-btn danger" aria-label="Excluir {a.name}" {...props}>
                  <Ban size={15} />
                </button>
              {/snippet}
            </Tip>
          </span>
        </li>
      {/each}
      {#if result.charm}
        {@const charm = result.charm}
        <li class={['piece', charmFixed && 'locked']}>
          <span class="ico"><img src={equipmentIconUrl('charm')} alt="" /></span>
          <span class="name">{@render pieceName('Amuleto', charm, 'armor')}</span>
          <span class="gems-cell">{@render gems(charm.slots, 'armor')}</span>
          <span class="acts">
            <Tip text={charmFixed ? 'Liberar o amuleto' : 'Fixar este amuleto'} onclick={() => ontogglecharm(charm.id)}>
              {#snippet trigger(props)}
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="Fixar {charm.name}"
                  aria-pressed={charmFixed}
                  {...props}
                >
                  {#if charmFixed}<Lock size={15} />{:else}<LockOpen size={15} />{/if}
                </button>
              {/snippet}
            </Tip>
            <Tip text="Não tenho este amuleto: excluir" onclick={() => onexcludecharm(charm.id)}>
              {#snippet trigger(props)}
                <button type="button" class="icon-btn danger" aria-label="Excluir {charm.name}" {...props}>
                  <Ban size={15} />
                </button>
              {/snippet}
            </Tip>
          </span>
        </li>
      {:else}
        <li class="piece no-charm">
          <span class="ico"><img src={equipmentIconUrl('charm')} alt="" /></span>
          <span class="name"><span class="kind">Amuleto</span> nenhum amuleto ajuda nesta build</span>
        </li>
      {/if}
    </ul>
  </section>

  {#if damageSkills}
    <section>
      <h3><img src={statIconUrl('attack')} alt="" /> Skills de dano</h3>
      <ol class="skills">
        {#each damageList as info (info.id)}
          {@render skillRow(info)}
        {/each}
      </ol>
    </section>
  {/if}

  {#if showTargets}
    <section data-tour="result-skills">
      <h3>
        <img src={statIconUrl('skills')} alt="" />
        {damageSkills ? 'Skills obrigatórias' : 'Habilidades desejadas'}
      </h3>
      <ol class="skills">
        {#each targets as info (info.id)}
          {@render skillRow(info)}
        {/each}
      </ol>
    </section>
  {/if}

  {#if extras.length > 0}
    <Collapsible.Root bind:open={showExtras}>
      <Collapsible.Trigger class="extras-trigger">
        <ChevronRight size={15} class={showExtras ? 'chev open' : 'chev'} />
        {damageSkills ? 'Outras habilidades' : 'Habilidades extras'} ({extras.length})
      </Collapsible.Trigger>
      <Collapsible.Content>
        <ol class="skills extras">
          {#each extras as info (info.id)}
            {@render skillRow(info)}
          {/each}
        </ol>
      </Collapsible.Content>
    </Collapsible.Root>
  {/if}

  {#if !damageSkills}
    <p class="meta">Resolvido em {Math.round(result.solveMs)} ms.</p>
  {/if}
</div>

<style>
  .tip-title {
    display: block;
    color: var(--gold);
  }

  .tip-meta {
    display: block;
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .tip-meta.warn {
    color: var(--warn);
  }

  .tip-desc {
    display: block;
    margin-top: 3px;
    color: var(--text-2);
  }

  .tip-section {
    display: block;
    margin-top: var(--sp-2);
    color: var(--text-3);
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .tip-line {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--text);
  }

  .tip-line strong {
    color: var(--gold);
  }

  .tip-line small {
    color: var(--text-3);
  }

  .tip-line.muted {
    color: var(--text-3);
  }

  .tip-line img {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }

  .results {
    display: flex;
    flex-direction: column;
    gap: var(--sp-4);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--sp-2);
  }

  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1) var(--sp-3);
    color: var(--text-2);
    font-size: var(--fs-sm);
  }

  .stat {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .stat strong {
    color: var(--gold);
    font-size: var(--fs-md);
  }

  .stat img {
    width: 16px;
    height: 16px;
  }

  .copy {
    display: flex;
    gap: var(--sp-2);
  }

  h3 {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    margin-bottom: var(--sp-2);
    color: var(--gold);
    font-family: var(--font-title);
    font-size: var(--fs-md);
  }

  h3 img {
    width: 18px;
    height: 18px;
  }

  /* Equipamentos */
  .equip {
    display: flex;
    flex-direction: column;
    list-style: none;
    container: equip / inline-size;
  }

  .piece {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) auto auto;
    grid-template-areas: 'ico name gems acts';
    align-items: center;
    column-gap: var(--sp-2);
    padding: 0.35rem var(--sp-1);
    border-top: 1px solid var(--border);
  }

  .piece:first-child {
    border-top: none;
  }

  .piece.locked {
    background: var(--gold-soft);
    border-radius: var(--radius-sm);
  }

  .ico {
    grid-area: ico;
  }

  .name {
    grid-area: name;
  }

  .gems-cell {
    grid-area: gems;
  }

  .acts {
    grid-area: acts;
    display: flex;
  }

  @container equip (max-width: 440px) {
    .piece {
      grid-template-columns: 34px minmax(0, 1fr) auto;
      grid-template-areas:
        'ico name acts'
        'ico gems acts';
    }

    .gems-cell .gems {
      justify-content: flex-start;
      margin-top: 2px;
    }
  }

  .ico img {
    width: 28px;
    height: 28px;
    object-fit: contain;
  }

  .name {
    min-width: 0;
  }

  .name :global(.tip-anchor),
  .name-inner {
    display: block;
    min-width: 0;
    cursor: var(--cursor-help);
  }

  .skill :global(.tip-anchor) {
    min-width: 0;
    overflow: hidden;
    cursor: var(--cursor-help);
  }

  .name strong {
    display: block;
    font-size: var(--fs-md);
    font-weight: 600;
    line-height: 1.25;
  }

  .kind {
    color: var(--text-3);
    font-size: var(--fs-xs);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .native {
    display: block;
    color: var(--text-2);
    font-size: var(--fs-xs);
  }

  .no-charm .name {
    color: var(--text-3);
    font-size: var(--fs-sm);
  }

  .gems {
    display: flex;
    gap: 2px;
    justify-content: flex-end;
  }

  .gem {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: var(--radius-sm);
  }

  .gem:hover {
    background: var(--surface-hover);
  }

  .gem img {
    width: 20px;
    height: 20px;
  }

  .gem.empty img {
    opacity: 0.3;
    filter: grayscale(1);
  }

  /* Habilidades */
  .skills {
    display: flex;
    flex-direction: column;
    gap: 2px;
    list-style: none;
    container: skills / inline-size;
  }

  .skill {
    display: grid;
    grid-template-columns: 1.1rem 22px minmax(7rem, 1fr) auto 2.2rem minmax(0, auto);
    align-items: center;
    gap: var(--sp-2);
    min-height: 2rem;
    padding: 0.15rem var(--sp-2);
    border-radius: var(--radius-sm);
  }

  .skill:nth-child(odd) {
    background: var(--surface-sunken);
  }

  .rank {
    color: var(--gold-dim);
    font-family: var(--font-title);
    font-size: var(--fs-xs);
    font-weight: 700;
    text-align: right;
  }

  .skill-icon {
    width: 22px;
    height: 22px;
  }

  .skill-name {
    overflow: hidden;
    font-size: var(--fs-md);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .req {
    margin-left: 4px;
    padding: 0 4px;
    border: 1px solid var(--gold-dim);
    border-radius: var(--radius-sm);
    color: var(--gold);
    font-size: 0.65rem;
  }

  .bar {
    display: flex;
    gap: 2px;
  }

  .pip {
    width: 9px;
    height: 9px;
    background: rgba(255, 255, 255, 0.08);
    border-radius: 2px;
    transform: skewX(-12deg);
  }

  .pip.on {
    background: var(--gold);
  }

  .pip.req-mark {
    outline: 1px solid var(--gold-bright);
  }

  .lv {
    color: var(--text-2);
    font-size: var(--fs-sm);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .missing .skill-name,
  .missing .lv {
    color: var(--danger);
  }

  .sources {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
  }

  .src {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    padding: 1px 3px 1px 1px;
    border-radius: var(--radius-sm);
    background: rgba(255, 255, 255, 0.04);
  }

  .src:hover {
    background: var(--surface-hover);
  }

  .src img {
    width: 18px;
    height: 18px;
    object-fit: contain;
  }

  .src small {
    color: var(--text-2);
    font-size: 0.65rem;
    font-weight: 700;
  }

  .waste {
    padding: 0 4px;
    border-radius: var(--radius-sm);
    background: rgba(224, 178, 90, 0.15);
    color: var(--warn);
    font-size: 0.65rem;
    font-weight: 700;
    cursor: var(--cursor-help);
  }

  .results :global(.extras-trigger) {
    display: flex;
    align-items: center;
    gap: var(--sp-1);
    color: var(--text-2);
    font-size: var(--fs-sm);
    font-weight: 600;
  }

  .results :global(.extras-trigger:hover) {
    color: var(--gold);
  }

  .results :global(.chev) {
    transition: transform 0.15s;
  }

  .results :global(.chev.open) {
    transform: rotate(90deg);
  }

  .extras {
    margin-top: var(--sp-2);
  }

  .extras .skill-name {
    color: var(--text-2);
  }

  .meta {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  @container skills (max-width: 620px) {
    .skill {
      grid-template-columns: 1.1rem 22px 1fr auto 2.2rem;
    }

    .sources {
      grid-column: 3 / -1;
      padding-bottom: 2px;
    }
  }
</style>
