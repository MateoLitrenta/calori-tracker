export const NATIVE_BACK_EVENT = 'calori-native-back';

/** Cancel the active interaction before asking the app to navigate or minimize. */
export function dispatchNativeBack(document: Document, window: Window): boolean {
  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  const dialog = dialogs[dialogs.length - 1];
  if (dialog) {
    const cancel = new Event('cancel', { cancelable: true });
    if (dialog.dispatchEvent(cancel)) dialog.close();
    return true;
  }
  if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    return true;
  }
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused.matches('input, textarea, [contenteditable="true"]')) {
    focused.blur();
    return true;
  }
  return !window.dispatchEvent(new Event(NATIVE_BACK_EVENT, { cancelable: true }));
}
