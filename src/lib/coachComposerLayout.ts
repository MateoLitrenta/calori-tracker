/** Measure wrapping at the compact width so expanding the field cannot undo its own layout. */
export function sizeCoachEditor(field: HTMLTextAreaElement) {
  const row = field.form;
  const view = field.ownerDocument.defaultView;
  if (!row?.clientWidth || !view) return;
  const actions = Array.from(row.querySelectorAll(':scope > .chat-photo-control, :scope > .chat-audio-button, :scope > .chat-send'));
  if (actions.length !== 3) return;
  const style = view.getComputedStyle(field);
  const gap = parseFloat(view.getComputedStyle(row).columnGap) || 0;
  const controlsWidth = actions.reduce((width, action) => width + action.getBoundingClientRect().width + gap, 0);
  const compactWidth = Math.max(1, row.clientWidth - controlsWidth);
  const probe = field.cloneNode(false) as HTMLTextAreaElement;
  probe.removeAttribute('id');
  probe.removeAttribute('name');
  probe.setAttribute('aria-hidden', 'true');
  probe.tabIndex = -1;
  probe.value = field.value || field.placeholder;
  Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', top: '0', left: '0',
    width: compactWidth + 'px', height: '0', minHeight: '0', maxHeight: 'none', overflow: 'hidden' });
  row.append(probe);
  const lineHeight = parseFloat(style.lineHeight);
  const oneLine = lineHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  // A short wrapped question fits alongside the tools. Move them below for
  // longer drafts, deliberate line breaks or enlarged type needing the width.
  const wraps = probe.scrollHeight > oneLine + 1;
  row.toggleAttribute('data-multiline', wraps && (field.value.includes('\n') ||
    parseFloat(style.fontSize) >= 24 || probe.scrollHeight > oneLine + lineHeight + 1));
  probe.style.width = field.getBoundingClientRect().width + 'px';
  const height = probe.scrollHeight;
  probe.remove();
  const oldTop = field.scrollTop;
  field.style.height = Math.max(44, height) + 'px';
  if (field === field.ownerDocument.activeElement && field.selectionStart === field.value.length) {
    field.scrollTop = field.scrollHeight;
  } else {
    field.scrollTop = oldTop;
  }
}
