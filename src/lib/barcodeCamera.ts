export type BarcodeCameraFailure = 'denied' | 'unavailable';

export function barcodeCameraFailure(error: unknown): BarcodeCameraFailure {
  return error instanceof Error && ['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(error.name)
    ? 'denied' : 'unavailable';
}

async function productFrameReader(video: HTMLVideoElement) {
  const { createProductBarcodeDecoder } = await import('./productBarcodeDecoder.ts');
  const decode = createProductBarcodeDecoder();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Camera frame reader is unavailable');
  let grayscale = new Uint8ClampedArray(0);
  return () => {
    if (!video.videoWidth || !video.videoHeight) return null;
    const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    if (canvas.width !== width || canvas.height !== height || !grayscale.length) {
      canvas.width = width;
      canvas.height = height;
      grayscale = new Uint8ClampedArray(width * height);
    }
    context.drawImage(video, 0, 0, width, height);
    const rgba = context.getImageData(0, 0, width, height).data;
    for (let pixel = 0, offset = 0; pixel < grayscale.length; pixel++, offset += 4) {
      grayscale[pixel] = (306 * rgba[offset] + 601 * rgba[offset + 1] + 117 * rgba[offset + 2]) >> 10;
    }
    return decode(grayscale, width, height);
  };
}

function waitForBarcode(read: () => string | null, stream: MediaStream, signal: AbortSignal): Promise<string | null> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    };
    const cancel = () => { cleanup(); resolve(null); };
    if (signal.aborted) { cancel(); return; }
    signal.addEventListener('abort', cancel, { once: true });
    function frame() {
      try {
        if (!stream.active) throw new Error('Camera stream ended');
        const barcode = read();
        if (barcode) { cleanup(); resolve(barcode); }
        else timer = setTimeout(frame, 160);
      } catch (error) { cleanup(); reject(error); }
    }
    frame();
  });
}

/** The caller owns cancellation. Camera frames stay inside the local video/canvas. */
export async function scanProductBarcode(video: HTMLVideoElement, signal: AbortSignal, onPreview: () => void) {
  if (signal.aborted) return null;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera is unavailable');
  let stream: MediaStream | null = null;
  const release = () => {
    if (!stream) return;
    if (video.srcObject === stream) {
      video.pause();
      video.srcObject = null;
    }
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  };
  signal.addEventListener('abort', release, { once: true });
  try {
    const opened = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
    });
    stream = opened;
    if (signal.aborted) return null;
    video.srcObject = opened;
    await video.play();
    if (signal.aborted) return null;
    const read = await productFrameReader(video);
    if (signal.aborted) return null;
    onPreview();
    return await waitForBarcode(read, opened, signal);
  } catch (error) {
    if (signal.aborted) return null;
    throw error;
  } finally {
    signal.removeEventListener('abort', release);
    release();
  }
}
