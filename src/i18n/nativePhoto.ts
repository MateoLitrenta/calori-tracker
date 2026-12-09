import type { NativePhotoResult, NativePhotoSource } from '../lib/nativePhoto.ts';
import type { Language } from './language.ts';

const messages = {
  es: {
    denied: {
      camera: 'No se concedió permiso para la cámara. Revisá los permisos del dispositivo.',
      gallery: 'No se concedió permiso para elegir fotos. Revisá los permisos del dispositivo.',
    },
    unavailable: {
      camera: 'La cámara no está disponible. Podés elegir una foto de la galería.',
      gallery: 'La galería no está disponible en este dispositivo.',
    },
    unsupported: 'Elegí una foto JPG, PNG o WebP.',
    failed: 'No pudimos abrir la foto. Volvé a intentarlo.',
  },
  en: {
    denied: {
      camera: 'Camera access was denied. Check your device permissions.',
      gallery: 'Photo access was denied. Check your device permissions.',
    },
    unavailable: {
      camera: 'The camera is unavailable. You can choose a photo from your gallery.',
      gallery: 'The photo gallery is unavailable on this device.',
    },
    unsupported: 'Choose a JPG, PNG or WebP photo.',
    failed: 'The photo could not be opened. Try again.',
  },
} as const;

export function nativePhotoMessage(
  language: Language,
  source: NativePhotoSource,
  status: Exclude<NativePhotoResult['status'], 'selected' | 'cancelled'>,
): string {
  const copy = messages[language];
  return status === 'denied' || status === 'unavailable' ? copy[status][source] : copy[status];
}
