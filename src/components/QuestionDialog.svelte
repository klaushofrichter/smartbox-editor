<script lang="ts">
  // The questions the editor asks before it goes on (store.svelte.ts, `ask`). Saving, renaming, copying and writing
  // settings overwrite what is stored on the pedal, and deleting the loop erases a recording: each dialog says
  // what, and nothing is sent before its yes.
  import { NAME_LENGTH, USER_PRESET_COUNT, isValidName, presetLabel } from '../lib/protocol/index.js';
  import type { Question } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';
  import DiffTable from './DiffTable.svelte';

  let { question, onbackup }: { question: Question; /** "Back up first": leave the question and open the backups. */ onbackup?: () => void } = $props();
  /** Copy: the user preset chosen as destination, as the select's value; '' while none is chosen. */
  let destination = $state('');
  const chosen = $derived(destination === '' ? null : Number(destination));
  const userPresets = Array.from({ length: USER_PRESET_COUNT }, (_, i) => i);
  // svelte-ignore state_referenced_locally
  let name = $state(question.kind === 'save' || question.kind === 'rename' ? question.name.trim() : '');
  const valid = $derived(isValidName(name));
  const cancel = () => question.answer(null);
</script>

{#if question.kind === 'save'}
  <Dialog title="Save {question.label}" onclose={cancel}>
    <form onsubmit={(e) => { e.preventDefault(); if (valid && question.kind === 'save') question.answer({ name }); }}>
      <p class="warning">
        <strong>This overwrites preset {question.label} on the pedal.</strong> What is stored there now is replaced by the
        current sound and cannot be brought back from here. Back up the pedal first if you may want it again.
      </p>
      <section>
        <h3>Unsaved changes</h3>
        {#if question.rows.length}
          <DiffTable rows={question.rows} before="Stored" after="Now" caption="What differs between the stored preset and the current sound" />
        {:else}
          <p class="muted">The current sound equals the stored preset. Saving stores it again under the name below.</p>
        {/if}
      </section>
      <section>
        <label for="q-name">Name on the pedal</label>
        <input id="q-name" type="text" bind:value={name} maxlength={NAME_LENGTH} autocomplete="off" spellcheck="false" aria-describedby="q-name-rule" aria-invalid={!valid} />
        <p id="q-name-rule" class="muted rule">1 to {NAME_LENGTH} characters: letters, digits, spaces and signs, but not " $ ? ^ ` | and no space at the start.</p>
      </section>
      <div class="actions">
        <button type="button" class="btn" onclick={cancel}>Cancel</button>
        <button type="submit" class="btn primary" disabled={!valid}>Save to {question.label}</button>
      </div>
    </form>
  </Dialog>
{:else if question.kind === 'rename'}
  <Dialog title="Rename {question.label}" onclose={cancel}>
    <form onsubmit={(e) => { e.preventDefault(); if (valid && question.kind === 'rename') question.answer({ name }); }}>
      <p class="warning">
        <strong>This changes the name stored on the pedal for {question.label}.</strong> The sound is not touched.
      </p>
      <section>
        <label for="q-name">New name</label>
        <input id="q-name" type="text" bind:value={name} maxlength={NAME_LENGTH} autocomplete="off" spellcheck="false" aria-describedby="q-name-rule" aria-invalid={!valid} />
        <p id="q-name-rule" class="muted rule">1 to {NAME_LENGTH} characters: letters, digits, spaces and signs, but not " $ ? ^ ` | and no space at the start.</p>
      </section>
      <div class="actions">
        <button type="button" class="btn" onclick={cancel}>Cancel</button>
        <button type="submit" class="btn primary" disabled={!valid || name === question.name}>Rename {question.label}</button>
      </div>
    </form>
  </Dialog>
{:else if question.kind === 'settings'}
  <Dialog title="Write settings to the pedal" onclose={cancel}>
    <p class="warning">
      <strong>Global settings are stored on the pedal at once</strong> and stay after it is switched off. They apply to
      every preset.
    </p>
    <table class="diff">
      <caption class="sr-only">The settings that will be written</caption>
      <thead><tr><th scope="col">Setting</th><th scope="col">On the pedal</th><th scope="col">New</th></tr></thead>
      <tbody>
        {#each question.changes as change (change.key)}
          <tr><td>{change.label}</td><td>{change.fromText}</td><td>{change.toText}</td></tr>
        {/each}
      </tbody>
    </table>
    <div class="actions">
      <button class="btn" onclick={cancel}>Cancel</button>
      <button class="btn primary" onclick={() => question.kind === 'settings' && question.answer(true)}>
        Write {question.changes.length} {question.changes.length === 1 ? 'setting' : 'settings'}
      </button>
    </div>
  </Dialog>
{:else if question.kind === 'copy'}
  <Dialog title="Copy {question.label} to…" onclose={cancel}>
    <form onsubmit={(e) => { e.preventDefault(); if (chosen !== null && question.kind === 'copy') question.answer({ destination: chosen }); }}>
      <p>
        Copies preset <strong>{question.label} {question.name}</strong> as it is stored on the pedal, with its name, onto
        a user preset.
        {#if question.unsaved}The unsaved changes you hear now are not part of the copy: save {question.label} first to copy them too.{/if}
      </p>
      <section>
        <label for="q-destination">Copy onto</label>
        <select id="q-destination" bind:value={destination}>
          <option value="" disabled>Choose a user preset</option>
          {#each userPresets as i (i)}
            {#if i !== question.source}<option value={String(i)}>{presetLabel(i)} {question.names[i] ?? ''}</option>{/if}
          {/each}
        </select>
      </section>
      {#if chosen !== null}
        <p class="warning" data-testid="copy-warning">
          <strong>This overwrites preset {presetLabel(chosen)} {question.names[chosen] ?? ''} on the pedal</strong> with
          {question.label} {question.name}. What is stored in {presetLabel(chosen)} now is replaced, sound and name, and
          cannot be brought back from here. Back up the pedal first if you may want it again.
          {#if chosen === question.current}{presetLabel(chosen)} is the current preset: the pedal keeps playing the sound it has until you select {presetLabel(chosen)} again.{/if}
        </p>
      {:else}
        <p class="warning">
          <strong>The preset you choose is overwritten on the pedal</strong>, sound and name, and cannot be brought back
          from here. Back up the pedal first if you may want it again.
        </p>
      {/if}
      <div class="actions">
        {#if onbackup}<button type="button" class="btn" onclick={onbackup}>Back up first</button>{/if}
        <button type="button" class="btn" onclick={cancel}>Cancel</button>
        <button type="submit" class="btn primary" disabled={chosen === null}>
          {chosen === null ? 'Copy' : `Copy ${question.label} onto ${presetLabel(chosen)}`}
        </button>
      </div>
    </form>
  </Dialog>
{:else if question.kind === 'deleteLoop'}
  <Dialog title="Delete the loop" onclose={cancel}>
    <p class="warning">
      <strong>This erases the loop recorded in the pedal's looper.</strong> It cannot be brought back. Presets and
      settings are not touched.
    </p>
    <p class="muted">The editor cannot see whether the looper holds a loop: the pedal's looper screen shows it.</p>
    <div class="actions">
      <button class="btn" onclick={cancel}>Cancel</button>
      <button class="btn primary" onclick={() => question.kind === 'deleteLoop' && question.answer(true)}>Delete the loop</button>
    </div>
  </Dialog>
{:else if question.kind === 'discard'}
  <Dialog title="Unsaved changes" onclose={cancel}>
    <p>
      {question.label} has unsaved changes. {question.restore ? 'A restore selects presets on the pedal, which' : question.target === question.label ? 'Reloading it' : `Switching to ${question.target}`} discards them, on the
      pedal too. To keep them, cancel and save the preset first.{#if question.restore} Nothing is discarded before the restore itself starts.{/if}
    </p>
    <div class="actions">
      <button class="btn" onclick={cancel}>Cancel</button>
      <button class="btn primary" onclick={() => question.kind === 'discard' && question.answer(true)}>
        {question.restore ? 'Discard and go on' : question.target === question.label ? 'Discard and reload' : 'Discard and switch'}
      </button>
    </div>
  </Dialog>
{/if}

<style>
  .warning {
    background: var(--warn-bg);
    color: var(--on-warn);
    padding: 10px 14px;
    border-radius: 6px;
  }
  label {
    display: block;
    font-weight: 600;
    margin-bottom: 4px;
  }
  select {
    font-size: 1.05rem;
    max-width: 100%;
  }
  input {
    width: 14rem;
    max-width: 100%;
    font-size: 1.1rem;
  }
  input[aria-invalid='true'] {
    border-color: var(--danger);
  }
  .rule {
    font-size: 0.88rem;
  }
</style>
