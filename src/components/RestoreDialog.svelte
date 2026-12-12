<script lang="ts">
  // A restore from its plan to its result (the store's `restore`, src/lib/restore.ts). Before the one question at
  // the bottom of the plan only reads are sent. The question needs a backup written in this session and names how
  // many presets are overwritten; while the run is under way the dialog cannot be closed.
  import { backupText } from '../lib/backups';
  import { downloadText } from '../lib/files';
  import { OUTCOME_LABEL, summary, writes, type PlanRow } from '../lib/restore';
  import { editor, type RestoreJob } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';

  let { job: given }: { job: RestoreJob | null } = $props();
  // The dialog leaves the page when the job is dropped; what it shows until then is the last job it had.
  // svelte-ignore state_referenced_locally
  let last = given as RestoreJob;
  const job = $derived.by(() => {
    if (given) last = given;
    return last;
  });
  const title = $derived(job.mode === 'factory' ? 'Reset user presets to factory' : 'Restore from a backup');
  /** The rows the user has ticked, by preset index. Rows that need a write start ticked. */
  let picked = $state<Record<number, boolean>>({});
  let seeded = false;
  $effect(() => {
    if (job.phase === 'plan' && !seeded) {
      seeded = true;
      picked = Object.fromEntries(job.rows.filter(writes).map((row) => [row.index, true]));
    }
  });
  const writable = $derived(job.rows.filter(writes));
  const selected = $derived(writable.filter((row) => picked[row.index]));
  const counts = $derived({
    none: job.rows.filter((r) => r.action.kind === 'none').length,
    copy: job.rows.filter((r) => r.action.kind === 'copy' || r.action.kind === 'rename').length,
    rebuild: job.rows.filter((r) => r.action.kind === 'rebuild').length,
    skip: job.rows.filter((r) => r.action.kind === 'skip').length,
  });
  const KIND: Record<PlanRow['action']['kind'], string> = { none: 'No change', copy: 'Copy', rename: 'Rename', rebuild: 'Rebuild', skip: 'Skipped' };
  let backupNote = $state('');
  let reportNote = $state('');

  function saveBackup() {
    const result = editor.restoreBackup();
    if (!result) return;
    downloadText(result.filename, backupText(result.backup));
    backupNote = `Saved ${result.filename}: the 100 presets as the pedal holds them now. Keep the file somewhere safe.`;
  }

  function confirm() {
    if (editor.question?.kind === 'restore' && editor.backupFresh && selected.length) editor.question.answer({ selected: selected.map((row) => row.index) });
  }

  function saveReport() {
    if (!job.report) return;
    downloadText(job.report.filename, job.report.text, 'text/plain');
    reportNote = `Saved ${job.report.filename}.`;
  }

  const finished = $derived(job.chosen.filter((i) => job.states[i] && !('working' in job.states[i])).length);
  const working = $derived(job.chosen.find((i) => job.states[i] && 'working' in job.states[i]));
  const chosenRows = $derived(job.rows.filter((row) => job.chosen.includes(row.index)));
  const stateOf = (index: number) => job.states[index];
</script>

<Dialog {title} wide mustAnswer={job.phase === 'running'} onclose={() => editor.closeRestore()}>
  <p class="status-line" data-testid="restore-hardware">
    Restoring single presets has been tried on a Smart Box: by a copy, by a rebuild and as a reset to factory, each
    read back as identical. A run over many presets, and a preset with left-over values in slots its effects do not
    use, have been tried only against a simulated pedal so far. Every step is read back and compared, and the first
    thing that does not fit stops the run.
  </p>

  {#if job.phase === 'reading'}
    <section>
      <p>Reading the 100 presets of the pedal for the plan. Reading changes nothing on the pedal.</p>
      {#if editor.progress}
        <div class="progress" role="status">
          <label for="restore-reading">{editor.progress.what}: {editor.progress.done} of {editor.progress.total}</label>
          <progress id="restore-reading" max={editor.progress.total} value={editor.progress.done}></progress>
        </div>
      {/if}
      {#if job.problem}<p class="problem" role="alert">{job.problem}</p>{/if}
      <div class="actions">
        <button class="btn" onclick={() => editor.closeRestore()}>{job.problem ? 'Close' : 'Cancel'}</button>
      </div>
    </section>
  {:else if job.phase === 'plan'}
    <section>
      <p>
        {#if job.mode === 'factory'}
          Each user preset you tick is overwritten with the factory preset of the same number (P07 with F07), sound
          and name, by one copy on the pedal. The result is identical to the factory preset, byte for byte.
        {:else}
          Each user preset you tick is overwritten with the preset of that number in <strong>{job.source}</strong>.
          Where a preset stored on the pedal already equals the backup's, it is copied (identical, byte for byte).
          Otherwise the preset is rebuilt: selected, set to the backup's values, compared, and saved under the
          backup's name. Factory presets are never written.
        {/if}
      </p>
      <p class="summary" data-testid="restore-summary">
        {counts.none} no change · {counts.copy} {counts.copy === 1 ? 'copy' : 'copies'} · {counts.rebuild} to rebuild{counts.skip ? ` · ${counts.skip} skipped` : ''}
      </p>
      {#if writable.length > 1}
        <div class="line">
          <button class="btn small" onclick={() => (picked = Object.fromEntries(writable.map((row) => [row.index, true])))}>Tick all</button>
          <button class="btn small" onclick={() => (picked = {})}>Tick none</button>
        </div>
      {/if}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="scroll" tabindex="0" role="group" aria-label="The plan, scrollable">
        <table class="plan">
          <caption class="sr-only">What the restore will do, preset by preset</caption>
          <thead>
            <tr><th scope="col"><span class="sr-only">Overwrite</span></th><th scope="col">Preset</th><th scope="col">On the pedal now</th><th scope="col">Will become</th><th scope="col">What happens</th></tr>
          </thead>
          <tbody>
            {#each job.rows as row (row.index)}
              <tr data-kind={row.action.kind}>
                <td>
                  {#if writes(row)}
                    <input type="checkbox" aria-label="Overwrite {row.label}" checked={!!picked[row.index]} onchange={(e) => (picked = { ...picked, [row.index]: e.currentTarget.checked })} />
                  {/if}
                </td>
                <th scope="row">{row.label}</th>
                <td>{row.before.name}</td>
                <td>{row.wanted.name}</td>
                <td><span class="kind {row.action.kind}">{KIND[row.action.kind]}</span> {row.text}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="muted small">
        <strong>Identical</strong> means byte for byte. A rebuilt preset can come out with the <strong>same
        settings</strong> instead: every setting its effects use is equal, but values in slots the effects do not use
        (left-overs of an effect chosen earlier, with no effect on the sound) cannot be written. The result list
        says which it is for each preset.
      </p>
    </section>
    <section aria-labelledby="restore-backup">
      <h3 id="restore-backup">A backup first</h3>
      {#if editor.backupFresh}
        <p role="status" data-testid="restore-backup-state">{backupNote || 'A backup of this pedal was saved in this session, and nothing stored was changed since.'}</p>
      {:else}
        <p data-testid="restore-backup-state">
          The restore starts only after a backup of the pedal as it is now was saved in this session. The presets were
          just read for the plan, so saving it sends nothing more.
        </p>
        <button class="btn" onclick={saveBackup}>Back up first</button>
      {/if}
    </section>
    <p class="warning" data-testid="restore-warning">
      {#if selected.length}
        <strong>This overwrites {selected.length} user {selected.length === 1 ? 'preset' : 'presets'} on the pedal</strong>
        ({selected.length <= 6 ? selected.map((row) => row.label).join(', ') : `${selected[0].label} to ${selected[selected.length - 1].label}, as ticked`}),
        sound and name. The current preset is selected again at the end. While the run is under way, do not use the
        pedal's controls.
      {:else if writable.length}
        No preset is ticked.
      {:else}
        Nothing to restore: {counts.skip ? 'no preset here can be written.' : 'the pedal already holds all of this.'}
      {/if}
    </p>
    <div class="actions">
      <button class="btn" onclick={() => editor.closeRestore()}>Cancel</button>
      <button class="btn primary" disabled={!selected.length || !editor.backupFresh} onclick={confirm}>
        Overwrite {selected.length} {selected.length === 1 ? 'preset' : 'presets'} on the pedal
      </button>
    </div>
  {:else}
    <section>
      {#if job.phase === 'running'}
        <div class="progress" role="status">
          <label for="restore-running">Preset {Math.min(finished + 1, job.chosen.length)} of {job.chosen.length}{working !== undefined ? `: ${(job.states[working] as { working: string }).working}` : ''}</label>
          <progress id="restore-running" max={job.chosen.length} value={finished}></progress>
          <button class="btn" onclick={() => editor.stopRestore()}>Stop after this preset</button>
        </div>
      {:else if job.result}
        <p class="outcome" class:bad={!!job.result.stopped} role={job.result.stopped ? 'alert' : 'status'} data-testid="restore-outcome">
          {#if job.result.stopped}
            <strong>The restore stopped at {job.result.stopped.label}</strong> while {job.result.stopped.stage}:
            {job.result.stopped.message} {job.result.stopped.state} Nothing was sent after that.
          {:else if job.result.cancelled}
            <strong>Stopped as you asked</strong>, after the preset that was under way. {summary(job.result)}
          {:else}
            <strong>Done.</strong> {summary(job.result)}
          {/if}
        </p>
        {#each job.ending as line (line)}<p class="muted">{line}</p>{/each}
      {/if}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="results-scroll" tabindex="0" role="group" aria-label="Results, scrollable">
      <ol class="results" aria-label="Result for each preset">
        {#each chosenRows as row (row.index)}
          {@const state = stateOf(row.index)}
          <li>
            <span class="label">{row.label}</span>
            <span class="name">{row.wanted.name}</span>
            {#if !state}
              <span class="badge waiting">Waiting</span>
            {:else if 'working' in state}
              <span class="badge working">Working</span> <span class="muted">{state.working}</span>
            {:else}
              <span class="badge {state.outcome}">{OUTCOME_LABEL[state.outcome]}</span> <span class="detail">{state.detail}</span>
            {/if}
          </li>
        {/each}
      </ol>
      </div>
    </section>
    {#if job.phase === 'done'}
      <div class="actions">
        {#if reportNote}<span role="status" class="muted">{reportNote}</span>{/if}
        {#if job.result?.stopped?.unsaved && editor.ready && editor.current === job.result.stopped.index}
          <button class="btn" onclick={() => editor.discardAfterRestore()}>Discard: select {job.result.stopped.label} again</button>
        {/if}
        <button class="btn" onclick={saveReport}>Save the report</button>
        <button class="btn primary" onclick={() => editor.closeRestore()}>Close</button>
      </div>
    {/if}
  {/if}
</Dialog>

<style>
  .status-line {
    background: var(--info-bg);
    color: var(--on-info);
    padding: 8px 14px;
    border-radius: 6px;
  }
  .warning {
    background: var(--warn-bg);
    color: var(--on-warn);
    padding: 10px 14px;
    border-radius: 6px;
  }
  .line {
    display: flex;
    gap: 10px;
    margin: 8px 0;
  }
  .btn.small {
    font-size: 0.88rem;
    padding: 2px 10px;
    min-height: 30px;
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
  .summary {
    font-weight: 600;
  }
  .scroll {
    max-height: 38vh;
    overflow: auto;
    border: 1px solid var(--soft-line);
    border-radius: 6px;
  }
  table.plan {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.94rem;
  }
  .plan th,
  .plan td {
    text-align: left;
    padding: 5px 8px;
    border-bottom: 1px solid var(--soft-line);
    vertical-align: top;
  }
  .plan thead th {
    position: sticky;
    top: 0;
    background: var(--panel);
  }
  .plan input {
    width: 24px;
    height: 24px;
    margin: 0;
  }
  .kind,
  .badge {
    display: inline-block;
    border: 1px solid var(--line);
    border-radius: 3px;
    padding: 0 6px;
    font-size: 0.82rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .kind.rebuild,
  .badge.same-settings,
  .badge.working {
    border-color: var(--accent);
  }
  .kind.skip,
  .badge.failed,
  .badge.skipped {
    border-color: var(--danger);
    color: var(--danger);
  }
  .outcome {
    background: var(--info-bg);
    color: var(--on-info);
    padding: 10px 14px;
    border-radius: 6px;
  }
  .outcome.bad {
    background: var(--warn-bg);
    color: var(--on-warn);
  }
  .results-scroll {
    max-height: 44vh;
    overflow: auto;
    margin-top: 10px;
  }
  .results {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .results li {
    padding: 5px 0;
    border-bottom: 1px solid var(--soft-line);
  }
  .results .label {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    margin-right: 6px;
  }
  .results .name {
    font-weight: 600;
    margin-right: 8px;
  }
</style>
