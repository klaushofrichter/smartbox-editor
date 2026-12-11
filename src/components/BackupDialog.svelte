<script lang="ts">
  // Backups: read all 100 presets into a file, look at a backup file, and compare it with the pedal. Only read
  // requests are sent. Writing a backup to the pedal is not part of this version.
  import { parseBackup, type BackupFile, type CompareRow } from '../lib/backups';
  import { downloadText, errorText } from '../lib/files';
  import { presetLabel } from '../lib/protocol/index.js';
  import { editor } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';
  import DiffTable from './DiffTable.svelte';

  let { onclose }: { onclose: () => void } = $props();
  let message = $state('');
  let problem = $state('');
  let opened = $state.raw<{ filename: string; backup: BackupFile } | null>(null);
  let compared = $state.raw<CompareRow[] | null>(null);
  const differing = $derived(compared?.filter((r) => !r.same) ?? []);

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
  }

  async function open(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    message = problem = '';
    try {
      opened = { filename: file.name, backup: parseBackup(await file.text()) };
      compared = null;
    } catch (err) {
      problem = `${file.name}: ${errorText(err)}`;
    }
  }

  async function compare() {
    if (!opened) return;
    message = problem = '';
    compared = await editor.compare(opened.backup);
    if (!compared && !editor.stopReason) problem = 'The comparison was not finished.';
  }
</script>

<Dialog title="Backups" wide onclose={() => { editor.stopReading(); onclose(); }}>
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
    <p class="muted small">
      Not yet: writing a backup back to the pedal. Until then a backup is a record of your presets that you can look at
      and compare.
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
          <li class:differs={compared ? !compared[p.index].same : false}><span class="label">{presetLabel(p.index)}</span> {p.name}</li>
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
