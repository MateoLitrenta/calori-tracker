export function replaceDictationGlobal(t, object, name, value) {
  const original = Object.getOwnPropertyDescriptor(object, name);
  Object.defineProperty(object, name, { configurable: true, writable: true, value });
  t.after(() => { if (original) Object.defineProperty(object, name, original); else delete object[name]; });
}

export function installDictationDevice(t) {
  const tracks = [], recorders = [];
  const device = { supported: ['audio/webm'], permissionError: null, reads: 0, encoded: 'YQ==',
    permissionGate: null, failStart: false, fileEvent: 'load' };
  class Recorder {
    static isTypeSupported(type) { return device.supported.includes(type); }
    constructor(stream, options) {
      this.mimeType = options?.mimeType ?? 'video/mp4';
      this.state = 'inactive';
      recorders.push(this);
    }
    start() {
      if (device.failStart) throw new DOMException('synthetic', 'NotSupportedError');
      this.state = 'recording';
    }
    stop() { this.state = 'inactive'; queueMicrotask(() => this.onstop?.()); }
    chunk(size = 1) { this.ondataavailable?.({ data: new Blob([new Uint8Array(size)], { type: this.mimeType }) }); }
  }
  const request = async () => {
    device.reads++;
    await device.permissionGate;
    if (device.permissionError) throw new DOMException('synthetic', device.permissionError);
    const track = Object.assign(new EventTarget(), { readyState: 'live', stop() { this.readyState = 'ended'; } });
    tracks.push(track);
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  };
  replaceDictationGlobal(t, window, 'MediaRecorder', Recorder);
  replaceDictationGlobal(t, globalThis, 'MediaRecorder', Recorder);
  replaceDictationGlobal(t, globalThis.navigator, 'mediaDevices', { getUserMedia: request });
  replaceDictationGlobal(t, globalThis, 'FileReader', class {
    readAsDataURL() {
      this.result = 'data:audio/webm;base64,' + device.encoded;
      queueMicrotask(() => this['on' + device.fileEvent]());
    }
  });
  return { device, tracks, recorders };
}
