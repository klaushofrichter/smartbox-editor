<script lang="ts">
  import type { DiffRow } from '../lib/diff';

  let { rows, before, after, caption }: { rows: DiffRow[]; before: string; after: string; caption: string } = $props();
</script>

<table class="diff">
  <caption class="sr-only">{caption}</caption>
  <thead>
    <tr><th scope="col">Where</th><th scope="col">Setting</th><th scope="col">{before}</th><th scope="col">{after}</th></tr>
  </thead>
  <tbody>
    {#each rows as row, i (i)}
      <tr><td>{row.section}</td><td>{row.setting}</td><td>{row.before}</td><td>{row.after}</td></tr>
    {/each}
  </tbody>
</table>
