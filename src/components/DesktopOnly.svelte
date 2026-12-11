<script lang="ts" module>
  /**
   * A phone: touch is the only pointer (no mouse or trackpad) and the screen is small. Narrow desktop windows and
   * tablets are not phones. The editor needs USB from a computer; the demo works on a phone too.
   */
  export function isPhone(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    const touchOnly = matchMedia('(hover: none) and (pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    return touchOnly && Math.min(screen.width, screen.height) < 600;
  }
</script>

<script lang="ts">
  import { REPO } from '../lib/links';

  let { oncontinue }: { oncontinue: () => void } = $props();
</script>

<main class="desktop-only" aria-labelledby="desktop-only-title">
  <h1 id="desktop-only-title">Smart Box Editor</h1>
  <p class="lead">Made for a computer</p>
  <p>
    This editor talks to the SONICAKE Smart Box over USB, which needs <strong>Chrome or Edge on a computer</strong>
    (Windows, macOS or Linux) with the pedal connected by cable. A phone cannot connect to the pedal from this page.
  </p>
  <p>Open this page on your computer:<span class="url">klaushofrichter.github.io/<wbr />smartbox-editor</span></p>
  <p>You can still look around here: the demo runs a simulated pedal with made-up presets.</p>
  <button class="btn primary" onclick={oncontinue}>Show the demo</button>
  <p class="links">
    <a href={REPO} target="_blank" rel="noopener">About and source code</a>
    · <a href="./terms.html">Terms of use</a>
  </p>
  <p class="muted">Unofficial: not affiliated with or endorsed by SONICAKE.</p>
</main>

<style>
  .desktop-only {
    max-width: 520px;
    margin: 0 auto;
    padding: 40px 24px;
    line-height: 1.5;
  }
  h1 {
    font-weight: 500;
    font-size: 1.6rem;
    margin: 0;
  }
  .lead {
    color: var(--accent);
    font-size: 1.3rem;
    font-weight: 600;
    margin: 4px 0 18px;
  }
  .url {
    display: block;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .links {
    margin-top: 22px;
  }
  .links a {
    display: inline-block;
    padding: 12px 0;
  }
</style>
