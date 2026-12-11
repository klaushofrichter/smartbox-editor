<script lang="ts">
  /**
   * Label, slider and ◀ value ▶ stepper. `onchange(value, final)`: final is false while the slider is being dragged
   * and true when it is released or a step button is used.
   */
  let {
    id,
    label,
    value,
    min,
    max,
    step = 1,
    disabled = false,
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
    format?: (v: number) => string;
    onchange: (v: number, final: boolean) => void;
  } = $props();

  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const digits = $derived(String(step).includes('.') ? String(step).length - String(step).indexOf('.') - 1 : 0);
  const stepBy = (n: number) => onchange(Number(clamp(value + n * step).toFixed(digits)), true);
</script>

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

<style>
  .row {
    display: grid;
    grid-template-columns: 9.5rem 1fr 10rem;
    align-items: center;
    gap: 14px;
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
