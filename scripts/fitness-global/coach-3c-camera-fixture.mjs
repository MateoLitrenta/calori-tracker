// Camera input for local Coach QA. The stream comes from a generated canvas.
export function installCoachCamera(page) {
  return page.evaluate(() => {
    const state = { requests: [], streams: [], deny: false, release: null };
    window.__coachCameraQA = state;
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const paint = () => {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#8c624d';
      ctx.fillRect(0, 0, 320, 240);
      for (const [x, y, radius, color] of [
        [160, 118, 106, '#f6ede0'], [160, 118, 88, '#e1c299'], [123, 123, 42, '#d39253'],
        [175, 96, 35, '#60855c'], [199, 134, 27, '#9d4837'], [157, 152, 16, '#60855c'],
      ]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    paint();
    state.png = canvas.toDataURL('image/png').split(',')[1];
    const media = navigator.mediaDevices ?? {};
    if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: media });
    const getUserMedia = media.getUserMedia?.bind(media);
    state.nativeCanvasStream = typeof canvas.captureStream === 'function' && typeof window.MediaStream === 'function';
    if (!state.nativeCanvasStream) {
      const drawImage = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
        return drawImage.call(this, source.srcObject?.testCanvas ?? source, ...args);
      };
    }
    const createStream = () => {
      if (state.nativeCanvasStream) return canvas.captureStream(12);
      // Playwright WebKit builds without MediaStream exercise the actual dialog
      // and capture flow with dimensions, frames and track lifetime from this fixture.
      const track = { readyState: 'live', stop() { this.readyState = 'ended'; } };
      const video = document.querySelector('.chat-camera-frame video');
      if (video) {
        Object.defineProperties(video, {
          srcObject: { value: null, writable: true },
          videoWidth: { value: canvas.width },
          videoHeight: { value: canvas.height },
        });
        video.play = async () => { video.dispatchEvent(new Event('loadedmetadata')); };
      }
      return { testCanvas: canvas, getTracks: () => [track], getVideoTracks: () => [track] };
    };
    Object.defineProperty(media, 'getUserMedia', { configurable: true, value: async constraints => {
      if (!constraints.video) {
        if (getUserMedia) return getUserMedia(constraints);
        throw new DOMException('Only synthetic camera input is available', 'NotSupportedError');
      }
      state.requests.push(constraints);
      if (state.deny) throw new DOMException('Synthetic camera denial', 'NotAllowedError');
      await new Promise(resolve => { state.release = resolve; });
      state.release = null;
      const stream = createStream();
      state.streams.push(stream);
      requestAnimationFrame(paint);
      return stream;
    } });
  });
}
