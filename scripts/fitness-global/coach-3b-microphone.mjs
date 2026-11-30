// Simulate device events only in the isolated browser fixture. Keep the
// product's FileReader, encoding, transport and transcript parsing in use.
export async function installMicrophone(page) {
  await page.evaluate(() => {
    if (!window.__homeQA || location.hostname !== '127.0.0.1') throw new Error('Local fixture required');
    const qa = window.__dictationQA = {
      permission: 'allow', bytes: 24, tracks: [], requests: 0, recorders: 0, stops: 0,
      transcript: 'Texto de dictado sintético.', holdResponse: false,
    };
    class Track extends EventTarget {
      kind = 'audio';
      readyState = 'live';
      stop() { this.readyState = 'ended'; qa.stops++; }
    }
    const audioStream = async () => {
      qa.requests++;
      if (qa.permission === 'deny') throw new DOMException('Fixture denied', 'NotAllowedError');
      if (qa.permission === 'missing') throw new DOMException('No device', 'NotFoundError');
      if (qa.permission === 'hold') await new Promise(resolve => { qa.releasePermission = resolve; });
      const track = new Track();
      qa.tracks.push(track);
      return { getTracks: () => [track], getAudioTracks: () => [track] };
    };
    if (!navigator.mediaDevices) Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{}});
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true, value: constraints => constraints.audio
        ? audioStream() : Promise.reject(new DOMException('Synthetic camera denied', 'NotAllowedError')),
    });
    class Recorder extends EventTarget {
      static isTypeSupported(type) { return type === 'audio/webm;codecs=opus'; }
      state = 'inactive';
      constructor(stream, options) {
        super();
        this.stream = stream;
        this.mimeType = options?.mimeType || 'audio/webm';
        qa.recorder = this;
        qa.recorders++;
      }
      emit(event) { this.dispatchEvent(event); this['on' + event.type]?.(event); }
      data() {
        const event = new Event('dataavailable');
        event.data = new Blob([new Uint8Array(qa.bytes)], { type: this.mimeType });
        this.emit(event);
      }
      start() { this.state = 'recording'; this.emit(new Event('start')); }
      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        queueMicrotask(() => { this.data(); this.emit(new Event('stop')); });
      }
    }
    window.MediaRecorder = Recorder;
    qa.interrupt = () => {
      const track = qa.tracks.at(-1);
      qa.recorder.data();
      track.readyState = 'ended';
      const event = new Event('ended');
      track.dispatchEvent(event);
      track.onended?.(event);
    };
    qa.recorderError = () => {
      qa.recorder.state = 'inactive';
      qa.recorder.emit(new Event('error'));
    };
    const localFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.origin !== location.origin || url.pathname !== '/api/ai/chat') return localFetch(input, init);
      const body = JSON.parse(init.body);
      if (body.mode !== 'transcribe') return localFetch(input, init);
      if (qa.offline) {
        qa.rejectedFetches = (qa.rejectedFetches || 0) + 1;
        throw new TypeError('Synthetic network disconnected');
      }
      window.__homeQA.nextAI = { transcript: qa.transcript };
      const response = await localFetch(input, init);
      if (qa.holdResponse) await new Promise(resolve => { qa.releaseResponse = resolve; });
      return response;
    };
  });
}
