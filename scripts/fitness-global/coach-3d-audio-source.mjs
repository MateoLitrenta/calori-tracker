import { installMicrophone } from './coach-3b-microphone.mjs';

// Real local Web Audio PCM, synthetic recorder and transcription. No speaker or hardware input.
export async function installSignalSource(page) {
  await installMicrophone(page);
  return page.evaluate(() => {
    const NativeContext = window.AudioContext || window.webkitAudioContext;
    if (typeof NativeContext !== 'function') return false;
    const qa = window.__signalQA = { contexts: [], streams: [], sources: [], requests: 0 };
    window.AudioContext = class extends NativeContext {
      constructor(...args) { super(...args); qa.contexts.push(this); }
    };
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true, value: async constraints => {
        if (!constraints.audio) throw new Error('Expected the dictation stream');
        qa.requests++;
        const context = new NativeContext();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const destination = context.createMediaStreamDestination();
        oscillator.frequency.value = 240;
        gain.gain.value = 0;
        oscillator.connect(gain).connect(destination);
        oscillator.start();
        await context.resume();
        qa.sources.push(context);
        qa.streams.push(destination.stream);
        qa.setGain = value => {
          gain.gain.cancelScheduledValues(context.currentTime);
          gain.gain.setValueAtTime(value, context.currentTime);
        };
        // Deterministic short phrase envelope for the video and stills.
        qa.phrase = () => {
          const now = context.currentTime;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(0, now);
          for (const [index, value] of [0.36,.004,.08,.018,.24,.032,.09,0].entries())
            gain.gain.linearRampToValueAtTime(value, now + (index + 1) * .14);
        };
        return destination.stream;
      },
    });
    return true;
  });
}
