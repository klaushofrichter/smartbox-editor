// Browser file helpers shared by the UI.

/** An error as text for a message. */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Offer text as a file download. */
export function downloadText(filename: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
