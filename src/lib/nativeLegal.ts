// An external browser cannot open a Capacitor-local URL. Keep the four
// bundled legal documents in a separate, inert browsing context instead.
export function attachNativeLegal(document: Document) {
  let dialog: HTMLDialogElement | null = null;
  function open(event: MouseEvent) {
    const anchor = (event.target as Element)?.closest?.('a[target="_blank"]');
    const path = anchor?.getAttribute('href');
    if (!anchor || !path || !/^\/legal\/(terms|privacy)(-en)?\.html$/.test(path)) return;
    event.preventDefault();
    if (dialog) return;
    const sheet = document.createElement('dialog');
    sheet.className = 'native-legal';
    sheet.setAttribute('aria-label', anchor.textContent || 'Calori');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = path.endsWith('-en.html') ? 'Close' : 'Cerrar';
    close.addEventListener('click', () => sheet.close());
    const frame = document.createElement('iframe');
    frame.title = anchor.textContent || 'Calori';
    frame.setAttribute('sandbox', '');
    frame.referrerPolicy = 'no-referrer';
    frame.src = path;
    sheet.append(close, frame);
    sheet.addEventListener('close', () => { sheet.remove(); dialog = null; }, { once: true });
    document.body.append(sheet);
    dialog = sheet;
    sheet.showModal();
  }
  document.addEventListener('click', open);
  return () => {
    document.removeEventListener('click', open);
    dialog?.remove();
  };
}
