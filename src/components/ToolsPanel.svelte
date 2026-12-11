<script lang="ts">
  // Tuner, looper screen and drum machine. They are switched with MIDI control changes, which the pedal neither
  // acknowledges nor reports: what is shown here is what this editor last sent, not what the pedal is doing.
  import { DRUM_RHYTHMS } from '../lib/protocol/index.js';
  import { editor } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';
  import SliderRow from './SliderRow.svelte';

  let { onclose }: { onclose: () => void } = $props();
  const u = $derived(editor.unreported);
  const disabled = $derived(!editor.ready);
  const sent = (state: boolean | null, on: string, off: string) => (state === null ? 'nothing sent yet' : `last sent: ${state ? on : off}`);
  const editorOpen = $derived(u.drums.editorOpen === true);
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
    <h3 id="t-looper">Looper screen</h3>
    <div class="line">
      <button class="btn" {disabled} onclick={() => editor.setLooperScreen(true)}>Open the looper screen</button>
      <button class="btn" {disabled} onclick={() => editor.setLooperScreen(false)}>Close the looper screen</button>
      <span class="muted" data-testid="looper-state">{sent(u.looperOpen, 'open', 'close')}</span>
    </div>
    <p class="muted small">Recording and playback are done with the footswitches; this editor does not send looper transport commands.</p>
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
      <label for="drum-rhythm">Rhythm</label>
      <select id="drum-rhythm" disabled={disabled || !editorOpen} value={u.drums.rhythm === null ? '' : String(u.drums.rhythm)} onchange={(e) => editor.setDrumRhythm(Number(e.currentTarget.value))}>
        {#if u.drums.rhythm === null}<option value="" disabled>not known</option>{/if}
        {#each DRUM_RHYTHMS as rhythm, i (i)}
          <option value={String(i)}>{rhythm}</option>
        {/each}
      </select>
    </div>
    <SliderRow
      id="drum-volume"
      label="Drum volume"
      value={editor.drumVolume ?? 50}
      min={0}
      max={100}
      disabled={disabled || !editorOpen}
      format={(v) => (editor.drumVolume === null ? 'not known' : String(v))}
      onchange={(v, final) => final && editor.setDrumVolume(v)}
    />
    <p class="muted small">
      Rhythm and volume were tried on the pedal with its drum editor open, so they are offered once this editor has
      opened it. The drum tempo is the preset's tempo.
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
  .line label {
    min-width: 9.5rem;
  }
  .small {
    font-size: 0.88rem;
  }
</style>
