<script lang="ts">
  // One module of the signal chain: its switch, its effect and the effect's parameters. The AMP has two sides, its
  // amp models and Clone; the Clone side is the pedal's tenth module and has no switch of its own.
  import { CLONE_MODULE, MODULES } from '../lib/protocol/index.js';
  import { divisionsOf, formatValue, paramLabel, stepOf, type CatalogParam } from '../lib/catalog';
  import { editor } from '../lib/store.svelte';
  import SliderRow from './SliderRow.svelte';
  import Toggle from './Toggle.svelte';

  let { module }: { module: number } = $props();

  const AMP = 3;
  const name = $derived(MODULES[module]);
  const live = $derived(editor.live);
  const clone = $derived(module === AMP && editor.moduleOn(CLONE_MODULE));
  /** The module whose effect and values are shown: the Clone side while the AMP uses it. */
  const source = $derived(clone ? CLONE_MODULE : module);
  const effectId = $derived(live?.effects[source] ?? 0);
  const effects = $derived(editor.catalog?.modules.find((m) => m.id === source)?.effects ?? []);
  const effect = $derived(effects.find((e) => e.id === effectId));
  const values = $derived(live?.values[source] ?? []);
  const disabled = $derived(!editor.ready);

  /** The parameters a switch governs: it is a Sync switch when there are any. */
  const governed = (p: CatalogParam) => effect?.params.filter((q) => q.sync === p.id) ?? [];
  const synced = (p: CatalogParam) => p.sync != null && values[p.sync] === 1;
  const kindOf = (p: CatalogParam) => p.kind ?? (p.options && p.options.length === p.max - p.min + 1 ? 'enum' : 'range');
  const id = (p: CatalogParam) => `m${source}-p${p.id}`;
  const labelOf = (p: CatalogParam) => (effect ? paramLabel(effect, p) : '');
  const divisions = $derived(divisionsOf(editor.catalog));

  function toggle(p: CatalogParam, on: boolean) {
    const [target] = governed(p);
    if (target) editor.setSync(source, target, on);
    else editor.setParameter(source, p, on ? 1 : 0, true);
  }
</script>

<section class="panel" aria-labelledby="module-title">
  <header>
    <h2 id="module-title">{name}</h2>
    <Toggle checked={editor.moduleOn(module)} {disabled} label="{name} on" onchange={(on) => editor.setModule(module, on)} />
    <span class="state">{editor.moduleOn(module) ? 'On' : 'Off'}</span>
    {#if module === AMP}
      <div class="sides" role="group" aria-label="The AMP uses">
        <button class="btn" aria-pressed={!clone} {disabled} onclick={() => clone && editor.setAmpClone(false)}>Amp models</button>
        <button class="btn" aria-pressed={clone} {disabled} onclick={() => !clone && editor.setAmpClone(true)}>Clone</button>
      </div>
    {/if}
    <span class="grow"></span>
    {#if effects.length}
      <label class="effect">
        <span>Effect</span>
        <select disabled={disabled || !editor.canEditEffects} value={effect ? String(effectId) : ''} onchange={(e) => editor.setEffect(source, Number(e.currentTarget.value))}>
          {#if !effect}<option value="" disabled>Effect {effectId} (not in the catalogue)</option>{/if}
          {#each effects as e (e.id)}
            <option value={String(e.id)}>{e.name}</option>
          {/each}
        </select>
      </label>
    {/if}
  </header>

  {#if effect}
    <div class="rows">
      {#each effect.params as p (p.id)}
        {#if p.name === null}
          <!-- the catalogue knows this parameter by number only: shown as the pedal reports it, not changed here -->
          <div class="line unnamed">
            <span class="name">{labelOf(p)}</span>
            <span class="raw">{Number(editor.paramValue(source, p.id).toFixed(3))}</span>
            <span class="muted">Known by its number only, so it is shown as the pedal reports it and cannot be changed here.</span>
          </div>
        {:else if kindOf(p) === 'toggle'}
          <div class="line">
            <span class="name" id="{id(p)}-label">{labelOf(p)}</span>
            <Toggle checked={editor.paramValue(source, p.id) === 1} {disabled} label={labelOf(p)} onchange={(on) => toggle(p, on)} />
            <span class="muted">{governed(p).length ? `When on, ${governed(p).map(labelOf).join(', ')} ${governed(p).length > 1 ? 'follow' : 'follows'} the tempo as a note value` : ''}</span>
          </div>
        {:else if synced(p)}
          <div class="line">
            <label class="name" for={id(p)}>{labelOf(p)}</label>
            <select id={id(p)} {disabled} value={String(Math.round(editor.paramValue(source, p.id)))} onchange={(e) => editor.setParameter(source, p, Number(e.currentTarget.value), true)}>
              {#each divisions as division, i (i)}
                <option value={String(i)}>{division}</option>
              {/each}
            </select>
            <span class="muted">Note value at {editor.tempo} BPM (Sync is on)</span>
          </div>
        {:else if kindOf(p) === 'enum'}
          <div class="line">
            <label class="name" for={id(p)}>{labelOf(p)}</label>
            <select id={id(p)} {disabled} value={String(Math.round(editor.paramValue(source, p.id)))} onchange={(e) => editor.setParameter(source, p, Number(e.currentTarget.value), true)}>
              {#each p.options ?? [] as option, i (i)}
                <option value={String(p.min + i)}>{option}</option>
              {/each}
            </select>
          </div>
        {:else}
          <SliderRow
            id={id(p)}
            label={labelOf(p)}
            value={editor.paramValue(source, p.id)}
            min={p.min}
            max={p.max}
            step={stepOf(p)}
            {disabled}
            format={(v) => formatValue(p, v)}
            onchange={(v, final) => editor.setParameter(source, p, v, final)}
          />
        {/if}
      {/each}
    </div>
  {:else if live}
    <div class="unknown">
      <p>
        <strong>Effect {effectId}.</strong>
        {#if editor.catalog}
          This effect is not in the catalogue in use, so its parameters cannot be named or changed here.
        {:else}
          No effect catalogue could be loaded, so effects and parameters are shown as numbers and cannot be changed
          here. The switch, the chain, volume, tempo and presets work without one. A catalogue file can be loaded in
          the About panel.
        {/if}
      </p>
      <dl>
        {#each values as v, i (i)}
          <div><dt>Value {i}</dt><dd>{Number(v.toFixed(3))}</dd></div>
        {/each}
      </dl>
    </div>
  {/if}
</section>

<style>
  .panel {
    background: var(--panel);
    border-radius: 6px;
    padding: 16px 20px 20px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    margin-bottom: 16px;
  }
  h2 {
    margin: 0;
    font-size: 1.4rem;
    font-weight: 600;
    min-width: 3.4rem;
  }
  .state {
    min-width: 2rem;
    color: var(--muted);
  }
  .grow {
    flex: 1;
  }
  .sides {
    display: flex;
    gap: 6px;
  }
  .sides .btn[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }
  .effect {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .line {
    display: grid;
    grid-template-columns: 9.5rem auto 1fr;
    align-items: center;
    gap: 14px;
  }
  .line select {
    min-width: 8rem;
  }
  .raw {
    font-variant-numeric: tabular-nums;
    min-width: 3rem;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
    gap: 8px 16px;
    margin: 12px 0 0;
  }
  dt {
    color: var(--muted);
    font-size: 0.85rem;
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 640px) {
    .line {
      grid-template-columns: 1fr;
      gap: 4px;
    }
  }
</style>
