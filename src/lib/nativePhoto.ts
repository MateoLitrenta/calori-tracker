import type { CameraPlugin } from '@capacitor/camera';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isNativePlatform } from './mobileEnvironment.ts';

export type NativePhotoSource = 'camera' | 'gallery';
export type NativePhotoResult = { status: 'selected'; file: File }
  | { status: 'cancelled' | 'denied' | 'unavailable' | 'unsupported' | 'failed' };

type NativeCamera = Pick<CameraPlugin, 'takePhoto' | 'chooseFromGallery'>;
type NativePhotoDependencies = {
  available: () => boolean;
  openPlugin: () => Promise<NativeCamera>;
  openSystemGallery?: (signal?: AbortSignal) => Promise<NativePhotoResult> | undefined;
  checkCamera?: () => Promise<boolean> | undefined;
  fetchPhoto: (url: string, init: RequestInit) => Promise<Response>;
};

const maxNativePhotoBytes = 12 * 1024 * 1024;
const photoOptions = { quality: 88, targetWidth: 1600, targetHeight: 1600, correctOrientation: true, includeMetadata: false };

type GalleryReply = { status: 'selected'; image: string } | { status: 'cancelled' | 'unavailable' | 'unsupported' | 'failed' };
interface SystemGallery {
  pick(options: { requestId: string }): Promise<GalleryReply>;
  cancel(options: { requestId: string }): Promise<void>;
  cameraAvailable(): Promise<{ available: boolean }>;
}
const iosGallery = registerPlugin<SystemGallery>('CaloriPhotoGallery');
let iosGalleryRequest = 0;

async function openIosGallery(signal?: AbortSignal): Promise<NativePhotoResult> {
  const request = { requestId: String(++iosGalleryRequest) };
  const cancel = () => { void iosGallery.cancel(request).catch(() => undefined); };
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    const reply = await iosGallery.pick(request);
    if (signal?.aborted) return { status: 'cancelled' };
    if (reply.status !== 'selected') return reply;
    if (!reply.image || reply.image.length > Math.ceil(2 * 1024 * 1024 / 3) * 4) return { status: 'failed' };
    const binary = atob(reply.image);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return { status: 'selected', file: new File([bytes], 'photo.jpg', { type: 'image/jpeg' }) };
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}

/** Keep the Capacitor Proxy out of Promise resolution, since any property, including then, becomes a method. */
export function nativePhotoCameraMethods(camera: NativeCamera): NativeCamera {
  return {
    takePhoto: options => camera.takePhoto(options),
    chooseFromGallery: options => camera.chooseFromGallery(options),
  };
}

function localPhotoPath(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!['capacitor:', 'https:'].includes(url.protocol) || !url.pathname.startsWith('/_capacitor_file_/') ||
      url.href !== url.protocol + '//localhost' + url.pathname) return null;
    return url.href;
  } catch { return null; }
}

function cameraError(error: unknown): NativePhotoResult {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  switch (code) {
    case 'OS-PLUG-CAMR-0006':
    case 'OS-PLUG-CAMR-0013':
    case 'OS-PLUG-CAMR-0020': return { status: 'cancelled' };
    case 'OS-PLUG-CAMR-0003':
    case 'OS-PLUG-CAMR-0005': return { status: 'denied' };
    case 'OS-PLUG-CAMR-0007':
    case 'UNIMPLEMENTED':
    case 'UNAVAILABLE': return { status: 'unavailable' };
    case 'OS-PLUG-CAMR-0008': return { status: 'unsupported' };
    default: return { status: 'failed' };
  }
}

async function readImage(response: Response): Promise<Blob | null> {
  if (!response.ok || Number(response.headers.get('content-length')) > maxNativePhotoBytes) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: BlobPart[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxNativePhotoBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(new Uint8Array(value));
    }
  } finally {
    reader.releaseLock();
  }
  return size ? new Blob(chunks) : null;
}

async function imageType(blob: Blob) {
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if ([0xff, 0xd8, 0xff].every((value, index) => bytes[index] === value)) return { mime: 'image/jpeg', suffix: 'jpg' };
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return { mime: 'image/png', suffix: 'png' };
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return { mime: 'image/webp', suffix: 'webp' };
  return null;
}

/** A native picker can outlive its screen. A cancelled owner never receives the resulting file. */
export function createNativePhotoPicker(dependencies: NativePhotoDependencies) {
  let pending = false;
  return async function pick(source: NativePhotoSource, signal?: AbortSignal): Promise<NativePhotoResult> {
    if (pending || signal?.aborted) return { status: 'cancelled' };
    if (!dependencies.available()) return { status: 'unavailable' };
    pending = true;
    try {
      if (source === 'gallery') {
        const gallery = dependencies.openSystemGallery?.(signal);
        if (gallery) {
          const result = await gallery;
          return signal?.aborted ? { status: 'cancelled' } : result;
        }
      } else {
        const checking = dependencies.checkCamera?.();
        if (checking && !await checking) return { status: signal?.aborted ? 'cancelled' : 'unavailable' };
        if (signal?.aborted) return { status: 'cancelled' };
      }
      const camera = await dependencies.openPlugin();
      if (signal?.aborted) return { status: 'cancelled' };
      const photo = source === 'camera'
        ? await camera.takePhoto({ ...photoOptions, saveToGallery: false })
        : (await camera.chooseFromGallery({ ...photoOptions, allowMultipleSelection: false })).results[0];
      if (!photo || signal?.aborted) return { status: 'cancelled' };
      const path = localPhotoPath(photo.webPath);
      if (!path) return { status: 'failed' };
      const response = await dependencies.fetchPhoto(path, { credentials: 'omit', redirect: 'error', signal });
      if (signal?.aborted) {
        await response.body?.cancel();
        return { status: 'cancelled' };
      }
      const blob = await readImage(response);
      if (signal?.aborted) return { status: 'cancelled' };
      if (!blob) return { status: 'failed' };
      const type = await imageType(blob);
      if (signal?.aborted) return { status: 'cancelled' };
      if (!type) return { status: 'unsupported' };
      const file = new File([blob], 'photo.' + type.suffix, { type: type.mime });
      return { status: 'selected', file };
    } catch (error) {
      return signal?.aborted ? { status: 'cancelled' } : cameraError(error);
    } finally {
      pending = false;
    }
  };
}

export const pickNativePhoto = createNativePhotoPicker({
  available: isNativePlatform,
  openPlugin: async () => nativePhotoCameraMethods((await import('@capacitor/camera')).Camera),
  openSystemGallery: signal => Capacitor.getPlatform() === 'ios' ? openIosGallery(signal) : undefined,
  checkCamera: () => Capacitor.getPlatform() === 'ios'
    ? iosGallery.cameraAvailable().then(result => result.available)
    : undefined,
  fetchPhoto: (url, options) => fetch(url, options),
});
