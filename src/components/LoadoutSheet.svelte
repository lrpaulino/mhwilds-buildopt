<!--
  Ficha de loadout de uma build do modo dano, num modal. Dados estruturados primeiro (resumo,
  arma com aura, stats efetivos, armadura, matriz de skills, gemas, bônus de conjunto,
  trade-offs) e o texto depois (descrição automática e notas do usuário, salvas no navegador).
-->
<script lang="ts">
  import Maximize from '@lucide/svelte/icons/maximize-2';
  import Minimize from '@lucide/svelte/icons/minimize-2';
  import X from '@lucide/svelte/icons/x';
  import { Dialog } from 'bits-ui';
  import { AURA_PAD, auraLayers, auraSlot } from '../lib/aura/elementAura.ts';
  import {
    equipmentIconUrl,
    iconUrl,
    slotIconUrl,
    specialIconUrl,
    statIconUrl,
    weaponIconUrl,
    weaponImageUrl,
  } from '../lib/assets.ts';
  import type { DamageContext } from '../lib/damage.ts';
  import type { ComparisonRow } from '../lib/damageMode.ts';
  import { ARMOR_KIND_LABEL, SHARPNESS_LABEL, specialLabel, weaponKindLabel } from '../lib/labels.ts';
  import { analyzeLoadout, fmt, loadoutKey, MATRIX_COLUMNS, pct, type MatrixColumn } from '../lib/loadout.ts';
  import { withViewTransition } from '../lib/viewTransition.ts';
  import type { Decoration, EquipResult, Monster, Skill, SlotEntry, Weapon } from '../lib/types.ts';
  import SharpnessBar from './SharpnessBar.svelte';

  interface Props {
    row: ComparisonRow;
    weapon: Weapon;
    monster: Monster;
    /** Contexto de dano com que a build foi calculada. */
    ctx: DamageContext;
    skillsById: Map<number, Skill>;
    decoById: Map<number, Decoration>;
    onClose: () => void;
  }

  let { row, weapon, monster, ctx, skillsById, decoById, onClose }: Props = $props();

  const result = $derived(row.candidate.result);
  const sheet = $derived(
    analyzeLoadout({
      ctx,
      levels: row.candidate.levels,
      result,
      weapon,
      monsterName: monster.name,
      partNames: monster.parts.map((p) => p.name),
      skillsById,
      decoById,
      relative: row.relative,
      proven: row.proven,
      gap: row.gap,
    }),
  );
  const d = $derived(sheet.details);
  const element = $derived(weapon.specials.find((s) => !s.hidden) ?? weapon.specials[0] ?? null);
  const pieces = $derived<{ kind: string; label: string; piece: EquipResult | null }[]>([
    ...result.armor.map((a) => ({ kind: a.kind, label: ARMOR_KIND_LABEL[a.kind] ?? a.kind, piece: a })),
  ]);
  const hitParts = $derived(
    d.parts
      .map((p, i) => ({ ...p, name: monster.parts[i]?.name ?? `Parte ${i + 1}`, hz: ctx.parts[i]?.hitzones }))
      .filter((p) => p.share > 0)
      .sort((a, b) => b.share - a.share),
  );
  const maxLoss = $derived(Math.max(0.0001, ...sheet.impacts.map((i) => i.loss)));

  // Arma: imagem com aura; clicar amplia o palco dentro da ficha (a aura acompanha o tamanho)
  let failedImage = $state(false);
  let zoomed = $state(false);
  const layers = $derived(auraLayers(weapon.specials));
  const AURA_OUT = `${(AURA_PAD / (1 - 2 * AURA_PAD)) * 100}%`;
  const rarityColor = $derived(weapon.rarity >= 5 ? `var(--rar-${weapon.rarity})` : 'var(--rar-low)');

  // Notas do usuário por build (arma, peças, amuleto e gemas), no localStorage
  const NOTES_KEY = 'mhw-loadout-notes';
  const readNotes = (): Record<string, string> => {
    try {
      return JSON.parse(localStorage.getItem(NOTES_KEY) ?? '{}');
    } catch {
      return {};
    }
  };
  const noteKey = $derived(loadoutKey(result));
  let notes = $derived(readNotes()[noteKey] ?? '');
  function saveNotes(text: string) {
    notes = text;
    const all = readNotes();
    if (text.trim()) all[noteKey] = text;
    else delete all[noteKey];
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(all));
    } catch {
      // Sem armazenamento (modo privado cheio): a nota vale só enquanto a ficha estiver aberta
    }
  }

  const COLUMN_LABEL: Record<MatrixColumn, string> = {
    weapon: 'Arma',
    head: 'Cabeça',
    chest: 'Peito',
    arms: 'Braços',
    waist: 'Cintura',
    legs: 'Pernas',
    charm: 'Amuleto',
    deco: 'Gemas',
  };
  const columnIcon = (c: MatrixColumn) =>
    c === 'weapon' ? weaponIconUrl(weapon.kind) : c === 'deco' ? statIconUrl('decoration') : equipmentIconUrl(c);
  const signed = (x: number) => `${x >= 0 ? '+' : ''}${fmt(x, 0)}`;
</script>

{#snippet slotIcons(slots: SlotEntry[], owner: 'weapon' | 'armor')}
  {#if slots.length > 0}
    <ul class="slot-list">
      {#each slots as s, i (i)}
        <li class={[!s.decoration && 'empty']}>
          <img src={slotIconUrl(s.kind ?? owner, s.slotSize)} alt="Encaixe {s.slotSize}" />
          <span>{s.decoration?.name ?? 'vazio'}</span>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet armorCard(
  label: string,
  icon: string,
  name: string,
  skills: { name: string; level: number }[],
  slots: SlotEntry[],
)}
  <article class="piece">
    <header>
      <img src={icon} alt="" />
      <span class="piece-kind">{label}</span>
    </header>
    <strong class="piece-name">{name}</strong>
    {#if skills.length > 0}
      <ul class="piece-skills">
        {#each skills as s (s.name)}
          <li>{s.name} <b>{s.level}</b></li>
        {/each}
      </ul>
    {/if}
    {@render slotIcons(slots, 'armor')}
  </article>
{/snippet}

<Dialog.Root open onOpenChange={(v) => !v && onClose()}>
  <Dialog.Portal>
    <Dialog.Overlay class="sheet-overlay" />
    <Dialog.Content class="sheet" style="--rar: {rarityColor}">
      <!-- Resumo -->
      <header class="sheet-head">
        <div class="head-text">
          <span class="kicker">{row.label} · contra {monster.name}</span>
          <Dialog.Title class="sheet-title">Ficha da build</Dialog.Title>
          <Dialog.Description class="sheet-summary">{sheet.summary}</Dialog.Description>
        </div>
        <Dialog.Close class="sheet-close" aria-label="Fechar ficha">
          <X size={18} />
        </Dialog.Close>
        <dl class="chips">
          <div class="chip total">
            <dt>Total</dt>
            <dd>{fmt(d.total)}</dd>
          </div>
          <div class="chip">
            <dt>Físico</dt>
            <dd>{fmt(d.physical)}</dd>
          </div>
          <div class="chip">
            <dt>Elemental</dt>
            <dd>{d.elemental > 0 ? fmt(d.elemental) : '—'}</dd>
          </div>
          <div class="chip">
            <dt>vs. melhor</dt>
            <dd>{pct(row.relative, 1)}</dd>
          </div>
          <div class={['chip', row.proven && 'ok']}>
            <dt>Otimalidade</dt>
            <dd>
              {row.proven ? 'comprovada' : row.gap != null ? `≤ ${pct(row.gap, 1)} do ótimo` : 'variação'}
            </dd>
          </div>
        </dl>
      </header>

      <div class="sheet-grid">
        <!-- Arma -->
        <section class={['block', 'weapon', zoomed && 'zoomed']} aria-labelledby="sheet-weapon">
          <h3 id="sheet-weapon"><img src={weaponIconUrl(weapon.kind)} alt="" /> Arma</h3>
          <div class="weapon-body">
            {#if failedImage}
              <div class="stage fallback">
                <img src={weaponIconUrl(weapon.kind)} alt={weaponKindLabel(weapon.kind)} />
              </div>
            {:else}
              <button
                type="button"
                class="stage"
                style:--aura-out={AURA_OUT}
                aria-label={zoomed ? 'Reduzir imagem da arma' : 'Ampliar imagem da arma'}
                aria-pressed={zoomed}
                onclick={() => withViewTransition(() => (zoomed = !zoomed))}
              >
                {#if layers.length > 0}
                  <span class="aura" {@attach auraSlot(weaponImageUrl(weapon.id), layers)}></span>
                {/if}
                <img
                  class={['art', layers.length === 0 && 'rarity-glow']}
                  src={weaponImageUrl(weapon.id)}
                  alt={weapon.name}
                  onerror={() => (failedImage = true)}
                />
                <span class="zoom-hint">
                  {#if zoomed}<Minimize size={14} />{:else}<Maximize size={14} />{/if}
                </span>
              </button>
            {/if}
            <div class="weapon-info">
              <div class="weapon-name">
                <span class="rarity" data-r={weapon.rarity}>R{weapon.rarity}</span>
                <strong>{weapon.name}</strong>
              </div>
              <span class="muted">{weaponKindLabel(weapon.kind)}{weapon.series ? ` · ${weapon.series}` : ''}</span>
              <dl class="weapon-stats">
                <div>
                  <dt><img src={statIconUrl('attack')} alt="" /> Ataque</dt>
                  <dd>{weapon.attack}</dd>
                </div>
                <div>
                  <dt><img src={statIconUrl('affinity')} alt="" /> Afinidade</dt>
                  <dd>{weapon.affinity}%</dd>
                </div>
                {#if element}
                  <div>
                    <dt><img src={specialIconUrl(element.type)} alt="" /> {specialLabel(element.type)}</dt>
                    <dd>{element.hidden ? `(${element.value})` : element.value}</dd>
                  </div>
                {/if}
              </dl>
              {#if weapon.sharpness}
                <SharpnessBar base={weapon.sharpness} handicraft={weapon.handicraft ?? []} />
              {/if}
              {#if result.weapon.skills.length > 0}
                <ul class="piece-skills">
                  {#each result.weapon.skills as s (s.name)}
                    <li>{s.name} <b>{s.level}</b></li>
                  {/each}
                </ul>
              {/if}
              {@render slotIcons(result.weapon.slots, 'weapon')}
            </div>
          </div>
        </section>

        <!-- Stats efetivos -->
        <section class="block stats" aria-labelledby="sheet-stats">
          <h3 id="sheet-stats"><img src={statIconUrl('attack')} alt="" /> Stats efetivos</h3>
          <dl class="stat-grid">
            <div>
              <dt>Ataque</dt>
              <dd>{fmt(d.rawDisplay, 0)} <small>{fmt(d.raw)} real</small></dd>
            </div>
            <div>
              <dt>Afinidade</dt>
              <dd>
                {fmt(d.affinity, 0)}%
                {#if d.weakAffinity !== d.affinity}<small>
                    {fmt(d.weakAffinity, 0)}% p. fraco · {fmt(d.woundAffinity, 0)}% ferida
                  </small>{/if}
              </dd>
            </div>
            <div>
              <dt>Crítico</dt>
              <dd>×{fmt(d.critMultiplier, 2)} <small>média ×{fmt(sheet.avgCrit, 3)}</small></dd>
            </div>
            <div>
              <dt>Elemento</dt>
              <dd>
                {#if d.elementType}
                  {fmt(d.elementDisplay, 0)}
                  <small>{specialLabel(d.elementType)} · crít. ×{fmt(d.critElement, 2)}</small>
                {:else}—{/if}
              </dd>
            </div>
            <div>
              <dt>Fio</dt>
              <dd>
                <span class="sharp-dot" data-c={d.sharpness}></span>{SHARPNESS_LABEL[d.sharpness]}
                <small>×{fmt(d.sharpRaw, 2)} físico · ×{fmt(d.sharpElement, 3)} elem.</small>
              </dd>
            </div>
            <div>
              <dt>Golpe</dt>
              <dd>MV {d.motionValue} <small>{pct(ctx.woundRate)} em feridas</small></dd>
            </div>
            {#if d.hardPct > 0}
              <div>
                <dt>Partes duras</dt>
                <dd>+{fmt(d.hardPct, 0)}%</dd>
              </div>
            {/if}
          </dl>
          <table class="parts">
            <caption>Dano por golpe em cada parte</caption>
            <thead>
              <tr>
                <th scope="col">Parte</th>
                <th scope="col" class="num">Golpes</th>
                <th scope="col" class="num">Físico</th>
                <th scope="col" class="num">Elem.</th>
                <th scope="col" class="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {#each hitParts as p (p.name)}
                <tr>
                  <th scope="row">
                    {p.name}{#if p.weak}<span class="weak-tag">fraco</span>{/if}
                  </th>
                  <td class="num">{pct(p.share)}</td>
                  <td class="num">{fmt(p.physical)}</td>
                  <td class="num">{p.elemental > 0 ? fmt(p.elemental) : '—'}</td>
                  <td class="num strong">{fmt(p.physical + p.elemental)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </section>

        <!-- Armadura -->
        <section class="block armor" aria-labelledby="sheet-armor">
          <h3 id="sheet-armor"><img src={statIconUrl('defense')} alt="" /> Armadura e amuleto</h3>
          <div class="armor-grid">
            {#each pieces as p (p.kind)}
              {#if p.piece}
                {@render armorCard(p.label, equipmentIconUrl(p.kind), p.piece.name, p.piece.skills, p.piece.slots)}
              {/if}
            {/each}
            {#if result.charm}
              {@render armorCard(
                'Amuleto',
                equipmentIconUrl('charm'),
                result.charm.name,
                result.charm.skills,
                result.charm.slots,
              )}
            {:else}
              <article class="piece empty-piece">
                <header><img src={equipmentIconUrl('charm')} alt="" /><span class="piece-kind">Amuleto</span></header>
                <span class="muted">Nenhum amuleto ajuda nesta build</span>
              </article>
            {/if}
          </div>
        </section>

        <!-- Matriz de skills -->
        <section class="block matrix" aria-labelledby="sheet-matrix">
          <h3 id="sheet-matrix"><img src={statIconUrl('skills')} alt="" /> Matriz de skills</h3>
          <div class="table-wrap">
            <table class="skill-matrix">
              <caption class="sr-only">Pontos de cada skill por origem</caption>
              <thead>
                <tr>
                  <th scope="col">Skill</th>
                  {#each MATRIX_COLUMNS as c (c)}
                    <th scope="col" class="col">
                      <img src={columnIcon(c)} alt={COLUMN_LABEL[c]} title={COLUMN_LABEL[c]} />
                    </th>
                  {/each}
                  <th scope="col" class="num">Nível</th>
                </tr>
              </thead>
              <tbody>
                {#each sheet.matrix as r (r.info.id)}
                  <tr class={[r.damage && 'dmg', r.required && 'req']}>
                    <th scope="row">
                      <img src={iconUrl(r.info.iconKind)} alt="" />
                      <span>{r.info.name}</span>
                      {#if r.required}<small class="tag">obrig.</small>{:else if r.damage}<small class="tag dmg">
                          dano
                        </small>{/if}
                    </th>
                    {#each MATRIX_COLUMNS as c (c)}
                      <td class={['cell', r.cells[c] && 'on']}>{r.cells[c] ?? ''}</td>
                    {/each}
                    <td class="num">
                      <span class="pips" role="img" aria-label="Nível {r.info.level} de {r.info.maxLevel}">
                        {#each { length: r.info.maxLevel }, i (i)}
                          <span class={['pip', i < r.info.level && 'lit']}></span>
                        {/each}
                      </span>
                      <span class={['lv', r.info.overflow > 0 && 'over']}>
                        {r.info.level}/{r.info.maxLevel}{#if r.info.overflow > 0}+{r.info.overflow}{/if}
                      </span>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </section>

        <!-- Gemas e encaixes -->
        <section class="block slots" aria-labelledby="sheet-slots">
          <h3 id="sheet-slots"><img src={statIconUrl('decoration')} alt="" /> Gemas e encaixes</h3>
          <p class="slot-summary">
            <strong>{sheet.slots.used}</strong> de {sheet.slots.total} encaixes com gema
            {#if sheet.slots.total > sheet.slots.used}
              · livres:
              {#each sheet.slots.freeBySize as n, i (i)}
                {#if n > 0}<span class="free">
                    <img src={slotIconUrl('armor', i + 1)} alt="nível {i + 1}" />×{n}
                  </span>{/if}
              {/each}
            {/if}
          </p>
          <ul class="deco-list">
            {#each sheet.slots.decos as deco (deco.id)}
              <li class={[!deco.damage && 'other']}>
                <img src={slotIconUrl('armor', deco.slot)} alt="" />
                <span class="deco-name"><b>{deco.count}×</b> {deco.name}</span>
                <small>{deco.skills}</small>
              </li>
            {/each}
          </ul>
        </section>

        <!-- Bônus de conjunto e de grupo -->
        <section class="block sets" aria-labelledby="sheet-sets">
          <h3 id="sheet-sets"><img src={statIconUrl('skills')} alt="" /> Bônus de conjunto</h3>
          {#if sheet.sets.length === 0}
            <p class="muted">Nenhuma peça de conjunto com bônus.</p>
          {:else}
            <ul class="set-list">
              {#each sheet.sets as s (s.id)}
                <li class={[!s.active && 'inactive']}>
                  <div class="set-head">
                    <strong>{s.name}</strong>
                    <span class="set-pieces">{s.pieces} peça(s)</span>
                  </div>
                  {#if s.active}
                    <span class="set-effect">{s.active.name ?? `Nível ${s.active.level}`}: {s.active.description}</span>
                  {/if}
                  {#if s.next}
                    <small class="muted">
                      Com {s.next.pieces} peças: {s.next.name ?? `nível ${s.next.level}`}
                    </small>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        </section>

        <!-- Trade-offs -->
        <section class="block trade" aria-labelledby="sheet-trade">
          <h3 id="sheet-trade"><img src={statIconUrl('affinity')} alt="" /> Trade-offs</h3>
          <div class="trade-cols">
            <div>
              {#if sheet.impacts.length > 0}
                <p class="trade-label">Dano perdido sem cada skill</p>
                <ul class="impact-list">
                  {#each sheet.impacts as imp (imp.id)}
                    <li>
                      <span class="imp-name">
                        {imp.name}
                        {imp.level}
                        {#if imp.conditional}<small>{pct(imp.uptime)} ativa</small>{/if}
                      </span>
                      <span class="imp-bar"><span style:width="{(imp.loss / maxLoss) * 100}%"></span></span>
                      <span class="imp-val">−{pct(imp.loss, 1)}</span>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
            <dl class="trade-facts">
              {#if sheet.conditionalRange}
                <div>
                  <dt>Condicionais</dt>
                  <dd>
                    {fmt(sheet.conditionalRange.off)} desligadas · {fmt(d.total)} na média · {fmt(
                      sheet.conditionalRange.on,
                    )} ligadas
                  </dd>
                </div>
              {/if}
              <div>
                <dt>Peso por grupo</dt>
                <dd>
                  bruto −{pct(sheet.groupLoss.raw, 1)} · crítico −{pct(sheet.groupLoss.crit, 1)} · elemento −{pct(
                    sheet.groupLoss.element,
                    1,
                  )}
                </dd>
              </div>
              {#if row.relative < 0.9995}
                <div>
                  <dt>vs. melhor geral</dt>
                  <dd>{signed((row.relative - 1) * 100)}% de dano</dd>
                </div>
              {/if}
              <div>
                <dt>Encaixes sem dano</dt>
                <dd>
                  {sheet.slots.nonDamage} com gemas de outras skills · {sheet.slots.total - sheet.slots.used} livres
                </dd>
              </div>
              {#if sheet.overflow.length > 0}
                <div>
                  <dt>Pontos desperdiçados</dt>
                  <dd>{sheet.overflow.map((o) => `${o.name} +${o.points}`).join(' · ')}</dd>
                </div>
              {/if}
            </dl>
          </div>
        </section>

        <!-- Texto: descrição automática e notas -->
        <section class="block text" aria-labelledby="sheet-text">
          <h3 id="sheet-text">Descrição</h3>
          {#each sheet.description as line, i (i)}
            <p>{line}</p>
          {/each}
          <label class="notes-label" for="sheet-notes">Notas <small>(opcional, salvas neste navegador)</small></label>
          <textarea
            id="sheet-notes"
            rows="3"
            placeholder="Ex.: rotação, quando trocar de amuleto, o que falta farmar…"
            value={notes}
            oninput={(e) => saveNotes(e.currentTarget.value)}></textarea>
        </section>
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
  :global(.sheet-overlay) {
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    background: rgb(8 6 4 / 0.78);
    backdrop-filter: blur(4px);
  }

  :global(.sheet) {
    position: fixed;
    top: 50%;
    left: 50%;
    z-index: var(--z-modal);
    width: min(1040px, calc(100vw - 2 * var(--sp-3)));
    max-height: calc(100dvh - 2 * var(--sp-3));
    overflow-y: auto;
    padding: var(--sp-4);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    background: var(--surface-raised);
    box-shadow: 0 24px 60px rgb(0 0 0 / 0.6);
    transform: translate(-50%, -50%);
    outline: none;
  }

  /* ---------- cabeçalho ---------- */
  .sheet-head {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--sp-2) var(--sp-3);
    padding-bottom: var(--sp-3);
    border-bottom: 1px solid var(--border);
  }

  .kicker {
    color: var(--gold-dim);
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  :global(.sheet-title) {
    margin: 2px 0 var(--sp-1);
    color: var(--gold);
    font-family: var(--font-title);
    font-size: var(--fs-lg);
  }

  :global(.sheet-summary) {
    color: var(--text);
    font-size: var(--fs-sm);
    line-height: 1.5;
  }

  :global(.sheet-close) {
    align-self: start;
    padding: var(--sp-1);
    border-radius: var(--radius-md);
    color: var(--text-2);
  }

  :global(.sheet-close:hover) {
    background: var(--surface-hover);
    color: var(--gold);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    grid-column: 1 / -1;
    gap: var(--sp-2);
    margin: 0;
  }

  .chip {
    min-width: 6.5rem;
    padding: var(--sp-1) var(--sp-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }

  .chip dt {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .chip dd {
    margin: 0;
    color: var(--text);
    font-size: var(--fs-md);
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }

  .chip.total {
    border-color: var(--gold-dim);
    background: var(--gold-soft);
  }

  .chip.total dd {
    color: var(--gold);
  }

  .chip.ok dd {
    color: var(--ok);
  }

  /* ---------- grade de blocos ---------- */
  .sheet-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--sp-3);
    margin-top: var(--sp-3);
  }

  .block {
    min-width: 0;
    padding: var(--sp-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }

  .block h3 {
    display: flex;
    align-items: center;
    gap: var(--sp-1);
    margin-bottom: var(--sp-2);
    color: var(--gold);
    font-family: var(--font-title);
    font-size: var(--fs-sm);
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }

  .block h3 img {
    width: 16px;
    height: 16px;
  }

  .armor,
  .matrix,
  .trade,
  .text {
    grid-column: 1 / -1;
  }

  .weapon.zoomed {
    grid-column: 1 / -1;
  }

  .muted {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  /* ---------- arma ---------- */
  .weapon-body {
    display: flex;
    gap: var(--sp-3);
    align-items: center;
  }

  .zoomed .weapon-body {
    flex-direction: column;
  }

  .stage {
    position: relative;
    flex-shrink: 0;
    width: 150px;
    aspect-ratio: 1;
    padding: 0;
    border-radius: var(--radius-md);
    background: none;
    view-transition-name: loadout-weapon;
    cursor: var(--cursor-pointer);
  }

  .zoomed .stage {
    width: min(420px, 70vw, 55vh);
  }

  .stage:focus-visible {
    box-shadow: var(--focus);
  }

  .stage.fallback {
    display: grid;
    place-items: center;
    cursor: default;
  }

  .stage.fallback img {
    width: 48px;
    opacity: 0.5;
  }

  .aura {
    position: absolute;
    inset: calc(-1 * var(--aura-out));
    pointer-events: none;
  }

  .aura :global(.aura-canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }

  .art {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    filter: drop-shadow(0 8px 16px rgb(0 0 0 / 0.5));
    transition: transform 0.2s ease;
  }

  .stage:hover .art {
    transform: scale(1.04);
  }

  .art.rarity-glow {
    background: radial-gradient(circle, color-mix(in srgb, var(--rar) 30%, transparent), transparent 62%);
  }

  .zoom-hint {
    position: absolute;
    right: 2px;
    bottom: 2px;
    display: grid;
    place-items: center;
    padding: 3px;
    border-radius: var(--radius-sm);
    background: rgb(0 0 0 / 0.55);
    color: var(--text-2);
  }

  .weapon-info {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--sp-1);
    min-width: 0;
  }

  .zoomed .weapon-info {
    width: 100%;
    max-width: 560px;
  }

  .weapon-name {
    display: flex;
    align-items: center;
    gap: var(--sp-1);
  }

  .weapon-name strong {
    color: var(--text);
    font-size: var(--fs-md);
  }

  .weapon-stats {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1) var(--sp-3);
    margin: 0;
  }

  .weapon-stats div {
    display: flex;
    align-items: center;
    gap: var(--sp-1);
  }

  .weapon-stats dt {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .weapon-stats dt img {
    width: 14px;
    height: 14px;
  }

  .weapon-stats dd {
    margin: 0;
    color: var(--text);
    font-size: var(--fs-sm);
    font-weight: 600;
  }

  /* ---------- listas compartilhadas ---------- */
  .piece-skills {
    display: flex;
    flex-wrap: wrap;
    gap: 2px var(--sp-2);
    margin: 0;
    padding: 0;
    color: var(--text-2);
    font-size: var(--fs-xs);
    list-style: none;
  }

  .piece-skills b {
    color: var(--gold);
  }

  .slot-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin: 0;
    padding: 0;
    font-size: var(--fs-xs);
    list-style: none;
  }

  .slot-list li {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--text-2);
  }

  .slot-list li.empty {
    color: var(--text-3);
    font-style: italic;
  }

  .slot-list img {
    width: 16px;
    height: 16px;
  }

  /* ---------- stats ---------- */
  .stat-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--sp-2);
    margin: 0;
  }

  .stat-grid dt {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .stat-grid dd {
    margin: 0;
    color: var(--text);
    font-size: var(--fs-sm);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }

  .stat-grid small {
    display: block;
    color: var(--text-3);
    font-size: var(--fs-xs);
    font-weight: 400;
  }

  .sharp-dot {
    display: inline-block;
    width: 9px;
    height: 9px;
    margin-right: 4px;
    border-radius: 50%;
    background: var(--sharp-color, var(--text-3));
  }

  .sharp-dot[data-c='0'] {
    --sharp-color: #c0392b;
  }
  .sharp-dot[data-c='1'] {
    --sharp-color: #e67e22;
  }
  .sharp-dot[data-c='2'] {
    --sharp-color: #f1c40f;
  }
  .sharp-dot[data-c='3'] {
    --sharp-color: #5dbb63;
  }
  .sharp-dot[data-c='4'] {
    --sharp-color: #3b8fd9;
  }
  .sharp-dot[data-c='5'] {
    --sharp-color: #f2f2f2;
  }
  .sharp-dot[data-c='6'] {
    --sharp-color: #a066d3;
  }

  .parts {
    width: 100%;
    margin-top: var(--sp-3);
    border-collapse: collapse;
    font-size: var(--fs-xs);
  }

  .parts caption {
    margin-bottom: 2px;
    color: var(--text-3);
    text-align: left;
  }

  .parts th,
  .parts td {
    padding: 2px 4px;
    border-bottom: 1px solid var(--border);
    text-align: left;
  }

  .parts thead th {
    color: var(--text-3);
    font-weight: 600;
  }

  .parts tbody th {
    color: var(--text-2);
    font-weight: 500;
  }

  .num {
    text-align: right !important;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .strong {
    color: var(--gold);
    font-weight: 700;
  }

  .weak-tag {
    margin-left: 4px;
    padding: 0 4px;
    border-radius: var(--radius-sm);
    background: var(--gold-soft);
    color: var(--gold);
    font-size: 0.7em;
  }

  /* ---------- armadura ---------- */
  .armor-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: var(--sp-2);
  }

  .piece {
    display: flex;
    flex-direction: column;
    gap: var(--sp-1);
    padding: var(--sp-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .piece header {
    display: flex;
    align-items: center;
    gap: var(--sp-1);
  }

  .piece header img {
    width: 22px;
    height: 22px;
  }

  .piece-kind {
    color: var(--text-3);
    font-size: var(--fs-xs);
    text-transform: uppercase;
  }

  .piece-name {
    color: var(--text);
    font-size: var(--fs-sm);
    line-height: 1.25;
  }

  .piece .piece-skills {
    flex-direction: column;
  }

  .empty-piece {
    opacity: 0.7;
  }

  /* ---------- matriz ---------- */
  .table-wrap {
    overflow-x: auto;
  }

  .skill-matrix {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-xs);
  }

  .skill-matrix th,
  .skill-matrix td {
    padding: 3px 4px;
    border-bottom: 1px solid var(--border);
  }

  .skill-matrix thead th {
    color: var(--text-3);
    font-weight: 600;
    text-align: left;
  }

  .skill-matrix .col {
    width: 2.2rem;
    text-align: center;
  }

  .skill-matrix .col img {
    width: 18px;
    height: 18px;
    vertical-align: middle;
  }

  .skill-matrix tbody th {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--text-2);
    font-weight: 500;
    text-align: left;
    white-space: nowrap;
  }

  .skill-matrix tbody th img {
    width: 16px;
    height: 16px;
  }

  .skill-matrix tr.dmg th span {
    color: var(--text);
  }

  .tag {
    padding: 0 4px;
    border-radius: var(--radius-sm);
    background: var(--surface-hover);
    color: var(--text-3);
    font-size: 0.75em;
  }

  .tag.dmg {
    background: var(--gold-soft);
    color: var(--gold);
  }

  .cell {
    color: var(--text-3);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .cell.on {
    background: var(--gold-soft);
    color: var(--gold-bright);
    font-weight: 700;
  }

  .pips {
    display: inline-flex;
    gap: 2px;
    margin-right: 4px;
    vertical-align: middle;
  }

  .pip {
    width: 6px;
    height: 10px;
    border-radius: 1px;
    background: var(--border);
  }

  .pip.lit {
    background: var(--gold);
  }

  .lv {
    display: inline-block;
    min-width: 2.4rem;
    color: var(--text-2);
  }

  .lv.over {
    color: var(--warn);
  }

  /* ---------- gemas ---------- */
  .slot-summary {
    margin-bottom: var(--sp-2);
    color: var(--text-2);
    font-size: var(--fs-sm);
  }

  .free {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    margin-left: 4px;
  }

  .free img {
    width: 16px;
    height: 16px;
  }

  .deco-list,
  .set-list,
  .impact-list {
    display: flex;
    flex-direction: column;
    gap: var(--sp-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .deco-list li {
    display: grid;
    grid-template-columns: 18px 1fr;
    gap: 0 var(--sp-1);
    align-items: center;
    font-size: var(--fs-sm);
  }

  .deco-list img {
    width: 18px;
    height: 18px;
  }

  .deco-list small {
    grid-column: 2;
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .deco-list b {
    color: var(--gold);
  }

  .deco-list li.other .deco-name {
    color: var(--text-2);
  }

  /* ---------- conjuntos ---------- */
  .set-list li {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--sp-2);
    border-left: 2px solid var(--gold-dim);
    background: var(--surface);
    font-size: var(--fs-sm);
  }

  .set-list li.inactive {
    border-left-color: var(--border);
    opacity: 0.75;
  }

  .set-head {
    display: flex;
    justify-content: space-between;
    gap: var(--sp-2);
  }

  .set-pieces {
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .set-effect {
    color: var(--text-2);
    font-size: var(--fs-xs);
  }

  /* ---------- trade-offs ---------- */
  .trade-label {
    margin-bottom: var(--sp-1);
    color: var(--text-3);
    font-size: var(--fs-xs);
  }

  .impact-list li {
    display: grid;
    grid-template-columns: minmax(0, 11rem) 1fr 3.2rem;
    gap: var(--sp-2);
    align-items: center;
    font-size: var(--fs-xs);
  }

  .imp-name {
    overflow: hidden;
    color: var(--text-2);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .imp-name small {
    color: var(--text-3);
  }

  .imp-bar {
    height: 6px;
    border-radius: 3px;
    background: var(--border);
  }

  .imp-bar span {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: var(--gold);
  }

  .imp-val {
    color: var(--text);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  /* Barras à esquerda, fatos à direita (empilha em tela estreita) */
  .trade-cols {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: var(--sp-4);
  }

  .trade-facts {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
    margin: 0;
    font-size: var(--fs-xs);
  }

  .trade-facts dt {
    color: var(--text-3);
  }

  .trade-facts dd {
    margin: 0;
    color: var(--text-2);
  }

  /* ---------- texto ---------- */
  .text p {
    margin-bottom: var(--sp-1);
    color: var(--text-2);
    font-size: var(--fs-sm);
    line-height: 1.55;
  }

  .notes-label {
    display: block;
    margin-top: var(--sp-3);
    color: var(--text-2);
    font-size: var(--fs-sm);
    font-weight: 600;
  }

  .notes-label small {
    color: var(--text-3);
    font-weight: 400;
  }

  textarea {
    width: 100%;
    margin-top: var(--sp-1);
    resize: vertical;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (max-width: 720px) {
    :global(.sheet) {
      padding: var(--sp-3);
    }

    .sheet-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .weapon-body {
      flex-direction: column;
    }

    .trade-cols {
      grid-template-columns: minmax(0, 1fr);
    }

    .stage {
      width: 180px;
    }

    .chip {
      min-width: 0;
      flex: 1 1 5.5rem;
    }
  }
</style>
