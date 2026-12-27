// A sound track for animated drawings. Only the host supplies audio bytes.
// Times are milliseconds on the drawing's media clock, never wall-clock delays.
const SketchlingEffects = (() => {
  'use strict';
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const key = value => typeof value === 'string' && /^[a-zA-Z][\w.-]{0,63}$/.test(value);
  const level = v => Number.isFinite(v) && v >= 0 && v <= 1;

  function compile(bindings, events, bank) {
    const cues = [], issues = [], seen = new Set();
    if (!Array.isArray(bindings) || bindings.length > 64) {
      return {cues, issues: ['Expected up to 64 sound bindings']};
    }
    bindings.forEach((binding, i) => {
      const reject = reason => issues.push('effects[' + i + '] ' + reason);
      if (!binding || typeof binding !== 'object' ||
          Object.keys(binding).some(k => !['event','sound','when','gain'].includes(k))) {
        return reject('unexpected fields');
      }
      const {event, sound, when = 'start', gain = 1} = binding;
      if (!key(event) || !own(events, event)) return reject('unknown event');
      if (!key(sound) || !own(bank, sound)) return reject('unknown sound');
      if (!['start','end','during'].includes(when) || !level(gain)) return reject('invalid timing or gain');
      const {start, stop} = events[event] || {};
      if (!Number.isFinite(start) || start < 0 ||
          (when !== 'start' && (!Number.isFinite(stop) || stop <= start))) {
        return reject('unresolved event time');
      }
      if (when === 'during' && !bank[sound].loopable) return reject('sound is not loopable');
      const id = event + ':' + when;
      if (seen.has(id)) return reject('duplicate event edge');
      seen.add(id);
      cues.push({id, sound, gain, start: when === 'end' ? stop : start,
        stop: when === 'during' ? stop : null});
    });
    return {cues: cues.sort((a,b) => a.start - b.start), issues};
  }

  // Traversal can produce a sound. Rendering a frame, including after a seek,
  // cannot. Drop missed transients after a long stall instead of playing a burst.
  function at(cues, previous, now, rate) {
    return cues.filter(c => c.start <= now && (c.stop === null
      ? previous < c.start && now - c.start <= 100 * rate
      : now < c.stop));
  }

  const defaultVolume = 0.22;
  function create(bank, {volume = defaultVolume, onError = () => {}} = {}) {
    let context, bus, ready, disposed = false, muted = false;
    let media, cues = [], previous = 0, lastWord = -1, running = false, detach, generation = 0;
    const buffers = new Map(), active = new Map();
    if (!level(volume)) throw new RangeError('Invalid effects volume');

    // Call from a play or audition gesture. Audio failures never block speech.
    async function unlock() {
      if (disposed || muted) return false;
      try {
        if (!context) {
          context = new AudioContext({latencyHint: 'interactive'});
          bus = context.createGain();
          bus.gain.value = volume;
          bus.connect(context.destination);
          ready = Promise.all(Object.entries(bank).map(async ([id, asset]) => {
            try {
              const bytes = Uint8Array.from(atob(asset.base64), c => c.charCodeAt(0));
              const buffer = await context.decodeAudioData(bytes.buffer);
              if (!disposed) buffers.set(id, buffer);
            } catch { onError('Cannot decode sound ' + id); }
          }));
        }
        if (context.state === 'suspended') await context.resume();
        await ready;
        return !disposed && context.state === 'running' && buffers.size > 0;
      } catch { onError('Sound effects unavailable'); return false; }
    }

    function stop(id) {
      const voice = active.get(id);
      if (!voice) return;
      active.delete(id);
      const t = context.currentTime;
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setTargetAtTime(0, t, .003);
      voice.node.stop(t + .016);
    }
    function silence() {
      generation++;
      for (const id of active.keys()) stop(id);
    }
    function play(cue, now, rate) {
      const buffer = buffers.get(cue.sound);
      if (!buffer || muted || !volume || !cue.gain || active.has(cue.id) ||
          active.size >= 2 || context.state !== 'running') return;
      const node = context.createBufferSource(), gain = context.createGain();
      node.buffer = buffer;
      gain.gain.value = cue.gain;
      node.connect(gain).connect(bus);
      const voice = {node, gain, loop: cue.stop !== null, stop: cue.stop};
      active.set(cue.id, voice);
      node.onended = () => {
        if (active.get(cue.id) === voice) active.delete(cue.id);
        node.disconnect();
        gain.disconnect();
      };
      if (voice.loop) {
        node.loop = true;
        node.playbackRate.value = rate;
        const t = context.currentTime, end = t + (cue.stop - now) / (1000 * rate);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(cue.gain, Math.min(t + .008, (t + end) / 2));
        gain.gain.setValueAtTime(cue.gain, Math.max((t + end) / 2, end - .012));
        gain.gain.linearRampToValueAtTime(0, end);
        node.start(t, ((now - cue.start) / 1000) % buffer.duration);
        node.stop(end);
      } else node.start();
    }

    function advance() {
      if (!media || !running || media.paused || media.seeking || media.ended) return;
      const now = media.currentTime * 1000, rate = media.playbackRate;
      if (!Number.isFinite(now) || !(rate > 0)) return;
      if (now < previous) { silence(); previous = now; }
      const due = at(cues, previous, now, rate);
      previous = now;
      for (const [id, v] of active) if (v.loop && !due.some(c => c.id === id)) stop(id);
      for (const cue of due) play(cue, now, rate);
    }

    // Live narration arrives one word at a time, without a playing media
    // element. Fire only the cue for this word, never catch up on skipped words.
    function spoken(ms) {
      if (disposed || ms <= lastWord) return;
      lastWord = ms;
      for (const [id, v] of active) if (v.loop && ms >= v.stop) stop(id);
      for (const cue of cues) if (cue.start === ms) play(cue, ms, 1);
    }

    function bind(element, events, effects = []) {
      if (disposed) throw new Error('Effects player disposed');
      detach?.();
      silence();
      const compiled = compile(effects, events, bank);
      cues = compiled.cues;
      media = element;
      previous = media.currentTime === 0 ? -1 : media.currentTime * 1000;
      running = !media.paused && !media.seeking;
      const pause = () => { running = false; silence(); };
      const restart = () => {
        running = true;
        if (media.currentTime === 0) previous = -1;
        advance();
      };
      const seeked = () => {
        previous = media.currentTime === 0 ? -1 : media.currentTime * 1000;
        running = !media.paused && media.readyState >= 3;
      };
      const handlers = {
        play: () => stop('preview'), playing: restart, seeking: pause, seeked, pause, waiting: pause, ended: pause,
        emptied: pause, error: pause, ratechange: () => {
          for (const [id, v] of active) if (v.loop) stop(id);
          advance();
        }
      };
      for (const [name, fn] of Object.entries(handlers)) media.addEventListener(name, fn);
      detach = () => {
        for (const [name, fn] of Object.entries(handlers)) element.removeEventListener(name, fn);
        media = null;
      };
      return compiled;
    }
    async function accent(sound, gain = 1) {
      if (!own(bank, sound) || !level(gain) || muted || (media && !media.paused)) return;
      silence();
      const token = generation;
      if (await unlock() && token === generation && (!media || media.paused)) {
        play({id:'preview', sound, gain, stop:null}, 0, 1);
      }
    }
    return {
      unlock, bind, advance, preview:accent, accent, spoken, silence,
      beginSpeech() { silence(); lastWord = -1; },
      setMuted(value) { muted = !!value; if (muted) silence(); },
      setVolume(value) {
        if (!level(value)) throw new RangeError('Invalid effects volume');
        volume = value;
        if (bus) bus.gain.setTargetAtTime(value, context.currentTime, .006);
      },
      dispose() {
        disposed = true;
        detach?.();
        silence();
        buffers.clear();
        return context?.close();
      }
    };
  }
  return {compile, at, create, defaultVolume};
})();
if (typeof module !== 'undefined') module.exports = SketchlingEffects;
