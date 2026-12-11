<script lang="ts">
  // Which modules the pedal's two footswitches switch in stomp mode (SB-027). The assignment is part of the preset:
  // two sets of modules in the live sound, left and right. A button shows what the pedal holds, and moves when the
  // pedal's state arrives, not on the click; an assignment made on the pedal is reported and shows here at once.
  import { CLONE_MODULE, MODULES } from '../lib/protocol/index.js';
  import { editor } from '../lib/store.svelte';

  const SWITCHES = [
    { footswitch: 0, name: 'Left footswitch', side: 'left' },
    { footswitch: 1, name: 'Right footswitch', side: 'right' },
  ] as const;
  /** The nine modules; the Clone side of the AMP is not a module of its own here. */
  const modules = MODULES.slice(0, CLONE_MODULE).map((name, module) => ({ name, module }));
</script>

<section class="footswitches" aria-labelledby="fs-title" data-testid="footswitches">
  <h2 id="fs-title">Footswitches</h2>
  <div class="rows">
    {#each SWITCHES as { footswitch, name, side } (footswitch)}
      <div class="row" role="group" aria-label={name}>
        <span class="which" aria-hidden="true">{name}</span>
        <span class="mods">
          {#each modules as { name: mod, module } (module)}
            {@const on = editor.footswitchHas(footswitch, module)}
            {@const elsewhere = !on && editor.footswitchHas(1 - footswitch, module)}
            <button
              class="fs"
              class:on
              aria-pressed={on}
              aria-label="{mod} on the {side} footswitch"
              title={elsewhere ? `${mod} is on the other footswitch: remove it there first` : on ? `Remove ${mod} from the ${side} footswitch` : `Assign ${mod} to the ${side} footswitch`}
              disabled={!editor.ready || !editor.canAssignFootswitch(footswitch, module, !on)}
              onclick={() => editor.assignFootswitch(footswitch, module, !on)}
            >{mod}</button>
          {/each}
        </span>
      </div>
    {/each}
  </div>
  <p class="muted note">
    In stomp mode a footswitch switches the modules assigned to it. The assignment belongs to the preset: a change is
    live on the pedal and stored when you save. A module is offered for one footswitch at a time. The pedal does not
    say whether its footswitches are in stomp mode or in preset mode, and the editor cannot switch that.
  </p>
</section>

<style>
  .footswitches {
    background: var(--panel);
    border-radius: 6px;
    padding: 12px 20px 14px;
    margin-bottom: 14px;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 1.05rem;
    font-weight: 600;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .row {
    display: grid;
    grid-template-columns: 9.5rem 1fr;
    align-items: center;
    gap: 14px;
  }
  .mods {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .fs {
    min-width: 52px;
    min-height: 32px;
    padding: 2px 8px;
    background: var(--well);
    border: 2px solid var(--soft-line);
    border-radius: 5px;
    color: var(--text);
    font-weight: 600;
    font-size: 0.9rem;
  }
  .fs:hover:not(:disabled) {
    background: var(--hover);
  }
  .fs.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    opacity: 1;
  }
  .fs.on:hover:not(:disabled) {
    background: var(--accent);
    filter: brightness(1.08);
  }
  .note {
    font-size: 0.88rem;
    margin: 10px 0 0;
  }
  @media (max-width: 640px) {
    .row {
      grid-template-columns: 1fr;
      gap: 4px;
    }
  }
</style>
