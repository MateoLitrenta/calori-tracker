(() => {
  'use strict';
  const section = document.querySelector('.legal-request-panel');
  const form = section?.querySelector('.legal-request-form');
  if (!form || !window.crypto?.randomUUID) return;
  const en = form.dataset.language === 'en';
  const say = (english, spanish) => en ? english : spanish;
  const status = form.querySelector('.legal-form-status');
  const button = form.querySelector('button[type="submit"]');
  const challenge = form.querySelector('.legal-turnstile');
  const requestId = crypto.randomUUID();
  let token = '';
  let widget = null;
  let completed = false;
  const speak = message => { status.textContent = message; };
  function enableButton() { button.disabled = !token || completed; }
  function resetChallenge() {
    token = '';
    enableButton();
    if (widget !== null && window.turnstile) window.turnstile.reset(widget);
  }
  async function init() {
    let config;
    try {
      const response = await fetch('/api/consumer/requests', { cache: 'no-store' });
      if (!response.ok) return;
      config = await response.json();
    } catch { return; }
    if (!config?.enabled || typeof config.siteKey !== 'string') return;
    section.hidden = false;
    speak(say('Complete verification to submit online.','Completá la verificación para enviar en línea.'));
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => {
      if (!window.turnstile) return;
      widget = window.turnstile.render(challenge, {
        sitekey: config.siteKey,
        callback: result => { token = result; enableButton(); },
        'expired-callback': resetChallenge,
        'error-callback': () => { token = ''; enableButton(); },
      });
    };
    script.onerror = () => speak(say('Verification unavailable. Use the email alternative.','Verificación no disponible. Usá el correo alternativo.'));
    document.head.appendChild(script);
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!token || completed || !form.reportValidity()) return;
    button.disabled = true;
    speak(say('Sending request…','Enviando solicitud…'));
    const payload = {
      category: form.dataset.category,
      email: form.elements.email.value.trim(),
      purchaseReference: form.elements.purchaseReference.value.trim() || null,
      website: form.elements.website.value,
      requestId,
      challengeToken: token,
    };
    try {
      const result = await fetch('/api/consumer/requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await result.json();
      if (!result.ok || data.accepted !== true || typeof data.caseNumber !== 'string') throw Error('submission_failed');
      completed = true;
      const message = say('Request registered. Case reference: ','Solicitud registrada. Número de gestión: ') + data.caseNumber +
        (data.emailSent ? say('. We also sent a confirmation email.','. También enviamos un correo de confirmación.') :
          say('. Email delivery could not be confirmed; save this reference and use Contact if needed.','. No se pudo confirmar el correo; guardá este número y usá Contacto si lo necesitás.'));
      speak(message);
      form.querySelectorAll('input').forEach(input => { input.disabled = true; });
    } catch {
      speak(say('We could not register the request. Please try again or use the email alternative.',
        'No pudimos registrar la solicitud. Volvé a intentar o usá el correo alternativo.'));
    } finally { if (!completed) resetChallenge(); }
  });
  void init();
})();
