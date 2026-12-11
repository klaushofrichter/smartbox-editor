<script lang="ts">
  /**
   * Label, slider and ◀ value ▶ stepper. `onchange(value, final)`: final is false while the slider is being dragged
   * and true when it is released or a step button is used.
   *
   * With `unknown` the value is one the editor does not know (the pedal never reports it and nothing was sent yet).
   * A slider and step buttons would then start from a position the editor made up, and one step would send that
   * invented number plus one. So there is no slider and no stepper until a value was sent: a number field, empty,
   * and a Set button. The first value is the user's, typed in full.
   */
  let {
    id,
    label,
    value,
    min,
    max,
    step = 1,
    disabled = false,
    unknown = false,
    format = (v: number) => String(v),
    onchange,
  }: {
    id: string;
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    disabled?: boolean;
    unknown?: boolean;
    format?: (v: number) => string;
    onchange: (v: number, final: boolean) => void;
  } = $props();

  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const digits = $derived(String(step).includes('.') ? String(step).length - String(step).indexOf('.') - 1 : 0);
  const stepBy = (n: number) => onchange(Number(clamp(value + n * step).toFixed(digits)), true);
  /** While the value is unknown: what the user typed (a number field gives a number, or null while it is empty). */
  let typed = $state<number | null>(null);
  const typedOk = $derived(typeof typed === 'number' && Number.isFinite(typed) && typed >= min && typed <= max);
  function setTyped(e: Event) {
    e.preventDefault();
    if (typeof typed !== 'number' || !typedOk || disabled) return;
    onchange(Number(typed.toFixed(digits)), true);
    typed = null;
  }
</script>

{#if unknown}
  <form class="row unknown" onsubmit={setTyped}>
    <label for={id}>{label}</label>
    <span class="set">
      <input {id} type="number" {min} {max} {step} {disabled} bind:value={typed} placeholder="not known" aria-describedby="{id}-unknown" />
      <button type="submit" class="btn" disabled={disabled || !typedOk}>Set</button>
    </span>
    <span id="{id}-unknown" class="hint">Not known: type {min} to {max} and choose Set.</span>
  </form>
{:else}
<div class="row">
  <label for={id}>{label}</label>
  <input
    {id}
    type="range"
    {min}
    {max}
    {step}
    {value}
    {disabled}
    aria-valuetext={format(value)}
    style="--fill: {((clamp(value) - min) / (max - min || 1)) * 100}%"
    oninput={(e) => onchange(Number(e.currentTarget.value), false)}
    onchange={(e) => onchange(Number(e.currentTarget.value), true)}
  />
  <div class="stepper">
    <button aria-label="Decrease {label}" disabled={disabled || value <= min} onclick={() => stepBy(-1)}>◀</button>
    <output for={id}>{format(value)}</output>
    <button aria-label="Increase {label}" disabled={disabled || value >= max} onclick={() => stepBy(1)}>▶</button>
  </div>
</div>
{/if}

<style>
  .row {
    display: grid;
    grid-template-columns: 9.5rem 1fr 10rem;
    align-items: center;
    gap: 14px;
  }
  .set {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .set input {
    width: 8rem;
    font-size: 1rem;
  }
  .hint {
    color: var(--muted);
    font-size: 0.88rem;
  }
  .stepper {
    display: grid;
    grid-template-columns: 2.2rem 1fr 2.2rem;
    align-items: center;
  }
  .stepper button {
    background: none;
    border: none;
    min-height: 32px;
    border-radius: 4px;
  }
  .stepper button:hover:not(:disabled) {
    color: var(--accent);
  }
  output {
    text-align: center;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  input[type='range'] {
    appearance: none;
    width: 100%;
    height: 24px;
    background: transparent;
    cursor: pointer;
    margin: 0;
  }
  input[type='range']:disabled {
    cursor: default;
    opacity: 0.5;
  }
  input[type='range']::-webkit-slider-runnable-track {
    height: 6px;
    border-radius: 3px;
    background: linear-gradient(to right, var(--accent) var(--fill), var(--line) var(--fill));
  }
  input[type='range']::-moz-range-track {
    height: 6px;
    border-radius: 3px;
    background: linear-gradient(to right, var(--accent) var(--fill), var(--line) var(--fill));
  }
  input[type='range']::-webkit-slider-thumb {
    appearance: none;
    width: 20px;
    height: 20px;
    margin-top: -7px;
    border-radius: 50%;
    background: var(--thumb);
    border: 3px solid var(--accent);
  }
  input[type='range']::-moz-range-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--thumb);
    border: 3px solid var(--accent);
  }
  @media (max-width: 640px) {
    .row {
      grid-template-columns: 1fr;
      gap: 2px;
    }
  }
</style>
