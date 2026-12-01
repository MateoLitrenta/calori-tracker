const barCount = 13;
const labels = {
  silent: 'Micrófono sin señal apreciable',
  low: 'Señal baja en el micrófono',
  active: 'Señal presente en el micrófono',
};

/** A silent analysis branch of the recorder's own stream. It never owns the tracks. */
export function watchCoachSignal(stream: MediaStream, meter: SVGSVGElement) {
  const path = meter.querySelector('path');
  const Context = window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!path || !Context) return;

  let context: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let analyser: AnalyserNode | undefined;
  let frame = 0;
  let closed = false;
  function clear() {
    cancelAnimationFrame(frame);
    delete meter.dataset.level;
    meter.removeAttribute('aria-label');
  }
  function release() {
    if (closed) return;
    closed = true;
    clear();
    source?.disconnect();
    analyser?.disconnect();
    if (context) {
      context.onstatechange = null;
      if (context.state !== 'closed') void context.close().catch(() => {});
    }
  }
  try {
    context = new Context();
    source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const history = new Float32Array(barCount);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let previousTime = -Infinity;
    let height = 0;
    let previousPath = '';

    function paint(time: number) {
      if (closed || context?.state !== 'running' || !analyser || !path) return;
      const reduced = motion.matches;
      if (time - previousTime >= (reduced ? 200 : 32)) {
        previousTime = time;
        // The analyser does not connect to a speaker. Samples stay inside this take.
        try { analyser.getFloatTimeDomainData(samples); } catch { release(); return; }
        let energy = 0;
        for (const sample of samples) energy += sample * sample;
        const rms = Math.sqrt(energy / samples.length);
        const target = Math.min(1, Math.max(0, (20 * Math.log10(rms) + 56) / 46));
        height += (target - height) * (target >= height ? .85 : .45);
        const level = height < .035 ? 'silent' : height < .53 ? 'low' : 'active';
        history.copyWithin(0, 1);
        history[barCount - 1] = level === 'silent' ? 0 : height;
        let line = '';
        for (let i = 0; i < barCount; i++) {
          // With reduced motion the silhouette changes only between three fixed levels.
          const amplitude = reduced ? (level === 'silent' ? 0 : level === 'low' ? .27 : .8) : history[i];
          const radius = Math.round(amplitude * 10);
          line += `M${2 + i * 5} ${12 - radius}v${2 * radius + .2}`;
        }
        if (line !== previousPath) { path.setAttribute('d', line); previousPath = line; }
        if (meter.dataset.level !== level) {
          meter.setAttribute('aria-label', labels[level]);
          meter.dataset.level = level;
        }
      }
      frame = requestAnimationFrame(paint);
    }
    function followState() {
      clear();
      history.fill(0);
      height = 0;
      previousTime = -Infinity;
      if (!closed && context?.state === 'running') frame = requestAnimationFrame(paint);
    }
    context.onstatechange = followState;
    followState();
    if (context.state === 'suspended') void context.resume().catch(release);
  } catch { release(); }
  return release;
}
