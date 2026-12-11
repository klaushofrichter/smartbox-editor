<script lang="ts">
  // A modal dialog on the browser's own <dialog>: it keeps the keyboard focus inside, closes with Escape and gives
  // the focus back to the button that opened it.
  import { onMount, type Snippet } from 'svelte';

  let {
    title,
    onclose,
    wide = false,
    mustAnswer = false,
    children,
  }: { title: string; onclose: () => void; wide?: boolean; /** No close button, no Escape: the content has the only ways out. */ mustAnswer?: boolean; children: Snippet } = $props();
  const id = $derived(`dlg-${title.toLowerCase().replace(/\W+/g, '-')}`);
  let dialog: HTMLDialogElement | undefined = $state();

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
  onclick={(e) => !mustAnswer && e.target === dialog && onclose()}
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
