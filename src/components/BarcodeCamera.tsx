import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Barcode } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import type { Language } from '../i18n/language.ts';
import { barcodeCameraFailure, scanProductBarcode, type BarcodeCameraFailure } from '../lib/barcodeCamera.ts';

const cameraCopy = {
  es: {
    start: 'Escanear con cámara',
    opening: 'Abriendo la cámara…',
    align: 'Alineá el código de barras dentro del recuadro.',
    cancel: 'Cerrar cámara',
    denied: 'No se concedió permiso para usar la cámara. Podés ingresar el código a mano.',
    unavailable: 'La cámara no está disponible. Podés ingresar el código a mano.',
    interrupted: 'Se cerró la cámara. Podés volver a escanear o ingresar el código a mano.',
  },
  en: {
    start: 'Scan with camera',
    opening: 'Opening the camera…',
    align: 'Line up the barcode inside the guide.',
    cancel: 'Close camera',
    denied: 'Camera permission was denied. You can enter the barcode manually.',
    unavailable: 'The camera is unavailable. You can enter the barcode manually.',
    interrupted: 'The camera closed. You can scan again or enter the barcode manually.',
  },
};

type CameraState = 'idle' | 'opening' | 'scanning' | 'interrupted' | BarcodeCameraFailure;

export default function BarcodeCamera({ language, onDetected, onClose }: {
  language: Language;
  onDetected: (barcode: string) => void;
  onClose?: () => void;
}) {
  const copy = cameraCopy[language];
  const preview = useRef<HTMLVideoElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const session = useRef<AbortController | null>(null);
  const [state, setState] = useState<CameraState>('idle');
  const open = state === 'opening' || state === 'scanning';

  useEffect(() => {
    const stop = () => {
      const active = session.current;
      if (!active) return;
      session.current = null;
      active.abort();
      setState('interrupted');
    };
    const onVisibility = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stop);
    // Android onPause and iOS willResignActive also occur around system prompts.
    // Use the real background notification on each platform.
    const platform = Capacitor.getPlatform();
    const subscription = (platform === 'ios' ? App.addListener('pause', stop)
      : platform === 'android' ? App.addListener('appStateChange', ({ isActive }) => { if (!isActive) stop(); })
        : undefined)?.catch(() => undefined);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', stop);
      void subscription?.then(handle => handle?.remove()).catch(() => {});
      session.current?.abort();
      session.current = null;
    };
  }, []);

  useEffect(() => {
    if (open) cancelButton.current?.focus({ preventScroll: true });
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      startButton.current?.focus({ preventScroll: true });
    }
  }, [open]);

  const start = () => {
    if (!preview.current || session.current || document.hidden) return;
    const controller = new AbortController();
    session.current = controller;
    setState('opening');
    void scanProductBarcode(preview.current, controller.signal, () => {
      if (session.current === controller) setState('scanning');
    }).then(barcode => {
      if (session.current !== controller) return;
      session.current = null;
      setState('idle');
      if (barcode) onDetected(barcode);
    }, error => {
      if (session.current !== controller) return;
      session.current = null;
      restoreFocus.current = true;
      setState(barcodeCameraFailure(error));
    });
  };

  const close = () => {
    const active = session.current;
    session.current = null;
    active?.abort();
    restoreFocus.current = true;
    setState('idle');
    onClose?.();
  };

  return <div className="grid gap-2">
    {!open && <button ref={startButton} type="button" data-testid="barcode-camera-start" onClick={start}
      className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-300 px-4 font-medium dark:border-white/25">
      <Barcode size={20} aria-hidden="true" />{copy.start}
    </button>}
    <div hidden={!open}>
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-black">
        <video ref={preview} className="size-full object-contain" playsInline muted autoPlay aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-[12%] inset-y-[28%] rounded-lg border-2 border-white" aria-hidden="true" />
      </div>
      {open && <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm">{state === 'opening' ? copy.opening : copy.align}</p>
        <button ref={cancelButton} type="button" data-entry-camera-close data-testid="barcode-camera-cancel" onClick={close}
          className="min-h-11 rounded-full border border-slate-300 px-4 font-medium dark:border-white/25">{copy.cancel}</button>
      </div>}
    </div>
    {(state === 'denied' || state === 'unavailable' || state === 'interrupted') && <p role="status" className="text-sm">{copy[state]}</p>}
  </div>;
}
