<script lang="ts" module>
  // Shown on the first visit, and again after the terms of use change; then closed only by accepting them. The
  // accepted terms version is remembered in this browser (localStorage); when storage is not available (some
  // private windows) the panel simply shows again next time. Opened from the About button, it closes like any dialog.
  import { ACCEPTED_KEY, TERMS_VERSION } from '../lib/terms';

  export function termsAccepted(): boolean {
    try {
      return localStorage.getItem(ACCEPTED_KEY) === TERMS_VERSION;
    } catch {
      return false;
    }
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
  import { PUBLIC_CATALOG, catalogCounts, loadUserCatalog, type CatalogFile } from '../lib/catalog';
  import { errorText } from '../lib/files';
  import { HARDWARE_STATUS, HARDWARE_SUMMARY, STATUS_LABEL } from '../lib/hardware';
  import { LICENSE_URL, REPO, SONICMASTER } from '../lib/links';
  import { APP_VERSION, editor } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';

  /** `accepted`: opened again from the About button, so it can simply be closed. */
  let { onconfirm, accepted = false }: { onconfirm: () => void; accepted?: boolean } = $props();

  let userCatalog = $state.raw<CatalogFile | null>(loadUserCatalog());
  let catalogMessage = $state('');
  let catalogProblem = $state('');
  const shipped = PUBLIC_CATALOG.catalog;
  /** The catalogue a real pedal would get now. */
  const real = $derived(userCatalog ?? shipped);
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
      userCatalog = editor.loadCatalogFile(await file.text());
      catalogMessage = `${file.name} is kept in this browser (${counts(userCatalog)}). It is used from the next connection on.`;
    } catch (err) {
      catalogProblem = `${file.name} was not accepted: ${errorText(err)}`;
    }
  }

  function removeCatalog() {
    editor.removeCatalogFile();
    userCatalog = null;
    catalogProblem = '';
    catalogMessage = 'The catalogue file was removed from this browser.';
  }
</script>

<Dialog title="Smart Box Editor" mustAnswer={!accepted} onclose={onconfirm}>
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
      preset, renaming it and writing settings replace what is stored, and the editor asks before each of them.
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
        Which effects a module offers and the range of each parameter comes from a catalogue. The pedal's own catalogue
        is its maker's data and is not part of this app.
        {#if real}
          For a pedal, this browser uses <strong>{userCatalog ? 'your catalogue file' : (real.title ?? 'the catalogue shipped with the app')}</strong> ({counts(real)}).
        {:else}
          <strong>No catalogue for a real pedal is loaded:</strong> effects and parameters are then shown as numbers and
          cannot be changed, while switches, chain, volume, tempo, presets and backups work.
        {/if}
        The demo uses an invented catalogue with made-up effects.
      </p>
      {#if real?.attribution}
        <div class="attribution" data-testid="catalog-attribution">
          <p>{real.attribution.text}</p>
          {#if real.attribution.sources?.length}
            <ul>
              {#each real.attribution.sources as source (source.name)}
                <li>{#if source.url}<a href={source.url} target="_blank" rel="noopener">{source.name}</a>{:else}{source.name}{/if}{source.license ? ` (${source.license})` : ''}</li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
      {#if PUBLIC_CATALOG.problem}<p class="problem" role="alert">{PUBLIC_CATALOG.problem}</p>{/if}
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
