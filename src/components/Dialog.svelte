<script lang="ts">
  // A modal dialog on the browser's own <dialog>: it keeps the keyboard focus inside, closes with Escape and gives
  // the focus back to the button that opened it.
  //
  // A click or tap on the dimmed area around it (SB-040) closes a dialog only when it says so with `outside`:
  // one that holds nothing typed, staged or unsaved and asks nothing (About, Backups, the comparison with the
  // stored preset). Every other dialog stays, so that a slip of the hand loses nothing and answers nothing; its
  // Close and Cancel buttons and Escape work as ever.
  import { onMount, type Snippet } from 'svelte';

  let {
    title,
    onclose,
    wide = false,
    mustAnswer = false,
    outside = false,
    children,
  }: {
    title: string;
    onclose: () => void;
    wide?: boolean;
    /** No close button, no Escape: the content has the only ways out. */
    mustAnswer?: boolean;
    /** A click on the dimmed area closes it: only for a dialog that holds nothing unsaved and asks nothing. */
    outside?: boolean;
    children: Snippet;
  } = $props();
  const id = $derived(`dlg-${title.toLowerCase().replace(/\W+/g, '-')}`);
  let dialog: HTMLDialogElement | undefined = $state();
  /** The press began on the dimmed area: a drag that starts inside (selecting text) and ends outside is no click on it. */
  let pressedOutside = false;
  /** On the dimmed area: aimed at the dialog itself, not its content, and outside its box (its scrollbar is inside). */
  function onDimmedArea(e: MouseEvent) {
    if (!dialog || e.target !== dialog) return false;
    const box = dialog.getBoundingClientRect();
    return e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
  }

  onMount(() => {
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      // the dialog leaves the page with its content, so the browser cannot hand the focus back by itself
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  });
</script>

<dialog
  bind:this={dialog}
  class:wide
  aria-labelledby={id}
  oncancel={(e) => {
    e.preventDefault();
    if (!mustAnswer) onclose();
  }}
  data-outside={outside && !mustAnswer ? 'closes' : 'stays'}
  onpointerdown={(e) => (pressedOutside = onDimmedArea(e))}
  onclick={(e) => {
    const clickedOutside = pressedOutside && onDimmedArea(e);
    pressedOutside = false;
    if (clickedOutside && outside && !mustAnswer) onclose();
  }}
>
  <div class="content">
    <header>
      <h2 {id}>{title}</h2>
      {#if !mustAnswer}<button class="close" aria-label="Close" onclick={onclose}>✕</button>{/if}
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog {
    width: min(760px, calc(100vw - 24px));
    max-height: calc(100vh - 32px);
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--soft-line);
    border-radius: 8px;
    padding: 0;
    box-shadow: 0 10px 40px var(--shadow);
  }
  dialog.wide {
    width: min(980px, calc(100vw - 24px));
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.55);
  }
  .content {
    padding: 20px 28px 20px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
  }
  h2 {
    margin: 0;
    font-weight: 500;
    font-size: 1.45rem;
  }
  .close {
    background: none;
    border: none;
    font-size: 1.3rem;
    min-width: 36px;
    min-height: 36px;
    border-radius: 4px;
  }
  .close:hover {
    background: var(--hover);
  }
  dialog :global(section) {
    border-top: 1px solid var(--soft-line);
    padding: 14px 0;
  }
  dialog :global(section:first-of-type) {
    border-top: none;
  }
  dialog :global(h3) {
    margin: 0 0 6px;
    font-weight: 600;
    font-size: 1.08rem;
  }
  dialog :global(p) {
    margin: 6px 0;
  }
  dialog :global(.actions) {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    flex-wrap: wrap;
    margin-top: 16px;
  }
  @media (max-width: 640px) {
    .content {
      padding: 16px;
    }
  }
</style>
