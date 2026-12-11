<script lang="ts">
  // The activity log (every message to and from the pedal, decoded) and the self-test. For the first tests on a
  // real pedal this is the place to look: it shows what was sent, what came back and what was not understood.
  import { downloadText } from '../lib/files';
  import { APP_VERSION, editor } from '../lib/store.svelte';

  let list: HTMLDivElement | undefined = $state();
  const time = (ms: number) => `${Math.floor(ms / 1000)}.${String(Math.floor(ms % 1000)).padStart(3, '0')}`;
  const arrow = { out: '→', in: '←', note: '·' } as const;
  const said = { out: 'sent', in: 'received', note: 'note' } as const;

  $effect(() => {
    void editor.log.length;
    if (list) list.scrollTop = list.scrollHeight;
  });

  function saveLog() {
    const lines = editor.log.map((e) => `${time(e.at).padStart(9)} ${arrow[e.dir]} ${e.hex ? `${e.hex}  ` : ''}${e.text}`);
    downloadText('smartbox-editor-log.txt', `Smart Box Editor ${APP_VERSION}\n${navigator.userAgent}\n\n${lines.join('\n')}\n`, 'text/plain');
  }
</script>

<section class="activity" aria-labelledby="activity-title">
  <div class="row">
    <h2 id="activity-title">Activity</h2>
    <span>Device: {editor.deviceName || 'not connected'}</span>
    <span class="muted">Editor {APP_VERSION}</span>
    {#if editor.kind === 'simulated'}
      <span class="muted" data-testid="sim-refused">The simulated pedal refused {editor.simRefused} {editor.simRefused === 1 ? 'message' : 'messages'}</span>
    {/if}
    <span class="grow"></span>
    <button class="btn" disabled={!editor.ready} title="Reads the pedal's state twice and compares. Sends read requests only." onclick={() => editor.runSelfTest(false)}>Self-test: reads</button>
    <button class="btn" disabled={!editor.ready} title="Also changes the preset volume and the tempo by one step, reads them back and puts them back. Nothing is stored; the pedal marks the preset as changed." onclick={() => editor.runSelfTest(true)}>Self-test: reads and live writes</button>
    <button class="btn" disabled={editor.log.length === 0} onclick={saveLog}>Save log</button>
    <button class="btn" disabled={editor.log.length === 0} onclick={() => editor.clearLog()}>Clear log</button>
  </div>
  {#if editor.selfTest}
    <ul class="selftest" aria-label="Self-test results">
      {#if editor.selfTest.length === 0}<li>Running…</li>{/if}
      {#each editor.selfTest as r (r.name)}
        <li class={r.status}><strong>{r.status.toUpperCase()}</strong> {r.name}: {r.detail}</li>
      {/each}
    </ul>
  {/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="log" bind:this={list} role="log" aria-label="Messages between the editor and the pedal" tabindex="0">
    {#each editor.log as e (e.seq)}
      <div class="entry {e.dir}" class:warn={e.warn}>
        <span class="t">{time(e.at)}</span>
        <span class="d" aria-hidden="true">{arrow[e.dir]}</span><span class="sr-only">{said[e.dir]}</span>
        {#if e.hex}<code>{e.hex}</code>{/if}
        <span class="text">{e.text}</span>
      </div>
    {:else}
      <div class="entry note"><span class="text">Nothing yet. Messages appear here once a pedal is connected.</span></div>
    {/each}
  </div>
</section>

<style>
  .activity {
    margin: 0 24px 16px;
    background: var(--panel);
    border-radius: 6px;
    padding: 12px 16px;
  }
  .row {
    display: flex;
    gap: 10px 14px;
    align-items: center;
    flex-wrap: wrap;
  }
  h2 {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 600;
  }
  .grow {
    flex: 1;
  }
  .selftest {
    list-style: none;
    margin: 8px 0;
    padding: 0;
    font-size: 0.9rem;
  }
  .selftest .pass strong {
    color: var(--accent);
  }
  .selftest .fail strong {
    color: var(--danger);
  }
  .log {
    margin: 10px 0 0;
    padding: 6px 8px;
    height: 200px;
    overflow-y: auto;
    font-size: 0.8rem;
    background: var(--well);
    border-radius: 4px;
  }
  .entry {
    display: flex;
    gap: 8px;
    align-items: baseline;
    padding: 1px 0;
  }
  .t {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    min-width: 4.5rem;
    text-align: right;
  }
  .d {
    font-weight: 700;
  }
  .out .d,
  .out code {
    color: var(--accent);
  }
  code {
    font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
    overflow-wrap: anywhere;
  }
  .warn .text {
    color: var(--danger);
  }
  @media (max-width: 640px) {
    .activity {
      margin: 0 12px 12px;
    }
    .entry {
      flex-wrap: wrap;
    }
  }
</style>
