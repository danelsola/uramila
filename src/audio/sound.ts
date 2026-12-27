import type { Rain } from '../sim/config';
import { inflowShape, rainShape } from '../sim/hydrograph';

/**
 * Sonido procedural con Web Audio: todo se genera aquí a partir de ruido filtrado, sin archivos.
 * El contexto se crea con el primer gesto del jugador, como exigen los navegadores.
 */

const STORAGE_KEY = 'ibaiari-soinua';
const FADE_IN = 1.4;
const FADE_OUT = 1.8;

interface Mix {
  /** Siseo de la lluvia, gotas sueltas y cuerpo grave del chaparrón. */
  rain: number;
  drops: number;
  body: number;
  /** Rumor del río cuando va crecido. */
  river: number;
  rumble: number;
  /** Corte de agudos de la lluvia, en Hz: más bajo suena más suave. */
  bright: number;
  /** Segundos de tormenta en los que truena a lo lejos. */
  thunder: readonly number[];
}

const MIX: Record<Rain, Mix> = {
  // Lluvia fina y pareja: sin cuerpo de chaparrón, con el río creciendo poco a poco por debajo.
  zirimiriLuzea: { rain: 0.25, drops: 0.07, body: 0, river: 0.3, rumble: 0, bright: 3600, thunder: [] },
  zaparrada: { rain: 0.34, drops: 0.16, body: 0.16, river: 0.5, rumble: 0, bright: 6500, thunder: [] },
  euriJasa: { rain: 0.42, drops: 0.16, body: 0.34, river: 0.72, rumble: 0.3, bright: 7800, thunder: [13, 27] },
};

type Sample = (channel: Float32Array, rate: number) => void;

/** Ruido rosa (filtro de Paul Kellet): el siseo natural de la lluvia. */
const pink: Sample = (out) => {
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < out.length; i++) {
    const white = Math.random() * 2 - 1;
    a = 0.99765 * a + white * 0.099046;
    b = 0.963 * b + white * 0.2965164;
    c = 0.57 * c + white * 1.0526913;
    out[i] = (a + b + c + white * 0.1848) * 0.2;
  }
};

/** Ruido marrón: el fondo grave del río y del trueno. */
const brown: Sample = (out) => {
  let level = 0;
  for (let i = 0; i < out.length; i++) {
    level = (level + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    out[i] = level * 3.5;
  }
};

/** Gotas: chasquidos muy cortos de tono y fuerza al azar. */
const drops: Sample = (out, rate) => {
  const count = Math.round((out.length / rate) * 70);
  for (let k = 0; k < count; k++) {
    const start = Math.floor(Math.random() * out.length);
    const pitch = (2 * Math.PI * (1400 + 3600 * Math.random())) / rate;
    const decay = rate * (0.002 + 0.006 * Math.random());
    const force = 0.08 + 0.5 * Math.random() ** 3;
    for (let i = 0; i < decay * 6; i++) {
      out[(start + i) % out.length] += force * Math.sin(pitch * i) * Math.exp(-i / decay);
    }
  }
};

/** Muestra estéreo que se repite sin costura: el final se funde con el principio. */
function loopBuffer(ctx: BaseAudioContext, seconds: number, sample: Sample): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(seconds * rate);
  const seam = Math.floor(0.25 * rate);
  const buffer = ctx.createBuffer(2, length, rate);
  for (let side = 0; side < 2; side++) {
    const raw = new Float32Array(length + seam);
    sample(raw, rate);
    for (let i = 0; i < seam; i++) {
      const mix = i / seam;
      raw[i] = raw[i] * Math.sqrt(mix) + raw[length + i] * Math.sqrt(1 - mix);
    }
    buffer.copyToChannel(raw.subarray(0, length), side);
  }
  return buffer;
}

export type Samples = Record<'pink' | 'brown' | 'drops', AudioBuffer>;
export const createSamples = (ctx: BaseAudioContext): Samples => ({
  pink: loopBuffer(ctx, 5, pink),
  brown: loopBuffer(ctx, 7, brown),
  drops: loopBuffer(ctx, 4, drops),
});

export interface StormVoice {
  /** Ajusta las capas al momento `time` de la tormenta. */
  follow: (time: number, at?: number) => void;
  thunder: (at?: number) => void;
  fadeOut: (at?: number) => void;
}

export function createStorm(
  ctx: BaseAudioContext,
  output: AudioNode,
  samples: Samples,
  kind: Rain,
): StormVoice {
  const mix = MIX[kind];
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0, ctx.currentTime);
  bus.gain.linearRampToValueAtTime(1, ctx.currentTime + FADE_IN);
  bus.connect(output);
  const sources: AudioScheduledSourceNode[] = [];

  const filter = (type: BiquadFilterType, frequency: number, q = 0.6): BiquadFilterNode => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  };
  const layer = (buffer: AudioBuffer, speed: number, ...filters: AudioNode[]): AudioParam => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = speed;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    [source, ...filters, gain, bus].reduce((from, to) => from.connect(to));
    source.start();
    sources.push(source);
    return gain.gain;
  };

  const rain = layer(samples.pink, 1, filter('highpass', 600), filter('lowpass', mix.bright));
  const drip = layer(samples.drops, 0.93, filter('lowpass', mix.bright + 800));
  const body = layer(samples.pink, 0.71, filter('highpass', 140), filter('lowpass', 850));
  const current = filter('bandpass', 300, 0.45);
  const river = layer(samples.brown, 1.13, current);
  const rumble = layer(samples.brown, 0.62, filter('lowpass', 105));

  // El río respira: el tono sube y baja despacio.
  const sway = ctx.createOscillator();
  const swayDepth = ctx.createGain();
  sway.frequency.value = 0.23;
  swayDepth.gain.value = 70;
  sway.connect(swayDepth).connect(current.frequency);
  sway.start();
  sources.push(sway);

  return {
    follow: (time, at = ctx.currentTime) => {
      const wet = rainShape(kind, time) ** 0.6;
      // La crecida se oye venir: el río gana fuerza durante la primera mitad de la tormenta.
      // Cuando escampa queda el murmullo, porque el agua sigue bajando.
      const flow = Math.max(inflowShape(kind, time), time > 34 ? 0.35 : 0);
      const swell = flow * Math.min(1, 0.15 + time / 24);
      const glide = 0.35;
      rain.setTargetAtTime(mix.rain * wet, at, glide);
      drip.setTargetAtTime(mix.drops * wet, at, glide);
      body.setTargetAtTime(mix.body * wet * wet, at, glide);
      river.setTargetAtTime(mix.river * swell, at, glide);
      rumble.setTargetAtTime(mix.rumble * swell, at, glide);
    },
    thunder: (at = ctx.currentTime) => {
      const source = ctx.createBufferSource();
      source.buffer = samples.brown;
      source.playbackRate.value = 0.55;
      const low = filter('lowpass', 130);
      low.frequency.setValueAtTime(130, at);
      low.frequency.exponentialRampToValueAtTime(55, at + 4);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.5, at + 0.35);
      gain.gain.linearRampToValueAtTime(0.22, at + 0.9);
      gain.gain.linearRampToValueAtTime(0.38, at + 1.4);
      gain.gain.linearRampToValueAtTime(0, at + 4.5);
      source.connect(low).connect(gain).connect(bus);
      source.start(at, Math.random() * 2);
      source.stop(at + 4.6);
    },
    fadeOut: (at = ctx.currentTime) => {
      bus.gain.cancelScheduledValues(at);
      bus.gain.setTargetAtTime(0, at, FADE_OUT / 4);
      for (const source of sources) source.stop(at + FADE_OUT + 0.4);
      sources[0].onended = () => bus.disconnect();
    },
  };
}

/** Toque de madera y papel: un golpe grave muy breve con un roce encima. */
export function playTap(ctx: BaseAudioContext, output: AudioNode, samples: Samples, added: boolean): void {
  const at = ctx.currentTime;
  const knock = ctx.createOscillator();
  const knockGain = ctx.createGain();
  knock.type = 'triangle';
  knock.frequency.setValueAtTime(added ? 340 : 250, at);
  knock.frequency.exponentialRampToValueAtTime(added ? 175 : 120, at + 0.06);
  knockGain.gain.setValueAtTime(0, at);
  knockGain.gain.linearRampToValueAtTime(0.22, at + 0.003);
  knockGain.gain.exponentialRampToValueAtTime(0.001, at + 0.11);
  knock.connect(knockGain).connect(output);
  knock.start(at);
  knock.stop(at + 0.12);

  const paper = ctx.createBufferSource();
  paper.buffer = samples.pink;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = added ? 2300 : 1600;
  band.Q.value = 0.9;
  const paperGain = ctx.createGain();
  paperGain.gain.setValueAtTime(0, at);
  paperGain.gain.linearRampToValueAtTime(0.3, at + 0.002);
  paperGain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
  paper.connect(band).connect(paperGain).connect(output);
  paper.start(at, Math.random() * 3);
  paper.stop(at + 0.06);
}

export interface Sound {
  isOn: () => boolean;
  setOn: (on: boolean) => void;
  /** Clic al colocar (o girar) una pieza, o al quitarla. */
  tap: (added: boolean) => void;
  startStorm: (rain: Rain) => void;
  followStorm: (time: number) => void;
  endStorm: () => void;
  setPaused: (paused: boolean) => void;
}

function savedOn(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function createSound(): Sound {
  let on = savedOn();
  let ready: { ctx: AudioContext; master: GainNode; samples: Samples } | null = null;
  let storm: { voice: StormVoice; thunder: number[] } | null = null;

  /** Solo se llama desde un gesto. Sin Web Audio, el juego sigue en silencio. */
  const wake = (): typeof ready => {
    if (!ready) {
      try {
        const ctx = new AudioContext();
        const master = ctx.createGain();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -10;
        limiter.ratio.value = 6;
        master.gain.value = on ? 1 : 0;
        master.connect(limiter).connect(ctx.destination);
        ready = { ctx, master, samples: createSamples(ctx) };
      } catch {
        return null;
      }
    }
    if (ready.ctx.state !== 'running') void ready.ctx.resume();
    return ready;
  };
  const endStorm = (): void => {
    storm?.voice.fadeOut();
    storm = null;
  };

  return {
    isOn: () => on,
    setOn: (value) => {
      on = value;
      try {
        localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off');
      } catch {
        // Sin almacenamiento, la preferencia dura lo que dure la visita.
      }
      if (value) wake();
      ready?.master.gain.setTargetAtTime(value ? 1 : 0, ready.ctx.currentTime, 0.08);
    },
    tap: (added) => {
      const audio = on ? wake() : null;
      if (audio) playTap(audio.ctx, audio.master, audio.samples, added);
    },
    startStorm: (rain) => {
      // También en silencio: así el botón devuelve el sonido a mitad de la tormenta.
      endStorm();
      const audio = wake();
      if (!audio) return;
      const voice = createStorm(audio.ctx, audio.master, audio.samples, rain);
      voice.follow(0);
      storm = { voice, thunder: [...MIX[rain].thunder] };
    },
    followStorm: (time) => {
      if (!storm) return;
      storm.voice.follow(time);
      if (storm.thunder.length > 0 && time >= storm.thunder[0]) {
        storm.thunder.shift();
        storm.voice.thunder();
      }
    },
    endStorm,
    setPaused: (paused) => {
      if (!ready) return;
      void (paused ? ready.ctx.suspend() : ready.ctx.resume());
    },
  };
}
