// WebKit can report an undelivered ResizeObserver notification on window
// without also emitting a Playwright pageerror. Capture the relevant UI state
// in these local synthetic fixtures; no field values or message bodies.
export function observeCoachErrors() {
  window.coachQAErrors = [];
  window.addEventListener('error',event=>{
    const reader=document.querySelector('.chat-messages');
    const shell=document.querySelector('.app-shell-coach');
    window.coachQAErrors.push({message:event.message,width:innerWidth,height:innerHeight,
      active:document.activeElement?.className, keyboard:shell?.dataset.coachKeyboardOwner,
      proposal:!!reader?.querySelector('.chat-record-proposal, .chat-confirmation'),edit:!!reader?.querySelector('.chat-proposal-edit'),
      receipt:!!reader?.querySelector('.chat-message-receipt'),controls:window.coachQAStep});
  });
}
