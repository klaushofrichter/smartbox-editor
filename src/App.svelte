<script lang="ts">
  import { onMount } from 'svelte';
  import AboutDialog, { firstInSession, termsAccepted } from './components/AboutDialog.svelte';
  import ActivityPanel from './components/ActivityPanel.svelte';
  import BackupDialog from './components/BackupDialog.svelte';
  import DesktopOnly, { isPhone } from './components/DesktopOnly.svelte';
  import Dialog from './components/Dialog.svelte';
  import DiffTable from './components/DiffTable.svelte';
  import FootswitchPanel from './components/FootswitchPanel.svelte';
  import ModulePanel from './components/ModulePanel.svelte';
  import QuestionDialog from './components/QuestionDialog.svelte';
  import RestoreDialog from './components/RestoreDialog.svelte';
  import SettingsPanel from './components/SettingsPanel.svelte';
  import SliderRow from './components/SliderRow.svelte';
  import ToolsPanel from './components/ToolsPanel.svelte';
  import { canMove, chainBlocks } from './lib/chain';
  import { midiSupport } from './lib/device';
  import type { DiffRow } from './lib/diff';
  import { HARDWARE_SUMMARY } from './lib/hardware';
  import { SILENCE_REMEDIES } from './lib/silence';
  import { CLONE_MODULE, MODULES, PRESET_COUNT, TEMPO_MAX, TEMPO_MIN, USER_PRESET_COUNT, presetLabel } from './lib/protocol/index.js';
  import { APP_VERSION, editor } from './lib/store.svelte';

  const support = midiSupport();
  const demoAsked = () => new URLSearchParams(location.search).has('demo');

  let showAbout = $state(!termsAccepted());
  /** Opened from the About button after the terms were accepted: a plain dialog. */
  let aboutAccepted = $state(false);
  let showSettings = $state(false);
  let showTools = $state(false);
  let showBackups = $state(false);
  let showActivity = $state(false);
  let changes = $state.raw<DiffRow[] | null>(null);
  /** The comparison was opened while it was not known whether the preset has unsaved changes. */
  let comparing = $state(false);
  /** On a phone, a notice instead of the editor, until "Show the demo". */
  let phone = $state(isPhone());
  let theme: 'light' | 'dark' = $state('dark');

  onMount(() => {
    const chosen = document.documentElement.dataset.theme;
    theme = chosen === 'light' || chosen === 'dark' ? chosen : matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    if (!phone) start();
  });

  /**
   * What the page does when it opens (and when the demo is left), as ge150pro-editor does: the demo if it was asked
   * for; else connect to the pedal when the browser already allows it and the pedal is there. With no pedal at the
   * start of a browser session, the About panel says what this is and what to do (the first-visit panel, when it
   * shows, counts as that).
   */
  async function start() {
    if (demoAsked()) return void editor.connect('simulated');
    const connected = support === 'ok' && (await editor.start());
    if (!connected && editor.status === 'idle' && firstInSession() && !showAbout) openAbout();
  }

  function toggleTheme() {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('smartbox-editor.theme', theme);
    } catch {
      // not remembered
    }
  }

  function openAbout() {
    aboutAccepted = termsAccepted();
    showAbout = true;
  }

  function setDemoAddress(on: boolean) {
    const url = new URL(location.href);
    if (on) url.searchParams.set('demo', '1');
    else url.searchParams.delete('demo');
    history.replaceState(null, '', url);
  }

  async function tryDemo() {
    phone = false;
    setDemoAddress(true);
    await editor.connect('simulated');
  }

  async function leave() {
    await editor.disconnect();
    setDemoAddress(false);
    await start();
  }

  async function review() {
    comparing = editor.dirty !== true;
    changes = (await editor.unsavedChanges()) ?? null;
  }

  /** "Back up first" in the copy dialog: nothing is copied, and the backups open. */
  function backUpFirst() {
    editor.question?.answer(null);
    showBackups = true;
  }

  let presetList: HTMLElement | undefined = $state();
  $effect(() => {
    void editor.current;
    presetList?.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  });

  const demo = $derived(editor.kind === 'simulated');
  const online = $derived(editor.status === 'ready' || editor.status === 'stopped');
  /** The editor shows a pedal: one that is connected, or what was read from one before it was unplugged. */
  const connected = $derived(online || editor.status === 'unplugged');
  const label = $derived(editor.current === null ? '' : presetLabel(editor.current));
  const name = $derived(editor.current === null ? '' : editor.presetName(editor.current));
  const blocks = $derived(editor.live ? chainBlocks(editor.live.chain) : null);
  /** The modules in signal order, without the Clone side of the AMP. */
  const chain = $derived(editor.live ? editor.live.chain.filter((m) => m !== CLONE_MODULE) : [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const effectName = (module: number) => {
    const source = module === 3 && editor.moduleOn(CLONE_MODULE) ? CLONE_MODULE : module;
    const id = editor.live?.effects[source];
    if (id === undefined) return '';
    return editor.index?.effect(source, id)?.name ?? `Effect ${id}`;
  };
  const presets = Array.from({ length: PRESET_COUNT }, (_, i) => i);
</script>

{#if phone}
  <DesktopOnly oncontinue={tryDemo} />
{:else}
<div class="app" data-sim-refused={demo ? editor.simRefused : undefined}>
  <header class="top">
    <h1 class="sr-only">Smart Box Editor</h1>
    <div class="box preset-nav">
      <button class="arrow" aria-label="Previous preset" disabled={!editor.ready} onclick={() => editor.step(-1)}>◀</button>
      <span class="pname" data-testid="current-preset">
        {#if editor.current === null}Smart Box{:else}<span class="plabel">{label}</span> {name}{#if editor.dirty}<span class="unsaved" title="Unsaved changes"> *</span><span class="sr-only"> (unsaved changes)</span>{/if}{/if}
      </span>
      <button class="arrow" aria-label="Next preset" disabled={!editor.ready} onclick={() => editor.step(1)}>▶</button>
    </div>
    <button class="box icon" title={editor.storable || !editor.ready ? 'Save the current sound to this preset on the pedal' : 'Factory presets cannot be saved to'} aria-label="Save preset" disabled={!editor.storable} onclick={() => editor.save()}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 4h13l3 3v13H4z" /><path d="M8 4v5h8V4M7 20v-6h10v6" /></svg>
    </button>
    <button class="box icon" title={editor.storable || !editor.ready ? 'Rename this preset on the pedal' : 'Factory presets cannot be renamed'} aria-label="Rename preset" disabled={!editor.storable} onclick={() => editor.rename()}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" /></svg>
    </button>

    <span class="grow"></span>
    {#if demo}
      <span class="chip" title="A simulated pedal with made-up presets; nothing is sent to a real pedal">Demo</span>
      <button class="btn" onclick={leave}>Leave the demo</button>
    {:else if editor.status === 'connecting'}
      <span class="muted" role="status">{editor.connectingNote || 'Connecting…'}</span>
    {:else if online}
      <span class="chip" title={editor.deviceName}>USB</span>
      <button class="btn" onclick={() => editor.disconnectByUser()}>Disconnect</button>
    {:else}
      <button class="btn" onclick={tryDemo}>Try the demo</button>
      {#if support === 'ok'}<button class="btn primary" onclick={() => editor.connect('usb')}>Connect device</button>{/if}
    {/if}
    <button class="box icon" aria-label="Tuner, looper and drums" title="Tuner, looper and drums" onclick={() => (showTools = true)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 12l4-5M8 20h8" /></svg>
    </button>
    <button class="box icon" aria-label="Backups" title="Backups" onclick={() => (showBackups = true)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M4 20h16" /></svg>
    </button>
    <button class="box icon" aria-label="Pedal settings" title="Pedal settings" onclick={() => (showSettings = true)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linejoin="round" d="M19.26 9.75 L21.80 10.01 L21.80 13.99 L19.26 14.25 L18.72 15.55 L20.33 17.53 L17.53 20.33 L15.55 18.72 L14.25 19.26 L13.99 21.80 L10.01 21.80 L9.75 19.26 L8.45 18.72 L6.47 20.33 L3.67 17.53 L5.28 15.55 L4.74 14.25 L2.20 13.99 L2.20 10.01 L4.74 9.75 L5.28 8.45 L3.67 6.47 L6.47 3.67 L8.45 5.28 L9.75 4.74 L10.01 2.20 L13.99 2.20 L14.25 4.74 L15.55 5.28 L17.53 3.67 L20.33 6.47 L18.72 8.45 Z" /><circle cx="12" cy="12" r="3" /></svg>
    </button>
    <button class="box icon" aria-label="Activity log and self-test" title="Activity log and self-test" aria-expanded={showActivity} onclick={() => (showActivity = !showActivity)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
    </button>
    <button class="box icon" aria-label="About, hardware status and terms of use" title="About, hardware status and terms of use" onclick={openAbout}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></svg>
    </button>
    <button class="box icon" aria-label={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'} onclick={toggleTheme}>
      {#if theme === 'dark'}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></svg>
      {:else}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
      {/if}
    </button>
  </header>

  <!-- Dialogs stack: a question opened from a panel lies on top of it, and the panel is still there afterwards. -->
  {#if showSettings}
    <SettingsPanel onclose={() => (showSettings = false)} />
  {/if}
  {#if showTools}
    <ToolsPanel onclose={() => (showTools = false)} />
  {/if}
  {#if showBackups}
    <BackupDialog onclose={() => (showBackups = false)} />
  {/if}
  {#if changes}
    <Dialog title={comparing ? 'Stored preset and current sound' : 'Unsaved changes'} outside onclose={() => (changes = null)}>
      {#if changes.length}
        <p>What differs between {label} as stored on the pedal and the sound now. Changes are live on the pedal but not stored until you save.</p>
        <DiffTable rows={changes} before="Stored" after="Now" caption="What differs between the stored preset and the current sound" />
      {:else}
        <p>The current sound equals {label} as stored on the pedal.</p>
      {/if}
      <p class="muted" data-testid="pedal-mark-note">
        This is the editor's comparison. The pedal's own mark (the * after the preset on its display) means that
        something was written since the preset was selected, not that it differs: the pedal may still show its *
        until the preset is selected again or saved.
      </p>
      {#if editor.storable}
        <div class="actions">
          <button class="btn primary" onclick={() => { changes = null; editor.save(); }}>Save…</button>
        </div>
      {/if}
    </Dialog>
  {/if}
  {#if editor.restoreJob}
    <RestoreDialog job={editor.restoreJob} />
  {/if}
  {#if editor.question && editor.question.kind !== 'restore'}
    {#key editor.question}
      <QuestionDialog question={editor.question} onbackup={backUpFirst} />
    {/key}
  {/if}
  {#if showAbout}
    <AboutDialog accepted={aboutAccepted} onconfirm={() => (showAbout = false)} />
  {/if}

  {#if editor.status === 'stopped'}
    <div class="banner-box calm" role="alert" data-testid="silent">
      <div>
        <strong>The pedal has stopped answering, so the editor has stopped sending.</strong>
        Nothing stored on the pedal is lost. Try these in order:
        <ol class="remedies">
          {#each SILENCE_REMEDIES as remedy (remedy.step)}
            <li><strong>{remedy.step}.</strong> {remedy.note}</li>
          {/each}
        </ol>
        <span class="muted-on">({editor.stopReason})</span>
      </div>
      <button class="btn" onclick={() => editor.reconnect()}>Reconnect</button>
    </div>
  {/if}
  {#if editor.status === 'unplugged'}
    <div class="banner-box calm" role="alert" data-testid="unplugged">
      <div>
        The pedal is not connected. The presets shown are from the last connection and may not match the pedal; nothing
        can be changed until it is connected again.
        {#if editor.returningSoon}The pedal is back: connecting again in a few seconds.{/if}
      </div>
      <button class="btn" onclick={() => editor.connect('usb')}>Connect device</button>
    </div>
  {/if}
  {#if editor.foreign}
    <div class="banner-box info" role="status">
      <div>
        <strong>Another program seems to be talking to the pedal.</strong> A message arrived that nothing this editor
        sent explains: an answer to a read it never asked for, or an acknowledgement without a write. It was ignored.
        Two editors on the same pedal confuse each other: close the other one. Details are in the activity log.
      </div>
      <button class="btn" onclick={() => (editor.foreign = false)}>OK</button>
    </div>
  {/if}
  {#if editor.notice}
    <div class="banner-box info" role="status" data-testid="notice">
      <div>{editor.notice}</div>
      <button class="btn" onclick={() => (editor.notice = '')}>OK</button>
    </div>
  {/if}
  {#if demo}
    <p class="demo-note">Demo: a simulated pedal with made-up presets{editor.catalogOrigin === 'demo' ? ' and effects' : ''}. Nothing is sent to a real pedal.</p>
  {/if}

  {#if showActivity}
    <ActivityPanel />
  {/if}

  <div class="body">
    <aside class="side">
      <nav class="list presets" aria-label="Presets" bind:this={presetList}>
        <h2>PRESET</h2>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="scroll" tabindex="0" role="group" aria-label="Preset list">
          {#each [0, USER_PRESET_COUNT] as first (first)}
            <h3>{first === 0 ? 'User presets' : 'Factory presets'}</h3>
            <ol>
              {#each presets.slice(first, first + USER_PRESET_COUNT) as i (i)}
                <li>
                  <button class="pick" class:active={i === editor.current} aria-current={i === editor.current ? 'true' : undefined} disabled={!editor.ready} onclick={() => editor.select(i)}>
                    <span class="plabel">{presetLabel(i)}</span> {editor.presetName(i)}{#if i === editor.current && editor.dirty}<span aria-hidden="true"> *</span><span class="sr-only"> (unsaved changes)</span>{/if}
                  </button>
                  <button class="copy" title="Copy {presetLabel(i)} onto a user preset on the pedal" disabled={!editor.ready} onclick={() => editor.copy(i)}>Copy <span class="sr-only">{presetLabel(i)} </span>to…</button>
                  {#if i < USER_PRESET_COUNT}
                    <button class="copy" title="Reset {presetLabel(i)} to the factory preset {presetLabel(i + USER_PRESET_COUNT)}" disabled={!editor.ready} onclick={() => editor.restore({ mode: 'factory', indexes: [i] })}>Reset<span class="sr-only">{' '}{presetLabel(i)} to factory…</span><span aria-hidden="true">…</span></button>
                  {/if}
                </li>
              {/each}
            </ol>
          {/each}
        </div>
      </nav>
    </aside>

    <main class="main">
      {#if !connected && editor.status !== 'connecting'}
        <section class="start" aria-labelledby="start-title">
          <h2 id="start-title">Connect the Smart Box</h2>
          {#if support === 'ok'}
            <ol>
              <li>Connect the pedal to this computer by USB and switch it on.</li>
              <li>Close other programs that use the pedal: only one editor at a time.</li>
              <li>Choose <strong>Connect device</strong> and allow MIDI devices when the browser asks. The page connects by itself afterwards.</li>
            </ol>
            <p class="muted">Connecting reads the current preset, the settings and the preset names. Nothing is changed until you change it.</p>
            <div class="start-actions">
              <button class="btn primary" onclick={() => editor.connect('usb')}>Connect device</button>
              <button class="btn" onclick={tryDemo}>Try the demo</button>
            </div>
          {:else}
            <p class="unsupported" data-testid="unsupported">
              <strong>This browser cannot connect to the pedal.</strong>
              {#if support === 'other-browser'}
                Talking to the pedal needs WebMIDI with System Exclusive, which has been tried in Chrome and Edge only.
              {:else}
                Talking to the pedal needs WebMIDI with System Exclusive, which this browser does not have.
              {/if}
              Open this page in <strong>Chrome or Edge on a computer</strong> to use a pedal. The demo works here.
            </p>
            <div class="start-actions">
              <button class="btn primary" onclick={tryDemo}>Try the demo</button>
            </div>
          {/if}
          <p class="muted small">Hardware status: {HARDWARE_SUMMARY}</p>
        </section>
      {:else}
        <p class="banner" data-testid="banner">
          {#if editor.status === 'connecting'}
            {editor.connectingNote || 'Reading the pedal…'}
          {:else if editor.dirty}
            Changes are live on the pedal. Use the save button to store them.
          {:else if editor.current !== null}
            {label} · {name}
          {/if}
          {#if editor.ready && editor.current !== null && editor.dirty !== false}
            <!-- with unsaved changes: review them. Not known (the pedal has not said, as right after connecting): compare. Known to have none: nothing to show -->
            <button class="btn review" onclick={review}>{editor.dirty ? 'Review unsaved changes' : 'Compare with the stored preset'}</button>
          {/if}
        </p>

        <nav class="chain" aria-label="Signal chain">
          <ol>
            {#each chain as module (module)}
              {@const on = editor.moduleOn(module)}
              <li class="step">
                <button class="mod" class:on class:selected={editor.selectedModule === module} aria-pressed={editor.selectedModule === module} onclick={() => (editor.selectedModule = module)}>
                  <span class="mname">{MODULES[module]}</span>
                  <span class="mstate">{on ? 'On' : 'Off'}</span>
                  <span class="meffect">{effectName(module)}</span>
                </button>
                <span class="moves">
                  <button aria-label="Move {MODULES[module]} towards the input" title="Towards the input" disabled={!editor.ready || !editor.live || !canMove(editor.live.chain, module, -1)} onclick={() => editor.moveModule(module, -1)}>◀</button>
                  <button aria-label="Move {MODULES[module]} towards the output" title="Towards the output" disabled={!editor.ready || !editor.live || !canMove(editor.live.chain, module, 1)} onclick={() => editor.moveModule(module, 1)}>▶</button>
                </span>
              </li>
            {/each}
          </ol>
        </nav>
        <p class="muted chain-note">
          {#if editor.live && !blocks}
            The pedal's chain order is not one this editor can change.
          {:else}
            The signal runs from left to right. DRV, AMP, IR and EQ stay together and move as one block.
          {/if}
        </p>

        <section class="preset-values" aria-label="Preset volume and tempo">
          <SliderRow id="preset-volume" label="Preset volume" value={editor.volume} min={0} max={100} disabled={!editor.ready} onchange={(v, final) => editor.setVolume(v, final)} />
          <div class="tempo">
            <SliderRow id="preset-tempo" label="Tempo" value={editor.tempo} min={TEMPO_MIN} max={TEMPO_MAX} disabled={!editor.ready} format={(v) => `${v} BPM`} onchange={(v, final) => editor.setTempo(v, final)} />
            <button class="btn" disabled={!editor.ready} title="Tap twice or more: the pedal works out the tempo and reports it" onclick={() => editor.tap()}>Tap</button>
          </div>
        </section>

        {#if editor.live}
          <FootswitchPanel />
          <ModulePanel module={editor.selectedModule} />
        {/if}
        {#if editor.kind === 'usb' && !editor.catalog}
          <p class="muted small">No effect catalogue could be loaded: effects and parameters are shown as numbers and cannot be changed. See About → Effect catalogue.</p>
        {/if}
      {/if}
    </main>
  </div>

  <footer class="foot">
    <span>Unofficial: not affiliated with or endorsed by SONICAKE.</span>
    <span>Version {APP_VERSION}</span>
    <a href="./terms.html">Terms of use</a>
  </footer>
</div>
{/if}

<style>
  .app {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    background: var(--bg);
  }
  .top {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 24px;
    flex-wrap: wrap;
  }
  .box {
    background: var(--well);
    border-radius: 4px;
    border: none;
    height: 52px;
    display: flex;
    align-items: center;
  }
  .preset-nav {
    width: min(440px, 100%);
    justify-content: space-between;
    padding: 0 6px;
  }
  .pname {
    font-size: 1.5rem;
    font-weight: 600;
    flex: 1;
    text-align: center;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .plabel {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    font-weight: 500;
  }
  .unsaved {
    color: var(--accent);
  }
  .arrow {
    background: none;
    border: none;
    font-size: 1.2rem;
    min-width: 40px;
    min-height: 40px;
    border-radius: 4px;
  }
  .icon {
    width: 52px;
    justify-content: center;
    color: var(--text);
  }
  .icon:hover:not(:disabled),
  .arrow:hover:not(:disabled) {
    background: var(--hover);
  }
  .icon svg {
    width: 28px;
    height: 28px;
  }
  .grow {
    flex: 1;
  }
  .chip {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 6px 12px;
    font-weight: 600;
  }
  .banner-box {
    display: flex;
    align-items: center;
    gap: 20px;
    margin: 0 24px 12px;
    padding: 12px 18px;
    border-radius: 6px;
  }
  .banner-box > div {
    flex: 1;
  }
  .banner-box.calm {
    background: var(--warn-bg);
    color: var(--on-warn);
  }
  .banner-box.info {
    background: var(--info-bg);
    color: var(--on-info);
  }
  .banner-box .btn {
    background: transparent;
    color: inherit;
    border-color: currentColor;
    font-weight: 600;
  }
  .muted-on {
    font-size: 0.9rem;
  }
  .remedies {
    margin: 6px 0;
    padding-left: 1.4rem;
    line-height: 1.5;
  }
  .demo-note {
    margin: 0 24px 10px;
    color: var(--muted);
  }
  .body {
    display: grid;
    grid-template-columns: minmax(220px, 340px) 1fr;
    gap: 24px;
    padding: 0 24px 16px;
    flex: 1;
    min-height: 0;
  }
  .side {
    min-height: 0;
  }
  .list {
    background: var(--well);
    display: flex;
    flex-direction: column;
    border-radius: 4px;
    height: calc(100vh - 150px);
    min-height: 320px;
    position: sticky;
    top: 12px;
  }
  .list h2 {
    margin: 0;
    background: var(--panel);
    font-size: 1.2rem;
    font-weight: 500;
    padding: 8px 20px;
    border-radius: 4px 4px 0 0;
  }
  .list h3 {
    margin: 8px 8px 2px;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .scroll {
    overflow-y: auto;
    flex: 1;
    padding: 0 6px 6px;
  }
  .list ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .list li .copy {
    flex: none;
    background: none;
    border: 1px solid var(--soft-line);
    border-radius: 3px;
    color: var(--muted);
    font-size: 0.78rem;
    padding: 2px 6px;
    min-height: 28px;
    white-space: nowrap;
  }
  .list li .copy:hover:not(:disabled) {
    background: var(--hover);
    color: var(--text);
  }
  .list li .pick {
    display: block;
    flex: 1;
    min-width: 0;
    text-align: left;
    background: none;
    border: none;
    padding: 6px 8px;
    font-size: 1.05rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    border-radius: 3px;
  }
  .list li .pick:hover:not(:disabled) {
    background: var(--hover);
  }
  .list li .pick.active {
    background: var(--accent);
    color: var(--on-accent);
    opacity: 1;
  }
  .list li .pick.active .plabel {
    color: inherit;
  }
  .main {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .start {
    background: var(--panel);
    border-radius: 6px;
    padding: 24px 28px;
    max-width: 760px;
  }
  .start h2 {
    margin: 0 0 10px;
    font-weight: 500;
    font-size: 1.5rem;
  }
  .start ol {
    padding-left: 1.3rem;
    line-height: 1.6;
  }
  .start-actions {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    margin: 16px 0;
  }
  .unsupported {
    background: var(--warn-bg);
    color: var(--on-warn);
    padding: 12px 16px;
    border-radius: 6px;
  }
  .small {
    font-size: 0.9rem;
  }
  .banner {
    text-align: center;
    font-size: 1.1rem;
    margin: 0 0 14px;
    min-height: 2.4em;
  }
  .review {
    margin-left: 12px;
    padding: 2px 10px;
    min-height: 30px;
    font-size: 0.85rem;
  }
  .chain {
    overflow-x: auto;
    padding: 4px 2px 6px;
  }
  .chain ol {
    list-style: none;
    display: flex;
    gap: 10px;
    justify-content: center;
    margin: 0;
    padding: 0;
    min-width: max-content;
  }
  .step {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }
  .mod {
    width: 104px;
    height: 104px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    background: var(--tab);
    border: 3px solid var(--soft-line);
    border-radius: 8px;
    color: var(--muted);
    box-shadow: 0 2px 6px var(--shadow);
    padding: 4px;
  }
  .mname {
    font-weight: 700;
    font-size: 1.1rem;
  }
  .mstate {
    font-size: 0.8rem;
  }
  .meffect {
    font-size: 0.78rem;
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .mod.on .mname,
  .mod.on .mstate {
    color: var(--accent);
  }
  .mod.selected {
    border-color: var(--accent);
  }
  .moves {
    display: flex;
    gap: 4px;
  }
  .moves button {
    background: none;
    border: 1px solid var(--soft-line);
    border-radius: 4px;
    min-width: 32px;
    min-height: 28px;
    font-size: 0.8rem;
  }
  .moves button:hover:not(:disabled) {
    background: var(--hover);
  }
  .chain-note {
    text-align: center;
    font-size: 0.88rem;
    margin: 2px 0 12px;
  }
  .preset-values {
    background: var(--panel);
    border-radius: 6px;
    padding: 14px 20px;
    margin-bottom: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .tempo {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 14px;
    align-items: center;
  }
  .foot {
    display: flex;
    gap: 8px 24px;
    flex-wrap: wrap;
    padding: 10px 24px 16px;
    color: var(--muted);
    font-size: 0.88rem;
  }
  .foot a {
    padding: 6px 0;
    margin: -6px 0;
  }
  @media (max-width: 1000px) {
    .body {
      grid-template-columns: 1fr;
    }
    .list {
      position: static;
      height: 260px;
      min-height: 0;
    }
    .chain ol {
      justify-content: flex-start;
    }
  }
  @media (max-width: 640px) {
    .top {
      padding: 10px 12px;
      gap: 8px;
    }
    .box {
      height: 44px;
    }
    .icon {
      width: 44px;
    }
    .pname {
      font-size: 1.15rem;
    }
    .body {
      padding: 0 12px 12px;
      gap: 14px;
    }
    .banner-box,
    .demo-note {
      margin-left: 12px;
      margin-right: 12px;
    }
    .banner-box {
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
    }
    .start {
      padding: 16px;
    }
    .mod {
      width: 88px;
      height: 92px;
    }
    .tempo {
      grid-template-columns: 1fr;
    }
    .foot {
      padding: 10px 12px 16px;
    }
  }
</style>
