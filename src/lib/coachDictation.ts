export interface CoachDictation {
  finish(): void;
  cancel(): void;
}

const interrupted = 'Se interrumpió el micrófono. Volvé a grabar el dictado.';
const unsupported = 'Este navegador no pudo grabar en un formato de audio compatible.';
const allowedAudioTypes = new Set(['audio/webm', 'audio/ogg', 'audio/opus', 'audio/mpeg',
  'audio/mp3', 'audio/mp4', 'audio/m4a', 'audio/wav']);

export function microphoneError(error: unknown) {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Revisá el permiso de micrófono del navegador y volvé a intentar.';
  if (name === 'NotFoundError') return 'No se encontró un micrófono. Conectá uno y volvé a intentar.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'El micrófono no está disponible. Revisá el dispositivo y volvé a intentar.';
  return 'No se pudo iniciar el micrófono. Volvé a intentar.';
}

/** Owns the device until exactly one finish, cancellation or interruption. */
export function recordCoachDictation(stream: MediaStream, complete: (result: Blob | Error | null) => void): CoachDictation {
  const tracks = stream.getTracks();
  let recorder: MediaRecorder;
  try {
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
      .find(type => MediaRecorder.isTypeSupported?.(type));
    recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  } catch {
    tracks.forEach(track => track.stop());
    throw new Error(unsupported);
  }

  const chunks: Blob[] = [];
  let deadline: ReturnType<typeof setTimeout>;
  let finishing = false;
  let settled = false;

  function releaseDevice() {
    clearTimeout(deadline);
    document.removeEventListener('visibilitychange', onVisibility);
    tracks.forEach(track => track.removeEventListener('ended', onEnded));
    recorder.onstop = recorder.onerror = recorder.ondataavailable = null;
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch { /* A disconnected recorder can reject stop. Its tracks still need release. */ }
    tracks.forEach(track => track.stop());
  }
  function settle(result: Blob | Error | null) {
    if (settled) return;
    settled = true;
    releaseDevice();
    complete(result);
  }

  function onEnded() { settle(new Error(interrupted)); }
  function onVisibility() {
    if (document.hidden) settle(new Error('Se detuvo el dictado al salir de Calori. Podés volver a grabar.'));
  }
  function finish() {
    if (settled || finishing) return;
    if (recorder.state === 'inactive') { onEnded(); return; }
    finishing = true;
    try { recorder.stop(); } catch { onEnded(); }
  }

  recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
  recorder.onerror = onEnded;
  recorder.onstop = () => {
    if (settled) return;
    if (!finishing || tracks.some(track => track.readyState === 'ended')) { onEnded(); return; }
    if (!chunks.length) { settle(new Error('La grabación está vacía. Intentá nuevamente.')); return; }
    const type = chunks.find(chunk => chunk.type)?.type || recorder.mimeType;
    if (!allowedAudioTypes.has(type.split(';', 1)[0].trim().toLowerCase())) { settle(new Error(unsupported)); return; }
    const blob = new Blob(chunks, { type });
    settle(blob.size > 3 * 1024 * 1024 ? new Error('El audio supera el límite de 3 MB. Grabá un mensaje más corto.') : blob);
  };
  tracks.forEach(track => track.addEventListener('ended', onEnded));
  document.addEventListener('visibilitychange', onVisibility);
  try {
    if (document.hidden || !tracks.length || tracks.some(track => track.readyState === 'ended')) throw new Error(interrupted);
    recorder.start();
  } catch (error) {
    settled = true;
    releaseDevice();
    throw new Error(error instanceof Error && error.name === 'NotSupportedError' ? unsupported : interrupted);
  }
  deadline = setTimeout(finish, 60_000);
  return { finish, cancel: () => settle(null) };
}
