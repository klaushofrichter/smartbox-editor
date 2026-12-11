<script lang="ts">
  // Tuner, looper and drum machine. They are switched with MIDI control changes, which the pedal neither
  // acknowledges nor reports: what is shown here is what this editor last sent, not what the pedal is doing.
  // Deleting the loop asks first (the store's `deleteLoop`): it cannot be brought back. Changing Pre/Post asks as
  // well (`setLooperPlacement`): on the pedal it empties the looper (SB-038).
  import { DRUM_RHYTHMS } from '../lib/protocol/index.js';
  import { editor } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';
  import SliderRow from './SliderRow.svelte';

  let { onclose }: { onclose: () => void } = $props();
  const u = $derived(editor.unreported);
  const disabled = $derived(!editor.ready);
  const sent = (state: boolean | null, on: string, off: string) => (state === null ? 'nothing sent yet' : `last sent: ${state ? on : off}`);
  const LOOPER_SENT = { record: 'record', play: 'play', stop: 'stop', delete: 'delete' } as const;
  // a placement sent after it has emptied the looper: "last sent: play" alone would suggest a loop that plays
  const looperSent = $derived(
    u.looper.lastSent === null
      ? editor.looperEmptied ? 'last sent: a change of Pre/Post, which empties the looper' : 'nothing sent yet'
      : `last sent: ${LOOPER_SENT[u.looper.lastSent]}${editor.looperEmptied ? ', then a change of Pre/Post, which empties the looper' : ''}`,
  );
</script>

<Dialog title="Tuner, looper and drums" {onclose}>
  <p class="unreported">
    <strong>State not reported by the pedal.</strong> The pedal does not say whether these screens are open or the drums
    are playing, and it does not notice changes made on it by hand. Each line shows what this editor last sent.
  </p>

  <section aria-labelledby="t-tuner">
    <h3 id="t-tuner">Tuner</h3>
    <div class="line">
      <button class="btn" {disabled} onclick={() => editor.setTuner(true)}>Open the tuner</button>
      <button class="btn" {disabled} onclick={() => editor.setTuner(false)}>Close the tuner</button>
      <span class="muted" data-testid="tuner-state">{sent(u.tunerOpen, 'open', 'close')}</span>
    </div>
  </section>

  <section aria-labelledby="t-looper">
    <h3 id="t-looper">Looper</h3>
    <p class="unseen" data-testid="looper-note">
      <strong>The editor cannot see the looper.</strong> Whether it is empty, recording, playing or stopped, how long the
      loop is, and what its volumes are set to is shown on the pedal only. The lines below say what this editor last
      sent, which is not the looper's state: a footswitch on the pedal changes it without the editor noticing.
    </p>
    <div class="line">
      <button class="btn" {disabled} onclick={() => editor.setLooperScreen(true)}>Open the looper screen</button>
      <button class="btn" {disabled} onclick={() => editor.setLooperScreen(false)}>Close the looper screen</button>
      <span class="muted" data-testid="looper-state">{sent(u.looperOpen, 'open', 'close')}</span>
    </div>
    <div class="line" role="group" aria-label="Looper transport">
      <button class="btn" {disabled} onclick={() => editor.looperRecord()}>Record</button>
      <button class="btn" {disabled} onclick={() => editor.looperPlay()}>Play</button>
      <button class="btn" {disabled} onclick={() => editor.looperStop()}>Stop</button>
      <button class="btn" {disabled} onclick={() => editor.deleteLoop()}>Delete the loop…</button>
      <span class="muted" data-testid="looper-transport-state">{looperSent}</span>
    </div>
    <SliderRow
      id="looper-record-volume"
      label="Record volume"
      value={editor.looperRecordVolume ?? 0}
      unknown={editor.looperRecordVolume === null}
      min={0}
      max={100}
      {disabled}
      format={(v) => `last sent: ${v}`}
      onchange={(v, final) => final && editor.setLooperRecordVolume(v)}
    />
    <SliderRow
      id="looper-play-volume"
      label="Play volume"
      value={editor.looperPlayVolume ?? 0}
      unknown={editor.looperPlayVolume === null}
      min={0}
      max={100}
      {disabled}
      format={(v) => `last sent: ${v}`}
      onchange={(v, final) => final && editor.setLooperPlayVolume(v)}
    />
    <div class="line" role="group" aria-label="Looper placement">
      <span class="label">Placement</span>
      <button class="btn" aria-pressed={u.looper.placement === 'pre'} {disabled} onclick={() => editor.setLooperPlacement('pre')}>Pre (before the effects)…</button>
      <button class="btn" aria-pressed={u.looper.placement === 'post'} {disabled} onclick={() => editor.setLooperPlacement('post')}>Post (after the effects)…</button>
      <span class="muted" data-testid="looper-placement-state">{u.looper.placement === null ? 'nothing sent yet' : `last sent: ${u.looper.placement === 'pre' ? 'Pre' : 'Post'}`}</span>
    </div>
    <p class="muted small" data-testid="looper-placement-note">
      Changing Pre/Post empties the looper on the pedal: a loop in it is deleted. The record and play volume leave it alone.
    </p>
    <p class="muted small">
      Tried on a pedal from this editor, with its looper screen open: Record on an empty looper starts recording;
      Play ends the recording and plays the loop; Stop stops it; Delete empties a stopped looper. Open the looper
      screen first, and watch the pedal's display for what the looper is doing.
    </p>
  </section>

  <section aria-labelledby="t-drums">
    <h3 id="t-drums">Drum machine</h3>
    <div class="line">
      <button class="btn" {disabled} onclick={() => editor.setDrumEditor(true)}>Open the drum editor</button>
      <button class="btn" {disabled} onclick={() => editor.setDrumEditor(false)}>Close the drum editor</button>
      <span class="muted" data-testid="drum-editor-state">{sent(u.drums.editorOpen, 'open', 'close')}</span>
    </div>
    <div class="line">
      <button class="btn" {disabled} onclick={() => editor.setDrumPlaying(true)}>Play</button>
      <button class="btn" {disabled} onclick={() => editor.setDrumPlaying(false)}>Stop</button>
      <span class="muted" data-testid="drum-play-state">{sent(u.drums.playing, 'play', 'stop')}</span>
    </div>
    <div class="line">
      <label for="drum-rhythm">Metronome type</label>
      <select id="drum-rhythm" {disabled} value={u.drums.rhythm === null ? '' : String(u.drums.rhythm)} onchange={(e) => editor.setDrumRhythm(Number(e.currentTarget.value))}>
        {#if u.drums.rhythm === null}<option value="" disabled>not known</option>{/if}
        {#each DRUM_RHYTHMS as rhythm, i (i)}
          <option value={String(i)}>{rhythm}</option>
        {/each}
      </select>
      <span class="muted" data-testid="drum-rhythm-state">{u.drums.rhythm === null ? 'nothing sent yet' : `last sent: ${DRUM_RHYTHMS[u.drums.rhythm]}`}</span>
    </div>
    <SliderRow
      id="drum-volume"
      label="Drum volume"
      value={editor.drumVolume ?? 0}
      unknown={editor.drumVolume === null}
      min={0}
      max={100}
      {disabled}
      format={(v) => `last sent: ${v}`}
      onchange={(v, final) => final && editor.setDrumVolume(v)}
    />
    <p class="muted small" data-testid="drum-note">
      These ten metronome types are all the pedal has on firmware V1.0.5: its own Drum Type list holds the same
      ten and starts again after the last. The type and the volume work with the pedal's drum editor open or
      closed, and neither starts the drums. The drum tempo is the preset's tempo.
    </p>
    <p class="muted small" data-testid="drum-redraw-note">
      With its drum screen open, the pedal's display does not redraw when a type or volume arrives, nor when the
      drum editor is opened again from here: the new value shows there after you press DRUM on the pedal once
      around its items.
    </p>
    <p class="muted small" data-testid="unknown-note">
      A volume the editor has not sent yet is not known here: the pedal never reports it. Until you set one, there
      is no slider and no step button, so that nothing is sent that starts from a made-up number.
    </p>
  </section>
</Dialog>

<style>
  .unreported {
    background: var(--info-bg);
    color: var(--on-info);
    padding: 10px 14px;
    border-radius: 6px;
  }
  .line {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin: 8px 0;
  }
  .line label,
  .line .label {
    min-width: 9.5rem;
  }
  .unseen {
    background: var(--warn-bg);
    color: var(--on-warn);
    padding: 10px 14px;
    border-radius: 6px;
  }
  .line button[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .small {
    font-size: 0.88rem;
  }
</style>
