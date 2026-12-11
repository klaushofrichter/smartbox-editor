<script lang="ts">
  let {
    checked,
    label,
    disabled = false,
    onchange,
  }: { checked: boolean; label: string; disabled?: boolean; onchange?: (v: boolean) => void } = $props();
</script>

<label class="toggle" class:disabled title={label}>
  <input
    type="checkbox"
    role="switch"
    {checked}
    {disabled}
    onchange={(e) => {
      const want = e.currentTarget.checked;
      // the switch shows what the pedal says: it moves when the pedal's state arrives, not on the click
      e.currentTarget.checked = checked;
      onchange?.(want);
    }}
  />
  <span class="track" aria-hidden="true"></span>
  <span class="sr-only">{label}</span>
</label>

<style>
  .toggle {
    position: relative;
    display: inline-block;
    width: 54px;
    height: 28px;
    cursor: pointer;
    flex: none;
  }
  .toggle.disabled {
    cursor: default;
    opacity: 0.45;
  }
  input {
    position: absolute;
    inset: 0;
    opacity: 0;
    margin: 0;
    width: 100%;
    height: 100%;
    cursor: inherit;
  }
  .track {
    position: absolute;
    inset: 0;
    background: var(--well);
    border: 1px solid var(--line);
    border-radius: 14px;
    transition: background 0.15s;
    pointer-events: none;
  }
  .track::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--line);
    transition: transform 0.15s;
  }
  input:checked + .track {
    background: var(--accent);
    border-color: var(--accent);
  }
  input:checked + .track::after {
    transform: translateX(26px);
    background: var(--on-accent);
  }
  input:focus-visible + .track {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
