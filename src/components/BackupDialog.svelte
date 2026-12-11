<script lang="ts">
  // Backups: read all 100 presets into a file, look at a backup file, and compare it with the pedal. Only read
  // requests are sent from here. Restoring (a backup's user presets, or the factory presets onto the user presets)
  // starts here and continues in its own dialog, which shows the plan and asks before anything is written.
  import { parseBackup, type BackupFile, type CompareRow } from '../lib/backups';
  import { downloadText, errorText } from '../lib/files';
  import { USER_PRESET_COUNT, presetLabel } from '../lib/protocol/index.js';
  import { editor } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';
  import DiffTable from './DiffTable.svelte';

  let { onclose }: { onclose: () => void } = $props();
  let message = $state('');
  let problem = $state('');
  let opened = $state.raw<{ filename: string; backup: BackupFile } | null>(null);
  let compared = $state.raw<CompareRow[] | null>(null);
  const differing = $derived(compared?.filter((r) => !r.same) ?? []);
  /**
   * A comparison is of the moment it was made: once the pedal's stored presets may have changed (a restore, a
   * save, a rename, a copy, also one the pedal reports), it is dropped rather than shown as the pedal's state.
   */
  let comparedAt = -1;
  let outdated = $state(false);
  $effect(() => {
    if (compared && editor.storedChanges !== comparedAt) {
      compared = null;
      outdated = true;
    }
  });

  async function backUp() {
    message = problem = '';
    const result = await editor.backup();
    if (!result) {
      if (!editor.stopReason) problem = 'The backup was not finished; no file was written.';
      return;
    }
    downloadText(result.filename, `${JSON.stringify(result.backup, null, 1)}\n`);
    message = `Saved ${result.filename} with ${result.backup.presets.length} presets. Keep the file somewhere safe.`;
    opened = result;
    compared = null;
    outdated = false;
  }

  async function open(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    message = problem = '';
    try {
      opened = { filename: file.name, backup: parseBackup(await file.text()) };
      compared = null;
      outdated = false;
    } catch (err) {
      problem = `${file.name}: ${errorText(err)}`;
    }
  }

  async function compare() {
    if (!opened) return;
    message = problem = '';
    outdated = false;
    const at = editor.storedChanges;
    const rows = await editor.compare(opened.backup);
    comparedAt = at;
    compared = rows;
    if (!compared && !editor.stopReason) problem = 'The comparison was not finished.';
  }
</script>

<!-- closes on a click outside (SB-040), but not while it reads the pedal: that would stop the backup -->
<Dialog title="Backups" wide outside={!editor.progress} onclose={() => { editor.stopReading(); onclose(); }}>
  <section>
    <h3>Back up the pedal</h3>
    <p>
      Reads all 100 presets (P01–P50 and F01–F50) and saves them as one file on this computer. Reading changes nothing
      on the pedal.
    </p>
    <div class="line">
      <button class="btn primary" disabled={!editor.ready || !!editor.progress} onclick={backUp}>Back up the pedal now</button>
      <label class="btn">
        Open a backup file…
        <input type="file" accept=".json,application/json" class="sr-only" onchange={open} />
      </label>
    </div>
    {#if editor.progress}
      <div class="progress" role="status">
        <label for="backup-progress">{editor.progress.what}: {editor.progress.done} of {editor.progress.total}</label>
        <progress id="backup-progress" max={editor.progress.total} value={editor.progress.done}></progress>
        <button class="btn" onclick={() => editor.stopReading()}>Stop</button>
      </div>
    {/if}
    {#if message}<p role="status">{message}</p>{/if}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  </section>

  <section>
    <h3>Restore</h3>
    <p>
      Bring user presets (P01–P50) back: to a backup file you open below, or to the factory presets of the same
      number. Each shows its plan first and asks before anything is overwritten. Factory presets are never written.
    </p>
    <div class="line">
      <button class="btn" disabled={!editor.ready || !!editor.progress} onclick={() => editor.restore({ mode: 'factory' })}>Reset user presets to factory…</button>
      {#if opened}
        <button class="btn" disabled={!editor.ready || !!editor.progress} onclick={() => opened && editor.restore({ mode: 'backup', backup: opened.backup, filename: opened.filename })}>Restore user presets from {opened.filename}…</button>
      {:else}
        <span class="muted">Open a backup file to restore from it.</span>
      {/if}
    </div>
    <p class="muted small" data-testid="backups-restore-hardware">
      Tried on a Smart Box with single presets (a copy, a rebuild, a reset to factory). A run over many presets has
      been tried only against a simulated pedal so far.
    </p>
  </section>

  {#if opened}
    <section>
      <h3>{opened.filename}</h3>
      <p class="muted">
        Read on {new Date(opened.backup.created).toLocaleString()}{opened.backup.firmware ? `, firmware ${opened.backup.firmware}` : ''}.
      </p>
      <div class="line">
        <button class="btn" disabled={!editor.ready || !!editor.progress} onclick={compare}>Compare with the pedal</button>
        {#if compared}
          <span role="status">
            {differing.length === 0 ? 'The pedal holds the same 100 presets as this backup.' : `${differing.length} of 100 presets differ from the pedal.`}
          </span>
        {:else if outdated}
          <span class="muted" role="status" data-testid="compare-outdated">The pedal's presets were changed since the comparison. Compare again to see how they stand now.</span>
        {/if}
      </div>
      {#if compared && differing.length}
        <ul class="differences">
          {#each differing as row (row.index)}
            <li>
              <details>
                <summary>{row.label} · {row.backupName}{row.pedalName !== row.backupName ? ` (on the pedal: ${row.pedalName})` : ''} · {row.rows.length} {row.rows.length === 1 ? 'difference' : 'differences'}</summary>
                <DiffTable rows={row.rows} before="Backup" after="Pedal" caption="What differs between the backup and the pedal for {row.label}" />
              </details>
            </li>
          {/each}
        </ul>
      {/if}
      <ol class="presets" aria-label="Presets in the backup">
        {#each opened.backup.presets as p (p.index)}
          <li class:differs={compared ? !compared[p.index].same : false}>
            <span class="label">{presetLabel(p.index)}</span> {p.name}
            {#if p.index < USER_PRESET_COUNT}
              <button class="one" title="Restore {presetLabel(p.index)} from this backup" disabled={!editor.ready || !!editor.progress} onclick={() => opened && editor.restore({ mode: 'backup', backup: opened.backup, filename: opened.filename, indexes: [p.index] })}>Restore<span class="sr-only">{' '}{presetLabel(p.index)} from this backup…</span><span aria-hidden="true">…</span></button>
            {/if}
          </li>
        {/each}
      </ol>
    </section>
  {/if}
</Dialog>

<style>
  .line {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin: 10px 0;
  }
  label.btn {
    cursor: pointer;
    position: relative;
  }
  label.btn:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .progress {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  progress {
    flex: 1;
    min-width: 8rem;
    accent-color: var(--accent);
  }
  .problem {
    color: var(--danger);
  }
  .small {
    font-size: 0.88rem;
  }
  .presets {
    list-style: none;
    padding: 0;
    margin: 10px 0 0;
    columns: 4 9rem;
    font-size: 0.92rem;
  }
  .presets .label {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .presets .differs {
    font-weight: 700;
  }
  .presets li {
    break-inside: avoid;
    padding: 1px 0;
  }
  .presets .one {
    background: none;
    border: 1px solid var(--soft-line);
    border-radius: 3px;
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 400;
    padding: 1px 6px;
    min-height: 24px;
    margin-left: 4px;
  }
  .presets .one:hover:not(:disabled) {
    background: var(--hover);
    color: var(--text);
  }
  .presets .differs::after {
    content: ' ≠';
  }
  .differences {
    list-style: none;
    padding: 0;
    margin: 8px 0;
  }
  summary {
    cursor: pointer;
    padding: 6px 0;
  }
</style>
