/** Wraps the address dialog in a promise that resolves to the typed address or null. */
export function createLinkDialog(dialog) {
  const input = dialog.querySelector('input');
  const title = dialog.querySelector('h2');
  return (heading) =>
    new Promise((resolve) => {
      title.textContent = heading;
      input.value = '';
      dialog.returnValue = '';
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok' ? input.value.trim() : null), {
        once: true,
      });
      dialog.showModal();
    });
}
