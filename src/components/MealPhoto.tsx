import { useEffect, useRef, useState } from 'react';
import { Camera, ImageSquare, X } from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import { recordsCopy } from '../i18n/records.ts';
import type { Language } from '../i18n/language.ts';
import { nativePhotoMessage } from '../i18n/nativePhoto.ts';
import { pickNativePhoto, type NativePhotoSource } from '../lib/nativePhoto.ts';
import { supabase } from '../lib/supabase';
import { isNativePlatform } from '../lib/mobileEnvironment.ts';
import { useNativePrivatePhoto } from '../hooks/useNativePrivatePhoto.ts';

const cache = new Map<string, { expires: number; url: string }>();

export function MealThumbnail({ path, size = 56, detail = false, language = 'es' }: { path: string; size?: number; detail?: boolean; language?: Language }) {
  const copy = recordsCopy[language].photo;
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const native = isNativePlatform();
  const privateUrl = useNativePrivatePhoto('meal-photos', native ? path : null);
  useEffect(() => {
    if (native) return;
    let live = true;
    const cached = cache.get(path);
    if (cached && cached.expires > Date.now()) {
      setSignedUrl(cached.url);
    } else {
      void supabase.storage.from('meal-photos').createSignedUrl(path, 3600).then(({ data, error }) => {
        if (!error && data?.signedUrl) {
          cache.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60 * 1000 });
          if (live) setSignedUrl(data.signedUrl);
        }
      });
    }
    return () => { live = false; };
  }, [native, path]);
  const url = native ? privateUrl : signedUrl;
  if (!url) return null;
  return detail
    ? <img src={url} alt={copy.alt} className="record-detail-image" />
    : <img key={url} src={url} onError={event => { event.currentTarget.hidden = true; cache.delete(path); }} alt={copy.alt} width={size} height={size} className="flex-none object-cover rounded-[var(--radius-control)]" style={{ width: size, height: size }} />;
}

export async function prepareMealPhoto(file: Blob, language: Language = 'es'): Promise<Blob> {
  const copy = recordsCopy[language].photo;
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(copy.openFailed));
      image.src = url;
    });
    for (const [side, quality] of [[1200, .78], [1000, .7], [800, .62]] as const) {
      const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx || !canvas.width || !canvas.height) throw new Error(copy.processFailed);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error(copy.compressFailed)), 'image/jpeg', quality));
      if (blob.size > 0 && blob.size < 1024 * 1024) return blob;
    }
    throw new Error(copy.tooLarge);
  } finally { URL.revokeObjectURL(url); }
}

export function MealPhotoPicker({ blob, path, onChange, onRemove, onBusyChange, language = 'es' }: {
  language?: Language;
  blob: Blob | null; path?: string | null; onChange: (blob: Blob) => void; onRemove: () => void; onBusyChange: (busy: boolean) => void;
}) {
  const copy = recordsCopy[language].photo;
  const input = useRef<HTMLInputElement>(null);
  const galleryOpener = useRef<HTMLButtonElement>(null);
  const nativePicker = useRef<AbortController | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const cameraOpener = useRef<HTMLButtonElement>(null);
  const cameraCloser = useRef<HTMLButtonElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const cameraRequest = useRef(0);
  const [camera, setCamera] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!blob) { setPreview(null); return; }
    const url = URL.createObjectURL(blob);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const stopCamera = () => {
    cameraRequest.current += 1;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setCamera(false);
    requestAnimationFrame(() => cameraOpener.current?.focus());
  };
  useEffect(() => () => {
    nativePicker.current?.abort();
    nativePicker.current = null;
    cameraRequest.current += 1;
    stream.current?.getTracks().forEach(track => track.stop());
  }, []);
  const select = async (file?: Blob, filename = '') => {
    if (!file || busy) return;
    if (/\.(heic|heif)$/i.test(filename) || /image\/(heic|heif)/i.test(file.type)) {
      toast.error(copy.heic); return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error(copy.wrongType); return;
    }
    setBusy(true);
    onBusyChange(true);
    try { onChange(await prepareMealPhoto(file, language)); }
    catch (error) { toast.error(error instanceof Error ? error.message : copy.prepareFailed); }
    finally { setBusy(false); onBusyChange(false); }
  };
  const openNativePicker = async (source: NativePhotoSource) => {
    if (busy || nativePicker.current) return;
    const request = new AbortController();
    nativePicker.current = request;
    setBusy(true);
    onBusyChange(true);
    try {
      const result = await pickNativePhoto(source, request.signal);
      if (request.signal.aborted) return;
      if (result.status === 'selected') {
        const photo = await prepareMealPhoto(result.file, language);
        if (!request.signal.aborted) onChange(photo);
      } else if (result.status !== 'cancelled') {
        toast.error(nativePhotoMessage(language, source, result.status));
      }
    } catch (error) {
      if (!request.signal.aborted) toast.error(error instanceof Error ? error.message : copy.prepareFailed);
    } finally {
      if (nativePicker.current === request) {
        nativePicker.current = null;
        setBusy(false);
        onBusyChange(false);
        requestAnimationFrame(() => (source === 'camera' ? cameraOpener.current : galleryOpener.current)?.focus({ preventScroll: true }));
      }
    }
  };
  const openCamera = async () => {
    if (isNativePlatform()) { await openNativePicker('camera'); return; }
    if (!navigator.mediaDevices?.getUserMedia) { toast.error(copy.noCamera); return; }
    const request = ++cameraRequest.current;
    setCamera(true);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (request !== cameraRequest.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      if (video.current) { video.current.srcObject = media; await video.current.play(); }
      else { media.getTracks().forEach(track => track.stop()); }
    } catch { stopCamera(); toast.error(copy.permission); }
  };
  useEffect(() => { if (camera) cameraCloser.current?.focus(); }, [camera]);
  const capture = async () => {
    const source = video.current;
    if (!source?.videoWidth || !source.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = source.videoWidth; canvas.height = source.videoHeight;
    canvas.getContext('2d')?.drawImage(source, 0, 0);
    stopCamera();
    const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .9));
    if (image) await select(image);
  };
  return <div className="flex flex-col gap-2">
    {(preview || path) && <div className="flex items-center gap-3">
      {preview ? <img src={preview} alt={copy.preview} className="h-20 w-20 object-cover rounded-[var(--radius-widget)]" /> : path ? <MealThumbnail language={language} path={path} size={80} /> : null}
      <button type="button" onClick={onRemove} className="entry-photo-action min-h-11 px-3 rounded-[var(--radius-control)] text-slate-600 dark:text-gray-300 border border-slate-300 dark:border-white/10">{copy.remove}</button>
    </div>}
    <div className="flex flex-wrap gap-2">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={event => { const file = event.target.files?.[0]; if (file) void select(file, file.name); event.target.value = ''; }} />
      <button ref={galleryOpener} type="button" disabled={busy} onClick={() => {
        if (isNativePlatform()) void openNativePicker('gallery');
        else input.current?.click();
      }} className="entry-photo-action min-h-11 px-3 rounded-[var(--radius-control)] border border-slate-300 dark:border-white/10 text-slate-700 dark:text-gray-200 flex items-center gap-2"><ImageSquare size={18} /> {copy.gallery}</button>
      <button ref={cameraOpener} type="button" disabled={busy} onClick={() => void openCamera()} className="entry-photo-action min-h-11 px-3 rounded-[var(--radius-control)] border border-slate-300 dark:border-white/10 text-slate-700 dark:text-gray-200 flex items-center gap-2"><Camera size={18} /> {copy.take}</button>
    </div>
    {busy && <span className="text-xs text-slate-500 dark:text-gray-400">{copy.processing}</span>}
    {camera && <div className="fixed inset-0 z-[80] bg-black/90 flex flex-col items-center justify-center gap-4 p-4">
      <button ref={cameraCloser} data-entry-camera-close type="button" onClick={stopCamera} className="self-end text-white p-3" aria-label={copy.close}><X size={24} /></button>
      <video ref={video} playsInline muted autoPlay className="max-h-[70vh] max-w-full rounded-[var(--radius-widget)]" />
      <button type="button" onClick={() => void capture()} className="min-h-11 px-6 bg-[#f5a064] text-[#151719] rounded-[var(--radius-control)] font-semibold">{copy.capture}</button>
    </div>}
  </div>;
}
