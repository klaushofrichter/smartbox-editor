<script lang="ts">
  // Global settings. They are stored on the pedal the moment they are written, so changes are collected here
  // first and written together after one question that lists each of them (SB-006).
  import { SETTING_CONTROLS, editor, settingText, settingValue, targetControls, type SettingChange, type SettingControl } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';
  import SliderRow from './SliderRow.svelte';

  let { onclose }: { onclose: () => void } = $props();
  /** Changes not written yet, by control key. */
  let staged: Record<string, number> = $state({});
  let busy = $state(false);

  const settings = $derived(editor.settings);
  const jack = $derived(settings ? (settings.values.jackType as number) : -1);
  const controls = $derived([...SETTING_CONTROLS, ...targetControls(jack)]);
  const value = (c: SettingControl) => staged[c.key] ?? (settings ? settingValue(settings, c.key) : c.min);
  const changes = $derived.by((): SettingChange[] => {
    if (!settings) return [];
    return controls
      .filter((c) => staged[c.key] !== undefined && staged[c.key] !== settingValue(settings, c.key))
      .map((c) => {
        const from = settingValue(settings, c.key);
        return { key: c.key, label: c.label, from, to: staged[c.key], fromText: settingText(c, from), toText: settingText(c, staged[c.key]) };
      });
  });

  function stage(c: SettingControl, v: number) {
    staged[c.key] = v;
  }

  async function write() {
    busy = true;
    try {
      if (await editor.writeSettings(changes)) staged = {};
    } finally {
      busy = false;
    }
  }

  async function readAgain() {
    busy = true;
    try {
      await editor.refreshSettings();
      staged = {};
    } finally {
      busy = false;
    }
  }
</script>

<Dialog title="Pedal settings" {onclose}>
  {#if !settings}
    <p class="muted">The settings appear here once a pedal is connected.</p>
  {:else}
    <p class="muted">
      Firmware {settings.firmwareText}. These settings apply to every preset and are stored on the pedal as soon as they are
      written. Change them here, then write them: the editor asks once, with a list, before anything is sent.
    </p>
    <div class="rows">
      {#each controls as c (c.key)}
        {#if c.kind === 'range'}
          <SliderRow id="set-{c.key}" label={c.label} value={value(c)} min={c.min} max={c.max} disabled={busy || !editor.ready} format={(v) => settingText(c, v)} onchange={(v) => stage(c, v)} />
        {:else}
          <div class="line">
            <label for="set-{c.key}">{c.label}</label>
            <select id="set-{c.key}" disabled={busy || !editor.ready} value={String(value(c))} onchange={(e) => stage(c, Number(e.currentTarget.value))}>
              {#each c.options ?? [] as option, i (i)}
                <option value={String(c.min + i)}>{option}</option>
              {/each}
            </select>
            <span class="pending">{#if staged[c.key] !== undefined && staged[c.key] !== settingValue(settings, c.key)}not written yet{/if}</span>
          </div>
        {/if}
      {/each}
    </div>
    <p class="muted small">
      The targets of an external footswitch or expression pedal are offered for the jack type the pedal has now; to see
      the others, write the jack type first. The pedal does not report settings changed in its own menu: “Read again”
      shows what it holds. On a real pedal each setting has so far been changed by one step only (see About, hardware status).
    </p>
    <div class="actions">
      <button class="btn" disabled={busy || !editor.ready} onclick={readAgain}>Read again</button>
      <button class="btn" disabled={busy || changes.length === 0} onclick={() => (staged = {})}>Discard changes</button>
      <button class="btn primary" disabled={busy || changes.length === 0 || !editor.ready} onclick={write}>
        Write {changes.length} {changes.length === 1 ? 'change' : 'changes'} to the pedal…
      </button>
    </div>
  {/if}
</Dialog>

<style>
  .rows {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 14px;
  }
  .line {
    display: grid;
    grid-template-columns: 9.5rem auto 1fr;
    align-items: center;
    gap: 14px;
  }
  .pending {
    color: var(--muted);
    font-size: 0.88rem;
  }
  .small {
    font-size: 0.88rem;
    margin-top: 14px;
  }
  @media (max-width: 640px) {
    .line {
      grid-template-columns: 1fr;
      gap: 4px;
    }
  }
</style>
