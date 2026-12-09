import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { coach } from '../i18n/coach.ts';
import type { Language } from '../i18n/language.ts';

export interface CoachDictation {
  finish(): void;
  cancel(): void;
}

// Native permission sheets can briefly take focus. Listen for backgrounding,
// rather than iOS willResignActive or Android onPause.
export function watchCoachDictationInterruption(interrupt: () => void): () => void {
  const onVisibility = () => { if (document.hidden) interrupt(); };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener?.('pagehide', interrupt);
  const platform = Capacitor.getPlatform();
  const subscription = (platform === 'ios' ? App.addListener('pause', interrupt)
    : platform === 'android' ? App.addListener('appStateChange', ({ isActive }) => { if (!isActive) interrupt(); })
    : undefined)?.catch(() => undefined);
  return () => {
    window.removeEventListener?.('pagehide', interrupt);
    document.removeEventListener('visibilitychange', onVisibility);
    void subscription?.then(handle => handle?.remove()).catch(() => {});
  };
}

const allowedAudioTypes = new Set(['audio/webm', 'audio/ogg', 'audio/opus', 'audio/mpeg',
  'audio/mp3', 'audio/mp4', 'audio/m4a', 'audio/wav']);

export function microphoneError(error: unknown, language: Language = 'es') {
  const copy = coach[language].error;
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return copy.microphonePermission;
  if (name === 'NotFoundError') return copy.microphoneMissing;
  if (name === 'NotReadableError' || name === 'AbortError') return copy.microphoneUnavailable;
  return copy.microphoneStart;
}

/** Owns the device until exactly one finish, cancellation or interruption. */
export function recordCoachDictation(stream: MediaStream, complete: (result: Blob | Error | null) => void, language: Language = 'es'): CoachDictation {
  const copy = coach[language].error;
  const interrupted = copy.microphoneInterrupted, unsupported = copy.audioFormat;
  const tracks = stream.getTracks();
  const native = Capacitor.isNativePlatform();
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
    tracks.forEach(track => {
      track.removeEventListener('ended', onEnded);
      if (native) track.removeEventListener('mute', onMute);
    });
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
  function onMute() { if (!finishing) onEnded(); }
  function finish() {
    if (settled || finishing) return;
    if (recorder.state === 'inactive') { onEnded(); return; }
    finishing = true;
    clearTimeout(deadline);
    // A suspended or disconnected recorder may never emit its terminal event.
    deadline = setTimeout(onEnded, 3_000);
    try { recorder.stop(); } catch { onEnded(); }
  }

  recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
  recorder.onerror = onEnded;
  recorder.onstop = () => {
    if (settled) return;
    if (!finishing || tracks.some(track => track.readyState === 'ended')) { onEnded(); return; }
    if (!chunks.length) { settle(new Error(copy.emptyRecording)); return; }
    const type = chunks.find(chunk => chunk.type)?.type || recorder.mimeType;
    if (!allowedAudioTypes.has(type.split(';', 1)[0].trim().toLowerCase())) { settle(new Error(unsupported)); return; }
    const blob = new Blob(chunks, { type });
    settle(blob.size > 3 * 1024 * 1024 ? new Error(copy.tooLongRecording) : blob);
  };
  tracks.forEach(track => {
    track.addEventListener('ended', onEnded);
    if (native) track.addEventListener('mute', onMute);
  });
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
