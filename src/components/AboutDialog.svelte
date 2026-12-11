<script lang="ts" module>
  // Shown on the first visit, and again after the terms of use change; then closed only by accepting them. The
  // accepted terms version is remembered in this browser (localStorage); when storage is not available (some
  // private windows) the panel simply shows again next time. Opened from the About button, it closes like any dialog.
  // Once the terms are accepted it also opens at the start of a browser session in which no pedal is connected, as
  // ge150pro-editor's does (App.svelte, start).
  import { ACCEPTED_KEY, INFO_SHOWN_KEY, TERMS_VERSION } from '../lib/terms';

  export function termsAccepted(): boolean {
    try {
      return localStorage.getItem(ACCEPTED_KEY) === TERMS_VERSION;
    } catch {
      return false;
    }
  }

  /** True the first time it is asked in a browser session (a new tab or window), then false. */
  export function firstInSession(): boolean {
    try {
      if (sessionStorage.getItem(INFO_SHOWN_KEY)) return false;
      sessionStorage.setItem(INFO_SHOWN_KEY, '1');
    } catch {
      // no storage: shown on every load
    }
    return true;
  }

  function remember() {
    try {
      localStorage.setItem(ACCEPTED_KEY, TERMS_VERSION);
    } catch {
      // not remembered: shown again next time
    }
  }
</script>

<script lang="ts">
  import { catalogCounts, loadShipped, loadUserCatalog, type CatalogFile, type Shipped } from '../lib/catalog';
  import { errorText } from '../lib/files';
  import { HARDWARE_STATUS, HARDWARE_SUMMARY, STATUS_LABEL } from '../lib/hardware';
  import { LICENSE_URL, NOTICES_URL, REPO, SONICMASTER } from '../lib/links';
  import { APP_VERSION, editor } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';

  /** `accepted`: opened again from the About button, so it can simply be closed. */
  let { onconfirm, accepted = false }: { onconfirm: () => void; accepted?: boolean } = $props();

  let userCatalog = $state.raw<CatalogFile | null>(loadUserCatalog());
  let catalogMessage = $state('');
  let catalogProblem = $state('');
  /** The catalogue shipped with the app: loaded when this panel shows its catalogue section, not with the page. */
  let shippedFile = $state.raw<Shipped | null>(null);
  $effect(() => {
    if (accepted) void loadShipped().then((file) => (shippedFile = file));
  });
  const shipped = $derived(shippedFile?.catalog ?? null);
  /** The catalogue a real pedal would get now. */
  const real = $derived(userCatalog ?? shipped);
  /** Where the shipped catalogue's facts come from, as the file itself records it. */
  const sonicmaster = $derived(shipped?.sources?.sonicmaster as { project?: string; url?: string; licence?: string; copyright?: string; commit?: string } | undefined);
  const measured = $derived(shipped?.sources?.['verified-on-pedal'] as { firmware?: string; date?: string } | undefined);
  /** The licence text between the code fences of THIRD-PARTY-NOTICES.md. */
  const licenceText = $derived(/```\n([\s\S]*?)```/.exec(shippedFile?.notices ?? '')?.[1].trim() ?? '');
  const approved = $derived(shipped?.sources?.['vendor-name-approved'] as { parameters?: number; syncLinks?: number } | undefined);
  const counts = (c: CatalogFile) => {
    const n = catalogCounts(c);
    return `${n.effects} effects, ${n.params} parameters`;
  };

  function confirm() {
    remember();
    onconfirm();
  }

  async function openCatalog(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    catalogMessage = catalogProblem = '';
    try {
      userCatalog = await editor.loadCatalogFile(await file.text());
      catalogMessage = `${file.name} is kept in this browser (${counts(userCatalog)}) and is in use now${inUse()}.`;
    } catch (err) {
      catalogProblem = `${file.name} was not accepted: ${errorText(err)}`;
    }
  }

  async function removeCatalog() {
    await editor.removeCatalogFile();
    userCatalog = null;
    catalogProblem = '';
    catalogMessage = `The catalogue file was removed from this browser${editor.kind ? `; the editor uses ${editor.catalog ? 'the catalogue shipped with the app' : 'no catalogue'} now${inUse()}` : ''}.`;
  }

  /** What a change of the catalogue did to what is on the screen. */
  const inUse = () => (editor.kind === 'usb' ? ', also for the pedal that is connected: nothing was sent to it' : editor.kind === 'simulated' ? '; the demo was started anew with it' : '');
</script>

<!-- closes on a click outside (SB-040): nothing here is staged; a catalogue file is used the moment it is chosen -->
<Dialog title="Smart Box Editor" mustAnswer={!accepted} outside onclose={onconfirm}>
  <p id="about-what">
    An unofficial editor for the SONICAKE Smart Box (QME-20) guitar pedal that runs in this browser tab. It talks to
    the pedal over USB (Chrome or Edge on a computer): presets, the nine effect modules, the signal chain, volume and
    tempo, the pedal's settings, and backups to a file. Nothing is sent anywhere else.
  </p>

  <section>
    <h3>Hardware status</h3>
    <p class="status-line" data-testid="hardware-summary">{HARDWARE_SUMMARY}</p>
    {#if accepted}
      <table class="diff status">
        <caption class="sr-only">What is verified on a pedal and what only against the simulated pedal</caption>
        <thead><tr><th scope="col">What</th><th scope="col">Status</th><th scope="col">How</th></tr></thead>
        <tbody>
          {#each HARDWARE_STATUS as row (row.what)}
            <tr><td>{row.what}</td><td class="st {row.status}">{STATUS_LABEL[row.status]}</td><td>{row.note}</td></tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </section>

  <section>
    <h3>Before you change anything</h3>
    <p>
      Close other programs that use the pedal (two editors at once confuse each other). Open <strong>Backups</strong>
      and choose <strong>Back up the pedal now</strong>. Changes to effects are live on the pedal but not stored; saving a
      preset, renaming it, copying onto it and writing settings replace what is stored, and the editor asks before each
      of them.
    </p>
  </section>

  <section>
    <h3>Use at your own risk</h3>
    <p>
      This is not a SONICAKE product and is not affiliated with or endorsed by SONICAKE. How the pedal is talked to was
      worked out from public sources and from tests on one pedal (firmware V1.0.5); it may not work with other firmware
      versions. The editor never sends a factory reset or a firmware update, and it comes without any warranty or
      guarantee (<a href={LICENSE_URL} target="_blank" rel="noopener">MIT license</a>).
    </p>
    <p>
      Using this app means you agree to its <a href="./terms.html" target="_blank" rel="noopener">terms of use</a>: at your
      own risk, without warranty, liability or support; your data stays in your browser.
    </p>
  </section>

  {#if accepted}
    <section>
      <h3>Effect catalogue</h3>
      <p>
        Which effects a module offers, and the name and range of each parameter, comes from a catalogue.
        {#if userCatalog}
          This browser uses <strong>your catalogue file</strong> ({counts(userCatalog)}) instead of the one shipped with
          the app, for a pedal and for the demo.
        {:else if shipped}
          This app ships <strong>a catalogue of the Smart Box's effects</strong> ({counts(shipped)}), used for a pedal
          and for the demo.
        {:else if shippedFile}
          <strong>No catalogue is loaded:</strong> effects and parameters are then shown as numbers and cannot be
          changed, while switches, chain, volume, tempo, presets and backups work.
        {:else}
          Loading the catalogue…
        {/if}
      </p>
      {#if shipped && sonicmaster}
        <div class="attribution" data-testid="catalog-attribution">
          <p><strong>Where the shipped catalogue comes from</strong></p>
          <ul>
            <li>
              Effect names, parameter names, ranges, steps, kinds and Sync links:
              <a href={sonicmaster.url ?? SONICMASTER} target="_blank" rel="noopener">{sonicmaster.project ?? 'SonicMaster'}</a>,
              {sonicmaster.licence ?? 'MIT'} licence, {sonicmaster.copyright}{sonicmaster.commit ? ` (its data files at commit ${sonicmaster.commit.slice(0, 7)})` : ''}.
            </li>
            <li>
              Measured on a pedal by this project{measured?.firmware ? ` (firmware ${measured.firmware})` : ''}: the
              parameter defaults, three effect numbers, two delay effects, the ranges the pedal accepts, the order of the
              delay menu and the note values.
            </li>
            {#if approved?.parameters}
              <li>
                The names of {approved.parameters} parameters that SonicMaster does not list{approved.syncLinks ? `, and ${approved.syncLinks} Sync links,` : ''}
                are the pedal's own names for them, used with approval.
              </li>
            {/if}
          </ul>
          <details>
            <summary>SonicMaster's copyright notice and licence</summary>
            <pre class="licence">{licenceText}</pre>
          </details>
          <p class="muted"><a href={NOTICES_URL} target="_blank" rel="noopener">Third-party notices</a> in the source repository.</p>
        </div>
      {/if}
      {#if userCatalog?.attribution}
        <div class="attribution" data-testid="user-catalog-attribution">
          <p>{userCatalog.attribution.text}</p>
          {#if userCatalog.attribution.sources?.length}
            <ul>
              {#each userCatalog.attribution.sources as source (source.name)}
                <li>{#if source.url}<a href={source.url} target="_blank" rel="noopener">{source.name}</a>{:else}{source.name}{/if}{source.license ? ` (${source.license})` : ''}</li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
      {#if shippedFile?.problem}<p class="problem" role="alert">{shippedFile.problem}</p>{/if}
      <div class="line">
        <label class="btn">
          Load a catalogue file…
          <input type="file" accept=".json,application/json" class="sr-only" onchange={openCatalog} />
        </label>
        {#if userCatalog}<button class="btn" onclick={removeCatalog}>Remove my catalogue file</button>{/if}
      </div>
      {#if catalogMessage}<p role="status">{catalogMessage}</p>{/if}
      {#if catalogProblem}<p class="problem" role="alert">{catalogProblem}</p>{/if}
    </section>

    <section>
      <h3>Thanks</h3>
      <p>
        The protocol library builds on what the open-source editor
        <a href={SONICMASTER} target="_blank" rel="noopener">SonicMaster</a> (MIT license) published about the pedal's
        messages: the framing, the ranges of the settings and the names of the footswitch and expression targets.
      </p>
    </section>
  {/if}

  <p class="muted version">
    Version <span data-testid="app-version">{APP_VERSION}</span> · Source code:
    <a href={REPO} target="_blank" rel="noopener">github.com/klaushofrichter/smartbox-editor</a>
  </p>

  {#if !accepted}
    <div class="actions">
      <button class="btn primary" onclick={confirm}>I understand, continue</button>
    </div>
  {/if}
</Dialog>

<style>
  .status-line {
    background: var(--info-bg);
    color: var(--on-info);
    padding: 10px 14px;
    border-radius: 6px;
  }
  .status {
    margin-top: 10px;
  }
  .st {
    white-space: nowrap;
    font-weight: 600;
  }
  .st.pedal {
    color: var(--accent);
  }
  .attribution {
    border-left: 3px solid var(--accent);
    padding: 2px 12px;
    margin: 8px 0;
  }
  .licence {
    white-space: pre-wrap;
    font-size: 0.82rem;
    margin: 8px 0 0;
  }
  .attribution summary {
    cursor: pointer;
    padding: 6px 0;
  }
  .attribution ul {
    margin: 4px 0;
    padding-left: 1.2rem;
  }
  .line {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    align-items: center;
    margin: 10px 0;
  }
  label.btn {
    cursor: pointer;
  }
  label.btn:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .problem {
    color: var(--danger);
  }
  .version {
    font-size: 0.9rem;
    margin-top: 14px;
  }
  @media (max-width: 640px) {
    .status td:nth-child(3),
    .status th:nth-child(3) {
      display: none;
    }
  }
</style>
