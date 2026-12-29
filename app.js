const STORAGE_KEY = "yearly-trivia-game-v1";
const MAX_SOUND_GAIN = 4;
const MAX_PLAYERS = 8;
const MAX_CATEGORIES = 6;
const SKAAL_TILE_COUNT = 3;
const SKAAL_CLINK_AT = .55;
const SCORE_FEEDBACK_MS = 3200;
const PLAYER_COLORS = ["#3478db", "#d94b73", "#258568", "#8957c7", "#e58a24", "#218a9b", "#d3ac24", "#76513b"];
const PLAYER_COLOR_NAMES = ["Blå", "Rød", "Grøn", "Lilla", "Orange", "Turkis", "Gul", "Brun"];

let clueTimerId = null;
let clueImageObserver = null;
let audioContext = null;
let masterGain = null;

const SOUND_PATTERNS = {
  select: [
    { delay: 0, frequency: 660, duration: .12, volume: .045 },
    { delay: .025, frequency: 990, duration: .18, volume: .022 }
  ],
  start: [
    { delay: 0, frequency: 262, duration: .3, volume: .035 },
    { delay: .06, frequency: 392, duration: .32, volume: .035 },
    { delay: .12, frequency: 523, duration: .42 },
    { delay: .12, frequency: 659, duration: .42, volume: .025 }
  ],
  reveal: [
    { delay: 0, frequency: 392, duration: .3, volume: .03, attack: .04 },
    { delay: .07, frequency: 587, duration: .34, volume: .035 },
    { delay: .14, frequency: 784, duration: .4, volume: .045 }
  ],
  correct: [
    { delay: 0, frequency: 523, duration: .38, volume: .045 },
    { delay: .035, frequency: 659, duration: .38, volume: .035 },
    { delay: .07, frequency: 784, duration: .42, volume: .035 },
    { delay: .17, frequency: 1047, duration: .4, volume: .025 }
  ],
  wrong: [
    { delay: 0, frequency: 294, endFrequency: 262, duration: .28, volume: .05, attack: .025 },
    { delay: .09, frequency: 220, duration: .34, volume: .035, attack: .03 }
  ],
  pass: [
    { delay: 0, frequency: 440, duration: .18, volume: .04 },
    { delay: .09, frequency: 330, duration: .25, volume: .035 }
  ],
  timeout: [
    { delay: 0, frequency: 330, duration: .28, volume: .04, attack: .025 },
    { delay: .16, frequency: 262, duration: .32, volume: .04 },
    { delay: .32, frequency: 196, duration: .42, volume: .045, attack: .03 }
  ],
  tick: [
    { delay: 0, frequency: 880, duration: .055, volume: .025, attack: .006 }
  ],
  skaal: [],
  buzz: [
    { delay: 0, frequency: 784, duration: .14, volume: .05, attack: .005 },
    { delay: .07, frequency: 1175, duration: .14, volume: .05, attack: .005 },
    { delay: .14, frequency: 1568, duration: .36, volume: .045, attack: .005 }
  ],
  victory: [
    { delay: 0, frequency: 392, duration: .3, volume: .04 },
    { delay: 0, frequency: 494, duration: .3, volume: .025 },
    { delay: .18, frequency: 440, duration: .32, volume: .04 },
    { delay: .18, frequency: 587, duration: .32, volume: .025 },
    { delay: .36, frequency: 523, duration: .65, volume: .045, attack: .025 },
    { delay: .36, frequency: 659, duration: .65, volume: .035, attack: .025 },
    { delay: .36, frequency: 784, duration: .65, volume: .035, attack: .025 },
    { delay: .46, frequency: 1047, duration: .55, volume: .025 }
  ]
};

const QUIZ_DATA_CORRECTIONS = {
  "Hvad hedder NASAs nuværende måne missioner": {
    clue: "Hvad hedder NASAs måneprogram for bemandede missioner tilbage til Månen?",
    source: "https://www.nasa.gov/mission/artemis-ii/"
  },
  "Hvad hedder NASAs måneprogram for bemandede missioner tilbage til Månen?": {
    source: "https://www.nasa.gov/mission/artemis-ii/"
  },
  "Hvilken skuespiller spiller Spider-Man i filmen Spider-Man: Brand New Day fra 2026?": {
    source: "https://www.marvel.com/movies/spider-man-brand-new-day"
  },
  "Hvilken instruktør stod bag filmen The Odyssey, der fik premiere i 2026?": {
    source: "https://prodes.universalpictures.com/micro/la-odisea"
  },
  "Hvilket robotfirma præsenterede i 2026 en ny elektrisk udgave af sin menneskelignende robot Atlas?": {
    source: "https://bostondynamics.com/blog/boston-dynamics-unveils-new-atlas-robot-to-revolutionize-industry/"
  },
  "Hvilket land besejrede Danmark i finalen ved herrernes håndbold-EM 2026?": {
    clue: "Hvilket land blev besejret af Danmark i finalen ved herrernes håndbold-EM 2026?",
    source: "https://ehfeuro.eurohandball.com/men/2026/news/en/after-14-years-denmark-are-ehf-euro-champions-again/"
  },
  "Hvilket land blev besejret af Danmark i finalen ved herrernes håndbold-EM 2026?": {
    source: "https://ehfeuro.eurohandball.com/men/2026/news/en/after-14-years-denmark-are-ehf-euro-champions-again/"
  },
  "Hvilken cykelrytter vandt Tour de France 2026 foran Jonas Vingegaard?": {
    clue: "Hvilken cykelrytter vandt Tour de France 2026?"
  },
  "Hvilken cykelrytter vandt Tour de France 2026?": {
    source: "https://www.letour.fr/en/news/2026/van-der-poel-and-pogacar-illuminate-paris/1356643?stage=21&stageType=stage"
  }
};

let photoMigrationNotice = "";
let state = loadState();

function soundVolume() {
  if (state.soundEnabled === false) return 0;
  const volume = state.soundVolume;
  return Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : 100;
}

function soundsEnabled() {
  return soundVolume() > 0;
}

function getAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioContext || audioContext.state === "closed") {
    audioContext = new AudioContextClass();
    masterGain = createMasterChain(audioContext);
  }
  return audioContext;
}

function createMasterChain(context) {
  const gain = context.createGain();
  const limiter = context.createDynamicsCompressor();
  gain.gain.value = soundVolume() / 100 * MAX_SOUND_GAIN;
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = .003;
  limiter.release.value = .2;
  gain.connect(limiter);
  limiter.connect(context.destination);
  return gain;
}

let activeCrowd = null;
const crowdAssetCache = new WeakMap();

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function crowdAssets(context) {
  let assets = crowdAssetCache.get(context);
  if (assets) return assets;
  const rate = context.sampleRate;
  const noise = context.createBuffer(1, rate * 2, rate);
  const noiseData = noise.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;

  const room = context.createBuffer(2, Math.ceil(rate * 1.8), rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = room.getChannelData(channel);
    let darkened = 0;
    for (let i = 0; i < data.length; i++) {
      const time = i / rate;
      darkened += .3 * ((Math.random() * 2 - 1) - darkened);
      data[i] = time < .015 ? 0 : darkened * Math.exp(-time / .45);
    }
  }
  assets = { noise, room };
  crowdAssetCache.set(context, assets);
  return assets;
}

function createCrowdBus(context, startsAt, duration) {
  if (activeCrowd && activeCrowd.context === context) {
    activeCrowd.gain.cancelScheduledValues(startsAt);
    activeCrowd.gain.setTargetAtTime(0, startsAt, .06);
  }
  const bus = context.createGain();
  const dry = context.createGain();
  const room = context.createConvolver();
  const wet = context.createGain();
  dry.gain.value = .85;
  room.buffer = crowdAssets(context).room;
  wet.gain.value = .5;
  bus.connect(dry);
  dry.connect(masterGain);
  bus.connect(room);
  room.connect(wet);
  wet.connect(masterGain);
  setTimeout(() => [bus, dry, room, wet].forEach(node => node.disconnect()),
    (startsAt - context.currentTime + duration + 2.5) * 1000);
  activeCrowd = bus;
  return bus;
}

function stopAndRelease(source, stopsAt, nodes) {
  source.stop(stopsAt);
  source.addEventListener("ended", () => nodes.forEach(node => node.disconnect()), { once: true });
}

const CROWD_VOWELS = {
  yeah: { from: [320, 2200, 2900], to: [760, 1250, 2600] },
  woo: { from: [320, 760, 2300], to: [640, 1100, 2500] },
  ah: { from: [720, 1150, 2600] },
  boo: { from: [330, 820, 2300], to: [370, 760, 2250] },
  eww: { from: [400, 1800, 2500], to: [380, 950, 2400] },
  aw: { from: [660, 1050, 2500], to: [560, 900, 2400] }
};
const FORMANT_LEVELS = [1, .55, .22];
const FORMANT_Q = [5, 9, 12];

function crowdVoice(context, bus, startsAt, voice) {
  const { frequency, duration, contour, vowel, volume, breath } = voice;
  const nodes = [];
  const create = node => { nodes.push(node); return node; };
  const source = create(context.createOscillator());
  const soften = create(context.createBiquadFilter());
  const air = create(context.createBufferSource());
  const airLevel = create(context.createGain());
  const wobble = create(context.createOscillator());
  const wobbleDepth = create(context.createGain());
  const drift = create(context.createOscillator());
  const driftDepth = create(context.createGain());
  const envelope = create(context.createGain());
  const panner = create(context.createStereoPanner());
  const endsAt = startsAt + duration;

  source.type = "sawtooth";
  let previousAt = 0;
  contour.forEach(([at, ratio], index) => {
    const pointAt = index === 0 ? 0 : Math.min(1, Math.max(previousAt + .02, at * randomBetween(.85, 1.15)));
    const pitch = frequency * ratio * randomBetween(.96, 1.04);
    if (index === 0) source.frequency.setValueAtTime(pitch, startsAt);
    else source.frequency.linearRampToValueAtTime(pitch, startsAt + pointAt * duration);
    previousAt = pointAt;
  });
  wobble.frequency.value = randomBetween(4, 6.5);
  wobbleDepth.gain.value = frequency * randomBetween(.01, .03);
  drift.frequency.value = randomBetween(.5, 1.6);
  driftDepth.gain.value = frequency * randomBetween(.02, .05);
  wobble.connect(wobbleDepth);
  wobbleDepth.connect(source.frequency);
  drift.connect(driftDepth);
  driftDepth.connect(source.frequency);

  soften.type = "lowpass";
  soften.frequency.value = randomBetween(2400, 3800);
  source.connect(soften);
  air.buffer = crowdAssets(context).noise;
  air.loop = true;
  airLevel.gain.value = breath;
  air.connect(airLevel);

  const shift = randomBetween(.92, 1.08);
  const morphAt = startsAt + randomBetween(.15, .4);
  vowel.from.forEach((from, index) => {
    const filter = create(context.createBiquadFilter());
    const level = create(context.createGain());
    filter.type = "bandpass";
    filter.Q.value = FORMANT_Q[index];
    filter.frequency.setValueAtTime(from * shift, startsAt);
    filter.frequency.linearRampToValueAtTime((vowel.to?.[index] ?? from) * shift, morphAt);
    level.gain.value = FORMANT_LEVELS[index];
    soften.connect(filter);
    airLevel.connect(filter);
    filter.connect(level);
    level.connect(envelope);
  });

  envelope.gain.setValueAtTime(.0001, startsAt);
  envelope.gain.exponentialRampToValueAtTime(volume, startsAt + randomBetween(.04, .12));
  envelope.gain.linearRampToValueAtTime(volume * randomBetween(.75, 1.1), startsAt + duration * randomBetween(.45, .65));
  envelope.gain.exponentialRampToValueAtTime(.0001, endsAt);
  panner.pan.value = randomBetween(-.8, .8);
  envelope.connect(panner);
  panner.connect(bus);

  source.start(startsAt);
  air.start(startsAt, randomBetween(0, 1.5));
  wobble.start(startsAt);
  drift.start(startsAt);
  [air, wobble, drift].forEach(node => node.stop(endsAt + .05));
  stopAndRelease(source, endsAt + .05, nodes);
}

function applause(context, bus, startsAt, duration, clappers, volume) {
  const rate = context.sampleRate;
  const length = Math.ceil(duration * rate);
  const buffer = context.createBuffer(2, length, rate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const clapSamples = Math.round(.045 * rate);

  for (let clapper = 0; clapper < clappers; clapper++) {
    const tone = randomBetween(700, 2600);
    const radius = Math.exp(-Math.PI * randomBetween(350, 900) / rate);
    const a1 = 2 * radius * Math.cos(2 * Math.PI * tone / rate);
    const a2 = -radius * radius;
    const decay = randomBetween(.004, .011) * rate;
    const pan = Math.random() * Math.PI / 2;
    const loudness = randomBetween(.4, 1) * (1 - radius) * 3 / Math.sqrt(clappers);
    const leftLevel = Math.cos(pan) * loudness;
    const rightLevel = Math.sin(pan) * loudness;
    const interval = 1 / randomBetween(3.5, 6.5);
    const stopsAt = duration - randomBetween(0, duration * .4);
    for (let time = randomBetween(0, .35); time < stopsAt; time += interval * randomBetween(.85, 1.15)) {
      const offset = Math.floor(time * rate);
      const strength = randomBetween(.6, 1);
      let previous = 0;
      let beforePrevious = 0;
      for (let i = 0; i < clapSamples && offset + i < length; i++) {
        const sample = (Math.random() * 2 - 1) * Math.exp(-i / decay) + a1 * previous + a2 * beforePrevious;
        beforePrevious = previous;
        previous = sample;
        left[offset + i] += sample * strength * leftLevel;
        right[offset + i] += sample * strength * rightLevel;
      }
    }
  }

  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = buffer;
  filter.type = "highpass";
  filter.frequency.value = 250;
  envelope.gain.setValueAtTime(.0001, startsAt);
  envelope.gain.exponentialRampToValueAtTime(volume, startsAt + .15);
  envelope.gain.setValueAtTime(volume, startsAt + duration * .6);
  envelope.gain.exponentialRampToValueAtTime(.0001, startsAt + duration);
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(bus);
  source.start(startsAt);
  stopAndRelease(source, startsAt + duration, [source, filter, envelope]);
}

function crowdRoar(context, bus, startsAt, duration, center, volume) {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = crowdAssets(context).noise;
  source.loop = true;
  filter.type = "bandpass";
  filter.frequency.value = center;
  filter.Q.value = .7;
  envelope.gain.setValueAtTime(.0001, startsAt);
  envelope.gain.exponentialRampToValueAtTime(volume, startsAt + .2);
  envelope.gain.setValueAtTime(volume, startsAt + duration * .5);
  envelope.gain.exponentialRampToValueAtTime(.0001, startsAt + duration);
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(bus);
  source.start(startsAt, randomBetween(0, 1.5));
  stopAndRelease(source, startsAt + duration, [source, filter, envelope]);
}

function whistle(context, bus, startsAt, volume) {
  const pitch = randomBetween(.9, 1.1);
  [[0, .22, 1200, 2600, 2500], [.32, .55, 1000, 2900, 1400]].forEach(([delay, length, from, peak, to]) => {
    const at = startsAt + delay;
    const tone = context.createOscillator();
    const vibrato = context.createOscillator();
    const vibratoDepth = context.createGain();
    const breath = context.createBufferSource();
    const breathBand = context.createBiquadFilter();
    const breathLevel = context.createGain();
    const envelope = context.createGain();
    const glide = param => {
      param.setValueAtTime(from * pitch, at);
      param.exponentialRampToValueAtTime(peak * pitch, at + length * .4);
      param.exponentialRampToValueAtTime(to * pitch, at + length);
    };

    tone.type = "sine";
    glide(tone.frequency);
    vibrato.frequency.value = 7;
    vibratoDepth.gain.value = 25;
    vibrato.connect(vibratoDepth);
    vibratoDepth.connect(tone.frequency);
    breath.buffer = crowdAssets(context).noise;
    breathBand.type = "bandpass";
    breathBand.Q.value = 25;
    glide(breathBand.frequency);
    breathLevel.gain.value = 1.5;
    breath.connect(breathBand);
    breathBand.connect(breathLevel);
    breathLevel.connect(envelope);
    tone.connect(envelope);
    envelope.gain.setValueAtTime(.0001, at);
    envelope.gain.exponentialRampToValueAtTime(volume, at + .03);
    envelope.gain.setValueAtTime(volume, at + length * .7);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + length);
    envelope.connect(bus);

    tone.start(at);
    vibrato.start(at);
    breath.start(at, randomBetween(0, 1.2));
    [vibrato, breath].forEach(node => node.stop(at + length + .02));
    stopAndRelease(tone, at + length + .02, [tone, vibrato, vibratoDepth, breath, breathBand, breathLevel, envelope]);
  });
}

const CHEER_CONTOUR = [[0, .82], [.15, 1.2], [.5, 1.1], [.75, 1.16], [1, .9]];

const CROWD_SOUNDS = {
  correct: { delay: .12, duration: 2.4, voices: 14, pitches: [[170, 280], [260, 480]],
    vowels: ["yeah", "woo", "ah", "yeah"], contour: CHEER_CONTOUR, breath: .12,
    roar: [900, .05], clappers: 22, claps: .3, whistles: 1 },
  victory: { delay: .3, duration: 3.6, voices: 22, pitches: [[160, 280], [250, 500]],
    vowels: ["yeah", "woo", "ah", "yeah"], contour: CHEER_CONTOUR, breath: .12,
    roar: [900, .07], clappers: 36, claps: .32, whistles: 2 },
  wrong: { delay: .08, duration: 2.2, voices: 14, pitches: [[90, 150], [150, 230]], level: 1.45,
    vowels: ["boo", "boo", "boo", "eww"], contour: [[0, .95], [.15, 1.05], [.7, .95], [1, .8]], breath: .2,
    roar: [400, .05] },
  timeout: { delay: .25, duration: 1.7, voices: 10, pitches: [[150, 230], [230, 360]], level: .65,
    vowels: ["aw"], contour: [[0, 1.15], [.25, 1.08], [1, .72]], breath: .15 },
  skaal: { delay: .8, duration: 1.5, voices: 16, pitches: [[150, 260], [240, 420]],
    vowels: ["aw", "aw", "aw", "yeah"], contour: [[0, .9], [.12, 1.15], [.7, 1.1], [1, .85]], breath: .14,
    roar: [800, .04], clappers: 14, claps: .22, whistles: 1 }
};

const GLASS_PARTIALS = [[1, 1, 1.3], [2.32, .5, .8], [4.25, .22, .45], [6.63, .1, .25]];

function playGlassClink(context, at) {
  const room = context.createConvolver();
  const wet = context.createGain();
  room.buffer = crowdAssets(context).room;
  wet.gain.value = .35;
  room.connect(wet);
  wet.connect(masterGain);
  [1880, 2010].forEach((base, glass) => {
    const strike = at + glass * .004;
    GLASS_PARTIALS.forEach(([ratio, level, decay]) => {
      const tone = context.createOscillator();
      const envelope = context.createGain();
      tone.frequency.value = base * ratio * randomBetween(.998, 1.002);
      envelope.gain.value = 0;
      envelope.gain.setValueAtTime(.0001, strike);
      envelope.gain.exponentialRampToValueAtTime(.028 * level, strike + .002);
      envelope.gain.exponentialRampToValueAtTime(.0001, strike + decay);
      tone.connect(envelope);
      envelope.connect(masterGain);
      envelope.connect(room);
      tone.start(strike);
      stopAndRelease(tone, strike + decay + .02, [tone, envelope]);
    });
  });

  const tick = context.createBufferSource();
  const tickFilter = context.createBiquadFilter();
  const tickLevel = context.createGain();
  tick.buffer = crowdAssets(context).noise;
  tickFilter.type = "highpass";
  tickFilter.frequency.value = 3500;
  tickLevel.gain.value = 0;
  tickLevel.gain.setValueAtTime(.05, at);
  tickLevel.gain.exponentialRampToValueAtTime(.0001, at + .02);
  tick.connect(tickFilter);
  tickFilter.connect(tickLevel);
  tickLevel.connect(masterGain);
  tick.start(at, randomBetween(0, 1.5));
  stopAndRelease(tick, at + .03, [tick, tickFilter, tickLevel]);

  const fizz = context.createBufferSource();
  const fizzFilter = context.createBiquadFilter();
  const fizzLevel = context.createGain();
  fizz.buffer = crowdAssets(context).noise;
  fizz.loop = true;
  fizzFilter.type = "highpass";
  fizzFilter.frequency.value = 6000;
  fizzLevel.gain.value = 0;
  fizzLevel.gain.setValueAtTime(.0001, at - .45);
  fizzLevel.gain.exponentialRampToValueAtTime(.006, at - .2);
  fizzLevel.gain.setValueAtTime(.006, at + .9);
  fizzLevel.gain.exponentialRampToValueAtTime(.0001, at + 1.8);
  fizz.connect(fizzFilter);
  fizzFilter.connect(fizzLevel);
  fizzLevel.connect(masterGain);
  fizz.start(at - .45, randomBetween(0, 1.5));
  stopAndRelease(fizz, at + 1.85, [fizz, fizzFilter, fizzLevel]);
  setTimeout(() => { room.disconnect(); wet.disconnect(); }, (at - context.currentTime + 4) * 1000);
}

function playCrowd(context, soundName, startTime) {
  const crowd = CROWD_SOUNDS[soundName];
  if (!crowd) return;
  const startsAt = startTime + crowd.delay;
  const bus = createCrowdBus(context, startsAt, crowd.duration + .5);
  const voiceVolume = .3 * (crowd.level ?? 1) / Math.sqrt(crowd.voices);
  for (let i = 0; i < crowd.voices; i++) {
    const [low, high] = crowd.pitches[i % crowd.pitches.length];
    crowdVoice(context, bus, startsAt + randomBetween(0, .45), {
      frequency: randomBetween(low, high),
      duration: crowd.duration * randomBetween(.7, 1),
      contour: crowd.contour,
      vowel: CROWD_VOWELS[crowd.vowels[i % crowd.vowels.length]],
      breath: crowd.breath,
      volume: voiceVolume * randomBetween(.6, 1)
    });
  }
  if (crowd.roar) crowdRoar(context, bus, startsAt, crowd.duration, ...crowd.roar);
  if (crowd.clappers) applause(context, bus, startsAt + .05, crowd.duration, crowd.clappers, crowd.claps);
  for (let i = 0; i < (crowd.whistles || 0); i++) whistle(context, bus, startsAt + randomBetween(.3, .6) + i * 1.2, .03);
}

function scheduleSound(soundName) {
  if (!soundsEnabled()) return;
  const context = getAudioContext();
  if (!context) return;

  const play = () => {
    if (!soundsEnabled() || context !== audioContext) return;
    const pattern = SOUND_PATTERNS[soundName];
    if (!pattern) throw new Error(`Ukendt lydeffekt: ${soundName}`);
    const startTime = context.currentTime + .01;
    const chime = context.createPeriodicWave(
      new Float32Array(4),
      new Float32Array([0, 1, .16, .04])
    );

    pattern.forEach(note => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const startsAt = startTime + note.delay;
      const volume = note.volume || .045;
      const attack = Math.min(note.attack || .012, note.duration / 4);

      oscillator.setPeriodicWave(chime);
      oscillator.frequency.setValueAtTime(note.frequency, startsAt);
      if (note.endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(note.endFrequency, startsAt + note.duration);
      }
      gain.gain.setValueAtTime(.0001, startsAt);
      gain.gain.exponentialRampToValueAtTime(volume, startsAt + attack);
      gain.gain.exponentialRampToValueAtTime(volume * .45, startsAt + note.duration * .65);
      gain.gain.exponentialRampToValueAtTime(.0001, startsAt + note.duration);

      oscillator.connect(gain);
      gain.connect(masterGain);
      oscillator.start(startsAt);
      oscillator.stop(startsAt + note.duration + .02);
      oscillator.addEventListener("ended", () => {
        oscillator.disconnect();
        gain.disconnect();
      }, { once: true });
    });
    playCrowd(context, soundName, startTime);
    if (soundName === "skaal") playGlassClink(context, startTime + SKAAL_CLINK_AT);
  };

  if (context.state === "suspended") {
    context.resume().then(play).catch(error => {
      console.warn("Lydeffekten kunne ikke afspilles.", error);
    });
  } else {
    play();
  }
}

function setupSoundControls() {
  const controls = document.querySelector("#sound-controls");
  const toggle = controls.querySelector("#sound-toggle");
  const panel = controls.querySelector("#sound-panel");
  const volume = controls.querySelector("#sound-volume");
  const volumeValue = controls.querySelector("#sound-volume-value");

  function setPanelOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }

  function syncSoundControls() {
    const level = soundVolume();
    const muted = level === 0;
    toggle.classList.toggle("is-muted", muted);
    toggle.setAttribute("aria-label", muted ? "Lydindstillinger (lydløs)" : "Lydindstillinger");
    volumeValue.textContent = `${level}%`;
    if (masterGain) {
      const now = audioContext.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      if (muted) masterGain.gain.setValueAtTime(0, now);
      else masterGain.gain.setTargetAtTime(level / 100 * MAX_SOUND_GAIN, now, .01);
    }
  }

  controls.addEventListener("pointerenter", event => {
    if (event.pointerType === "mouse") setPanelOpen(true);
  });
  controls.addEventListener("pointerleave", event => {
    if (event.pointerType === "mouse" && !panel.contains(document.activeElement)) setPanelOpen(false);
  });
  toggle.addEventListener("click", () => {
    setPanelOpen(true);
    volume.focus();
  });
  controls.addEventListener("focusout", event => {
    if (!controls.contains(event.relatedTarget)) setPanelOpen(false);
  });
  document.addEventListener("pointerdown", event => {
    if (!controls.contains(event.target)) setPanelOpen(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || panel.hidden) return;
    if (panel.contains(document.activeElement)) toggle.focus();
    setPanelOpen(false);
  });

  function updateVolume() {
    state.soundVolume = volume.valueAsNumber;
    delete state.soundEnabled;
    syncSoundControls();
  }

  volume.addEventListener("input", updateVolume);
  volume.addEventListener("change", saveState);
  volume.value = soundVolume();
  syncSoundControls();
}

function setupFullscreenToggle() {
  const toggle = document.querySelector("#fullscreen-toggle");
  if (!document.fullscreenEnabled) return;
  toggle.hidden = false;
  const sync = () => {
    const active = !!document.fullscreenElement;
    toggle.setAttribute("aria-pressed", String(active));
    toggle.setAttribute("aria-label", active ? "Afslut fuld skærm" : "Fuld skærm");
    toggle.title = active ? "Afslut fuld skærm" : "Fuld skærm";
  };
  toggle.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (_) {}
  });
  document.addEventListener("fullscreenchange", sync);
  sync();
}

function setupKeyboardShortcuts() {
  document.addEventListener("keydown", event => {
    if (!screenKeyHandler || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (document.querySelector("dialog[open]") || document.querySelector("#app").inert) return;
    if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    if (event.code === "Space" && event.target.closest?.("button")) return;
    if (screenKeyHandler(event)) event.preventDefault();
  });
}

function setupInfoDialog() {
  const toggle = document.querySelector("#info-toggle");
  const dialog = document.querySelector("#info-dialog");
  toggle.addEventListener("click", () => {
    updateImageCredits();
    clueTimerControl?.pause();
    dialog.showModal();
    document.querySelector("#close-info").focus();
  });
  document.querySelector("#close-info").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    const box = dialog.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right
      || event.clientY < box.top || event.clientY > box.bottom;
    if (event.target === dialog && outside) dialog.close();
  });
  dialog.addEventListener("close", () => {
    clueTimerControl?.resume();
    toggle.focus();
  });
}

function applyQuizDataCorrections(themes) {
  themes.forEach(theme => {
    (theme.categories || []).forEach(category => {
      (category.clues || []).forEach(clue => {
        const correction = QUIZ_DATA_CORRECTIONS[clue.clue];
        if (correction) Object.assign(clue, correction);
      });
    });
  });
}

function fillRemovedQuizQuestions(saved) {
  if (saved.quizQuestions2026v2Migrated) return;
  const theme = saved.themes.find(item => item.id === "year-that-passed");
  const seedTheme = INITIAL_STATE.themes.find(item => item.id === "year-that-passed");
  if (theme && seedTheme) {
    [[0, 4], [1, 2], [1, 3], [3, 2], [4, 3]].forEach(([categoryIndex, clueIndex]) => {
      const clue = theme.categories?.[categoryIndex]?.clues?.[clueIndex];
      const seedClue = seedTheme.categories?.[categoryIndex]?.clues?.[clueIndex];
      if (clue && seedClue && !clue.clue.trim() && !clue.answer.trim()) {
        Object.assign(clue, clone(seedClue));
      }
    });
  }
  saved.quizQuestions2026v2Migrated = true;
}

function fillNewQuizQuestions(saved) {
  if (saved.quizQuestions2026v3Migrated) return;
  const theme = saved.themes.find(item => item.id === "year-that-passed");
  const seedTheme = INITIAL_STATE.themes.find(item => item.id === "year-that-passed");
  if (theme && seedTheme) {
    [[0, 4], [1, 2], [1, 3]].forEach(([categoryIndex, clueIndex]) => {
      const clue = theme.categories?.[categoryIndex]?.clues?.[clueIndex];
      const seedClue = seedTheme.categories?.[categoryIndex]?.clues?.[clueIndex];
      if (clue && seedClue && !clue.clue.trim() && !clue.answer.trim()) {
        Object.assign(clue, clone(seedClue));
      }
    });
    if (!theme.finalClue) theme.finalClue = clone(seedTheme.finalClue);
  }
  saved.quizQuestions2026v3Migrated = true;
}

function fillLatestQuizQuestions(saved) {
  if (saved.quizQuestions2026v4Migrated) return;
  const theme = saved.themes.find(item => item.id === "year-that-passed");
  const seedTheme = INITIAL_STATE.themes.find(item => item.id === "year-that-passed");
  if (theme && seedTheme) {
    const clue = theme.categories?.[1]?.clues?.[2];
    const seedClue = seedTheme.categories?.[1]?.clues?.[2];
    if (clue && seedClue && !clue.clue.trim() && !clue.answer.trim()) {
      Object.assign(clue, clone(seedClue));
    }
    if (!theme.finalClue) theme.finalClue = clone(seedTheme.finalClue);
  }
  saved.quizQuestions2026v4Migrated = true;
}

function updateFinalQuizQuestion(saved) {
  if (saved.quizQuestions2026v5Migrated) return;
  const theme = saved.themes.find(item => item.id === "year-that-passed");
  const seedTheme = INITIAL_STATE.themes.find(item => item.id === "year-that-passed");
  if (theme && seedTheme && !theme.finalClue) theme.finalClue = clone(seedTheme.finalClue);
  saved.quizQuestions2026v5Migrated = true;
}

function updateSavedQuizQuestions(saved) {
  if (saved.game) return;
  fillRemovedQuizQuestions(saved);
  fillNewQuizQuestions(saved);
  fillLatestQuizQuestions(saved);
  updateFinalQuizQuestion(saved);
  applyQuizDataCorrections(saved.themes);
}

function addPhotoQuestions(saved) {
  if (saved.game || saved.photoQuestionsMigrated) return saved;
  const updated = clone(saved);
  const skipped = [];
  Object.entries(PHOTO_QUESTIONS).forEach(([themeId, questions]) => {
    const theme = updated.themes.find(item => item.id === themeId);
    if (!theme) return;
    const seed = clone(INITIAL_STATE.themes.find(item => item.id === themeId));
    applyQuizDataCorrections([seed]);
    Object.entries(questions).forEach(([name, photo]) => {
      const category = theme.categories?.find(item => item.name === name);
      const original = seed.categories.find(item => item.name === name);
      if (category?.clues?.some(clue => clue.image)) return;
      const candidates = (category?.clues || []).filter(clue => original?.clues.some(item =>
        item.value === clue.value && item.clue === clue.clue && item.answer === clue.answer
      ));
      if (!candidates.length) {
        skipped.push(`${theme.name}: ${name}`);
        return;
      }
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      const { imageKey, ...fields } = photo;
      Object.assign(chosen, fields, { image: PHOTO_IMAGES[imageKey] });
    });
  });
  updated.photoQuestionsMigrated = true;
  updated.photoQuestionsSkipped = skipped;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    photoMigrationNotice = skipped.length
      ? `Billedspørgsmål blev ikke tilføjet i disse ændrede kategorier: ${skipped.join(", ")}.`
      : "";
    return updated;
  } catch (error) {
    console.warn("Billedspørgsmålene kunne ikke gemmes.", error);
    photoMigrationNotice = "Billedspørgsmålene kunne ikke gemmes. Frigør plads i browseren og genindlæs siden.";
    return saved;
  }
}

// Adds or replaces only the built-in quizzes published since the player's last version.
function syncPublishedQuizzes(saved) {
  if (saved.game || saved.publishedQuizzesVersion === PUBLISHED_QUIZZES_VERSION) return saved;
  const published = JSON.parse(JSON.stringify(PUBLISHED_QUIZZES), (_, value) =>
    typeof value === "string" && value.startsWith("photo:") ? PHOTO_IMAGES[value.slice(6)] : value);
  const themes = [...saved.themes];
  published.filter(theme => theme.publishedIn > (saved.publishedQuizzesVersion || 0)).forEach(({ publishedIn, ...theme }) => {
    const index = themes.findIndex(item => item.id === theme.id);
    if (index === -1) themes.push(theme);
    else themes[index] = theme;
  });
  const updated = {
    ...saved,
    themes,
    publishedQuizzesVersion: PUBLISHED_QUIZZES_VERSION,
    photoQuestionsMigrated: true,
    photoQuestionsSkipped: []
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    photoMigrationNotice = "";
    return updated;
  } catch (error) {
    console.warn("De nye quizspørgsmål kunne ikke gemmes.", error);
    photoMigrationNotice = "De nye quizspørgsmål kunne ikke gemmes. Frigør plads i browseren og genindlæs siden.";
    return saved;
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function playerColor(player, index) {
  const color = typeof player.color === "string" ? player.color.toLowerCase() : "";
  return PLAYER_COLORS.includes(color) ? color : PLAYER_COLORS[index % PLAYER_COLORS.length];
}

function applyPlayerColors(players) {
  const used = new Set();
  players.forEach(player => {
    const color = typeof player.color === "string" ? player.color.toLowerCase() : "";
    if (PLAYER_COLORS.includes(color) && !used.has(color)) {
      player.color = color;
      used.add(color);
    } else {
      player.color = "";
    }
  });
  players.forEach((player, index) => {
    if (player.color) return;
    const free = PLAYER_COLORS.find(color => !used.has(color));
    player.color = free || PLAYER_COLORS[index % PLAYER_COLORS.length];
    used.add(player.color);
  });
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.themes)) {
      delete saved.language;
      updateSavedQuizQuestions(saved);
      if (!saved.game) {
        saved.themes.forEach(theme => {
          if (theme.id === DEFAULT_THEMES[0].id && theme.name === "The Year That Passed") {
            theme.name = DEFAULT_THEMES[0].name;
          }
          if (theme.visualTheme === "party") theme.visualTheme = "newyear";
          delete theme.nameEn;
          (theme.categories || []).forEach(category => {
            delete category.nameEn;
            (category.clues || []).forEach(clue => {
              delete clue.clueEn;
              delete clue.answerEn;
              if (theme.id === DEFAULT_THEMES[0].id &&
                  clue.clue === "Hvilket land gav NATO navn til byen, hvor alliancens topmøde blev afholdt i juli 2026?" &&
                  clue.answer === "Tyrkiet. Topmødet blev afholdt i Ankara.") {
                const replacement = DEFAULT_THEMES[0].categories[0].clues[4];
                Object.assign(clue, { clue: replacement.clue, answer: replacement.answer, source: replacement.source });
              }
              if (theme.id !== DEFAULT_THEMES[0].id ||
                  clue.answer !== "Redigér spørgsmålet, og skriv det rigtige svar.") return;
              for (let categoryIndex = 0; categoryIndex < LEGACY_YEAR_CLUES.length; categoryIndex++) {
                const clueIndex = LEGACY_YEAR_CLUES[categoryIndex].indexOf(clue.clue);
                if (clueIndex !== -1) {
                  const replacement = DEFAULT_THEMES[0].categories[categoryIndex].clues[clueIndex];
                  Object.assign(clue, { clue: replacement.clue, answer: replacement.answer, source: replacement.source });
                  break;
                }
              }
            });
          });
        });
      }
      if (!saved.blankPlayerDefaultsMigrated && !saved.game) {
        saved.players = (saved.players || []).map(player => ({
          ...player,
          name: /^(?:Spiller|Player) \d+$/.test(player.name) ? "" : player.name
        }));
      }
      saved.blankPlayerDefaultsMigrated = true;
      applyPlayerColors(saved.players);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
      } catch (error) {
        console.warn("Quizdata kunne ikke gemmes efter indlæsning.", error);
        showStorageWarning();
      }
      const migrated = addPhotoQuestions(syncPublishedQuizzes(saved));
      if (!photoMigrationNotice && migrated.photoQuestionsSkipped?.length) {
        photoMigrationNotice = `Billedspørgsmål blev ikke tilføjet i disse ændrede kategorier: ${migrated.photoQuestionsSkipped.join(", ")}.`;
      }
      return migrated;
    }
  } catch (_) {}
  const initial = clone(INITIAL_STATE);
  initial.quizQuestions2026v2Migrated = true;
  initial.quizQuestions2026v3Migrated = true;
  initial.quizQuestions2026v4Migrated = true;
  initial.quizQuestions2026v5Migrated = true;
  applyPlayerColors(initial.players);
  applyQuizDataCorrections(initial.themes);
  return addPhotoQuestions(syncPublishedQuizzes(initial));
}

function showStorageWarning() {
  const warning = document.querySelector("#storage-warning");
  if (warning) warning.hidden = false;
}

function saveState({ throwOnError = false } = {}) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    const warning = document.querySelector("#storage-warning");
    if (warning) warning.hidden = true;
    return true;
  } catch (error) {
    console.warn("Ændringerne kunne ikke gemmes i browseren.", error);
    showStorageWarning();
    if (throwOnError) throw error;
    return false;
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getTheme(themeId = state.activeThemeId) {
  return state.themes.find(theme => theme.id === themeId) || state.themes[0];
}

function rankedPlayers() {
  return state.players
    .map((player, index) => ({ ...player, index }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

function hasFinalClue(theme) {
  const final = theme.finalClue;
  return !!(final?.clue.trim() && final.answer.trim());
}

function isThemePlayable(theme) {
  const final = theme.finalClue;
  const hasFinalContent = !!final && (!!final.clue.trim() || !!final.answer.trim() || !!final.image);
  return !!theme.name.trim()
    && Array.isArray(theme.categories)
    && theme.categories.length > 0
    && theme.categories.length <= MAX_CATEGORIES
    && (!hasFinalContent || hasFinalClue(theme))
    && theme.categories.every(category =>
      !!category.name.trim()
      && Array.isArray(category.clues)
      && category.clues.length === 5
      && category.clues.every(clue =>
        !!clue.clue.trim()
        && !!clue.answer.trim()
        && Number.isFinite(Number(clue.value))
        && Number(clue.value) > 0
      )
    );
}

function updatePageTitle() {
  document.title = `${localized(getTheme(), "name")} – ${t("gameTitle")}`;
}

const TEXT = {
    gameTitle: "SexyLardi's Super Sjove Spørgeleg",
    chooseTheme: "Vælg Quiz",
    players: "Spillere/Hold",
    incompleteQuiz: "Udfyld alle quiznavne, kategorier, spørgsmål og svar, før du starter quizzen.",
    remove: "Fjern",
    addPlayer: "Tilføj spiller/hold",
    editThemes: "Rediger quiz",
    startGame: "Start spillet",
    needPlayers: "Tilføj mindst to spillere eller hold med navne.",
    finishGame: "Afslut spillet",
    startFinal: "Start finale",
    showResults: "Vis slutresultatet",
    revealAnswer: "Vis svaret",
    timeRemaining: "Tid tilbage",
    timeExpired: "Tiden er gået – ingen får point.",
    correct: "rigtigt",
    wrong: "forkert",
    noPoints: "Ingen point",
    gameOver: "Spillet er slut",
    wins: "vinder!",
    tie: "Det blev uafgjort!",
    noWinner: "Ingen vinder",
    backBoard: "Tilbage til spillepladen",
    newGame: "Nyt spil",
    editThemeTitle: "Rediger quiz",
    back: "Tilbage",
    newTheme: "Ny Quiz",
    themeName: "Quiz navn",
    visualTheme: "Visuelt tema",
    deleteTheme: "Slet quiz",
    lastTheme: "Der skal være mindst én quiz tilbage.",
    minimumPlayers: "Der skal være mindst to spillere/hold.",
    gameInProgress: "Afslut spillet, før du sletter en quiz.",
    addCategory: "Tilføj kategori",
    categoryName: "Kategorinavn",
    pointValue: "Point",
    clue: "Spørgsmål",
    answer: "Svar",
    clear: "Ryd",
    removeCategory: "Fjern kategori",
    points: "POINT",
    played: "Spillet",
    boardScroll: "Stryg eller rul sidelæns for at se flere kategorier.",
    nextTurn: "Næste tur",
    category: "Kategori"
};

function t(key) {
  return TEXT[key];
}

function localized(item, key) {
  return item[key] || "";
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const VISUAL_THEMES = {
  newyear: { label: "Nytår", colors: ["#f6ca70", "#f080a5", "#80d9bf", "#ffffff", "#8ba6f9"], confetti: 12, bursts: 3 },
  classic: { label: "Klassisk", colors: [], confetti: 0, bursts: 0 }
};

function getVisualTheme(theme = getTheme()) {
  return Object.prototype.hasOwnProperty.call(VISUAL_THEMES, theme.visualTheme)
    ? theme.visualTheme
    : "newyear";
}

const TIMER_OPTIONS = [10, 15, 20, 30, 45, 60];
const DEFAULT_TIMER_SECONDS = 10;

function clueSeconds(theme = getTheme()) {
  return TIMER_OPTIONS.includes(theme.timerSeconds) ? theme.timerSeconds : DEFAULT_TIMER_SECONDS;
}

function applyVisualTheme() {
  const visual = getVisualTheme();
  updatePageTitle();
  if (document.body.dataset.visualTheme !== visual) {
    document.querySelector("#effects").replaceChildren();
    document.body.dataset.visualTheme = visual;
  }
}

let celebrationTimerId = null;
let scoreFeedbackTimerId = null;
let clueTimerControl = null;
let screenKeyHandler = null;
let hostAnswer = null;
let hostScreenId = 0;

function motionAllowed() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function showScreen(markup) {
  hostScreenId += 1;
  const app = document.querySelector("#app");
  const restoreFocus = app.contains(document.activeElement) ||
    document.activeElement === document.querySelector("#buzz-open") || app.inert;
  clearTimeout(celebrationTimerId);
  clearTimeout(scoreFeedbackTimerId);
  scoreFeedbackTimerId = null;
  clueTimerControl = null;
  screenKeyHandler = null;
  syncBuzzers();
  resetBuzzRound();
  setHostAnswer(null);
  app.inert = false;
  document.querySelector("#effects").replaceChildren();
  document.querySelector("#game-status").textContent = "";
  app.innerHTML = markup;
  updateBuzzUi();
  setupClueImageSizing();
  fitQuestionText();
  if (restoreFocus) app.querySelector("h1").focus();
}

// Measures the later states too, so revealing the answer or scoring never resizes the question.
function tallestQuestionHeight(screen) {
  // Ignore the full-page stretch, so spare space can be measured.
  screen.style.minHeight = "0";
  const height = () => screen.getBoundingClientRect().height;
  let tallest = height();
  if (screen.matches(".clue-screen")) {
    const parts = Array.from(screen.querySelectorAll(
      "#answer, #manual-teams, #clue-timeout, #buzz-callout, #buzz-reveal-actions, #buzz-callout-actions, #reveal-shortcut-hint, #score-shortcut-hint"
    ), element => ({ element, hidden: element.hidden }));
    for (const visible of [
      ["manual-teams", "clue-timeout"],
      ["buzz-callout", "buzz-reveal-actions", "reveal-shortcut-hint"],
      ["answer", "buzz-callout", "buzz-callout-actions", "score-shortcut-hint"]
    ]) {
      for (const { element } of parts) element.hidden = !visible.includes(element.id);
      tallest = Math.max(tallest, height());
    }
    for (const { element, hidden } of parts) element.hidden = hidden;
  } else if (screen.querySelector("#show-final-answer")) {
    const template = document.createElement("template");
    template.innerHTML = answerMarkup(localized(getTheme().finalClue, "answer"), true);
    const added = [template.content.firstElementChild];
    screen.querySelector(".clue-stage").append(added[0]);
    for (const player of screen.querySelectorAll(".final-player")) {
      const actions = document.createElement("div");
      actions.className = "score-player-actions";
      actions.innerHTML = `<button class="score-button final-result" type="button">${t("correct")}</button>`;
      player.append(actions);
      added.push(actions);
    }
    tallest = Math.max(tallest, height());
    added.forEach(element => element.remove());
  }
  screen.style.minHeight = "";
  return tallest;
}

function fitQuestionText() {
  const screen = document.querySelector("#app > .clue-screen, #app > .final-card");
  if (!screen || screen.querySelector(".clue-image")) return;
  const stage = screen.querySelector(".clue-stage");
  const question = screen.querySelector(".clue-text");
  screen.classList.remove("clue-text-compact");
  stage.style.marginTop = "";
  question.style.fontSize = "";
  const padding = getComputedStyle(document.querySelector("#app"));
  // The extra 8px covers the team-colored border, which only exists once a team is picked.
  const availableHeight = window.innerHeight - parseFloat(padding.paddingTop) - parseFloat(padding.paddingBottom) - 8;
  const overflow = () => tallestQuestionHeight(screen) - availableHeight;
  let excess = overflow();
  if (excess <= 0) return;
  const spacing = parseFloat(getComputedStyle(stage).marginTop);
  stage.style.marginTop = `${Math.max(0, spacing - excess)}px`;
  if (overflow() <= 0) return;
  screen.classList.add("clue-text-compact");
  for (let size = parseFloat(getComputedStyle(question).fontSize) - 2; overflow() > 0 && size >= 22; size -= 2) {
    question.style.fontSize = `${size}px`;
  }
  // Compacting can free more than was needed; give the rest back above the question.
  stage.style.marginTop = "0px";
  stage.style.marginTop = `${Math.min(spacing, Math.max(0, -overflow()))}px`;
}

function fitClueImage() {
  const minimumImageHeight = 80;
  const image = document.querySelector("#app .clue-image");
  if (!image?.complete || !image.naturalWidth) return;
  const screen = image.closest(".clue-screen, .final-card");
  if (!screen) return;
  screen.classList.remove("clue-image-compact");
  image.style.maxHeight = "";
  const padding = getComputedStyle(document.querySelector("#app"));
  const availableHeight = window.innerHeight - parseFloat(padding.paddingTop) - parseFloat(padding.paddingBottom);
  let overflow = screen.getBoundingClientRect().height - availableHeight;
  if (image.getBoundingClientRect().height - overflow < minimumImageHeight) {
    screen.classList.add("clue-image-compact");
    overflow = screen.getBoundingClientRect().height - availableHeight;
  }
  if (overflow > 0) {
    image.style.maxHeight = `${Math.max(minimumImageHeight, Math.floor(image.getBoundingClientRect().height - overflow))}px`;
  }
}

function setupClueImageSizing() {
  clueImageObserver?.disconnect();
  clueImageObserver = null;
  const image = document.querySelector("#app .clue-image");
  if (!image) return;
  image.addEventListener("load", fitClueImage, { once: true });
  if (typeof ResizeObserver !== "undefined") {
    const screen = image.closest(".clue-screen, .final-card");
    if (!screen) return;
    let frame = null;
    clueImageObserver = new ResizeObserver(() => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (image.isConnected) fitClueImage();
      });
    });
    clueImageObserver.observe(screen);
    clueImageObserver.observe(screen.querySelector(".clue-stage"));
    clueImageObserver.observe(screen.lastElementChild);
  }
  fitClueImage();
}

function answerMarkup(answer, visible = false) {
  return `<p class="answer-text" id="answer" tabindex="-1"${visible ? "" : " hidden"}>
    <span class="answer-label">${t("answer")}</span>
    <span class="answer-copy">${escapeHtml(answer)}</span>
  </p>`;
}

const PLAYER_NAME_PAIRS = [
  ["Gerda", "Gerda Gummistøvle"],
  ["Børge", "Børge Brunsviger"],
  ["Elvira", "Elvira Æbleskive"],
  ["Kaj", "Kaj Koldskål"],
  ["Gudrun", "Gudrun Gulerod"],
  ["Egon", "Egon Æggemad"],
  ["Ingeborg", "Ingeborg Isvaffel"],
  ["Knud", "Knud Klatkage"],
  ["Oda", "Oda Ostemad"],
  ["Viggo", "Viggo Vaffeljern"],
  ["Bodil", "Bodil Bøllehat"],
  ["Alfred", "Alfred Agurkesalat"]
];
const PLAYER_NAMES = PLAYER_NAME_PAIRS.map(([, silly]) => silly);

function randomPlayerName() {
  const used = new Set(state.players.map(player => player.name.trim().toLocaleLowerCase("da")));
  const available = PLAYER_NAMES.filter(name => !used.has(name.toLocaleLowerCase("da")));
  const names = available.length ? available : PLAYER_NAMES;
  const name = names[Math.floor(Math.random() * names.length)];
  if (available.length) return name;
  let suffix = 2;
  while (used.has(`${name} ${suffix}`.toLocaleLowerCase("da"))) suffix++;
  return `${name} ${suffix}`;
}

function showFireworks() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.querySelector("#effects");
  const visual = VISUAL_THEMES[getVisualTheme()];
  layer.replaceChildren();

  for (let burst = 0; burst < visual.bursts; burst++) {
    for (let i = 0; i < 16; i++) {
      const spark = document.createElement("span");
      const angle = (i + burst / 3) * Math.PI * 2 / 16;
      const distance = 42 + (i % 3) * 18;
      spark.className = "effect-spark";
      spark.style.setProperty("--x", `${18 + burst * 32}%`);
      spark.style.setProperty("--y", `${16 + (burst % 2) * 10}%`);
      spark.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
      spark.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
      spark.style.setProperty("--delay", `${burst * .3}s`);
      spark.style.setProperty("--color", visual.colors[(i + burst) % visual.colors.length]);
      layer.appendChild(spark);
    }
  }
  layer.querySelectorAll("span").forEach(piece => {
    piece.addEventListener("animationend", () => piece.remove(), { once: true });
  });
}

function showScoreEffect(playerIndex, isCorrect, value) {
  const callout = document.querySelector("#buzz-callout");
  const player = state.players[playerIndex];
  document.querySelector("#game-status").textContent =
    `${player.name}: ${isCorrect ? "+" : "−"}${value} point. I alt ${player.score} point.`;
  if (motionAllowed()) {
    callout.querySelector(".buzz-callout-title").classList.add(isCorrect ? "score-bump" : "score-droop");
  }
  const visual = VISUAL_THEMES[getVisualTheme()];
  const animate = visual.confetti > 0 && motionAllowed();
  const change = document.createElement("span");
  change.className = `score-change ${isCorrect ? "positive" : "negative"}${animate ? " animated" : ""}`;
  change.setAttribute("aria-hidden", "true");
  change.textContent = `${isCorrect ? "+" : "−"}${value}`;
  callout.appendChild(change);

  if (animate && isCorrect) {
    const layer = document.createElement("span");
    layer.className = "score-confetti-layer";
    layer.setAttribute("aria-hidden", "true");
    for (let i = 0; i < visual.confetti; i++) {
      const piece = document.createElement("span");
      piece.className = "score-confetti";
      piece.style.setProperty("--x", `${(i * 37) % 100}%`);
      piece.style.setProperty("--drift", `${(i % 5 - 2) * 8}px`);
      piece.style.setProperty("--delay", `${(i % 4) * .055}s`);
      piece.style.setProperty("--color", visual.colors[i % visual.colors.length]);
      layer.appendChild(piece);
    }
    callout.appendChild(layer);
  } else if (!isCorrect) {
    callout.classList.add("score-chip--negative");
  }

  setTimeout(() => {
    callout.querySelector(".score-confetti-layer")?.remove();
  }, 2100);
}

function zoomFromTile(tile, done) {
  if (!motionAllowed()) {
    done();
    return;
  }
  const rect = tile.getBoundingClientRect();
  document.querySelector("#app").inert = true;
  const overlay = document.createElement("div");
  overlay.className = "tile-zoom";
  overlay.setAttribute("aria-hidden", "true");
  overlay.innerHTML = tile.innerHTML;
  document.body.appendChild(overlay);
  const startSize = getComputedStyle(tile.querySelector(".tile-value")).fontSize;
  overlay.animate([
    { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, fontSize: startSize, borderRadius: "10px" },
    { left: "0px", top: "0px", width: "100vw", height: "100vh", fontSize: "min(22vw, 26vh)", borderRadius: "0px" }
  ], { duration: 420, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "forwards" }).finished.then(() => {
    done();
    overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: "forwards" })
      .finished.then(() => overlay.remove());
  });
}

function showFinaleSplash() {
  if (!motionAllowed()) return;
  const splash = document.createElement("div");
  splash.className = "finale-splash";
  splash.innerHTML = `<span class="finale-splash-beam"></span><strong>Finale!</strong>`;
  splash.addEventListener("animationend", event => {
    if (event.target === splash) splash.remove();
  });
  document.querySelector("#effects").appendChild(splash);
}

const BUZZ_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const BUZZ_CODE_LENGTH = 4;
const BUZZ_MAX_CONNECTIONS = 40;
const BUZZ_PHONE_TIMEOUT = 15000;
const BUZZ_PHONE_ID = /^[a-z0-9]{8,24}$/;
const BUZZ_DECISION_WINDOW = 300;
const PUBLIC_GAME_URL = "https://b0ndemand.github.io/SSSS/";

let buzzWaitingForBoard = false;
const buzzer = {
  clients: [],
  code: null,
  status: "off",
  connections: new Set(),
  phones: new Map(),
  phase: "idle",
  buzzedTeam: null,
  lockedOut: new Set(),
  sounds: new Map(),
  soundRequests: new Map(),
  onBuzz: null,
  openedAt: 0,
  pending: new Map(),
  decideTimerId: null,
  sweepTimerId: null
};

function makeBuzzCode() {
  const values = crypto.getRandomValues(new Uint32Array(BUZZ_CODE_LENGTH));
  return Array.from(values, value => BUZZ_CODE_CHARS[value % BUZZ_CODE_CHARS.length]).join("");
}

function buzzJoinUrl(code) {
  // Phones can't open file:// pages, so local games point to the hosted buzzer page.
  const url = new URL("buzz.html", /^https?:$/.test(location.protocol) ? location.href : PUBLIC_GAME_URL);
  if (code) url.searchParams.set("kode", code);
  return url.href;
}

function syncBuzzers() {
  if (state.game?.buzzers || state.game?.hostPhone) startBuzzers();
  else if (buzzer.code || buzzer.clients.length) stopBuzzers();
}

function startBuzzers() {
  if (typeof SSSS_RELAY === "undefined" || typeof WebSocket === "undefined") {
    buzzer.status = "unavailable";
    return;
  }
  if (!state.game.buzzCode) {
    state.game.buzzCode = makeBuzzCode();
    saveState();
  }
  if (buzzer.code === state.game.buzzCode) return;
  stopBuzzers();
  buzzer.code = state.game.buzzCode;
  connectBuzzRelay();
}

function connectBuzzRelay() {
  const code = buzzer.code;
  buzzer.status = "connecting";
  updateBuzzUi();
  buzzer.clients = SSSS_RELAY.BROKERS.map(url => {
    const client = new SSSS_RELAY.RelayClient(url, {
      onMessage: (topic, data) => {
        if (buzzer.code === code && topic === SSSS_RELAY.hostTopic(code)) receiveBuzzRelay(client, data);
      },
      onStatus: up => {
        if (buzzer.code !== code) return;
        if (up) client.publish(SSSS_RELAY.allTopic(code), { type: "host" });
        updateBuzzRelayStatus();
      }
    });
    client.subscribe(SSSS_RELAY.hostTopic(code));
    return client;
  });
  buzzer.sweepTimerId = setInterval(sweepBuzzPhones, 5000);
}

function updateBuzzRelayStatus() {
  const anyUp = buzzer.clients.some(client => client.up);
  if (anyUp) buzzer.status = "ready";
  else if (buzzer.status === "ready") buzzer.status = "reconnecting";
  updateBuzzUi();
}

function receiveBuzzRelay(client, data) {
  if (!state.game || typeof data.from !== "string" || !BUZZ_PHONE_ID.test(data.from)) return;
  let connection = buzzer.phones.get(data.from);
  if (data.type === "bye") {
    if (connection) dropBuzzPhone(connection);
    return;
  }
  if (!connection) {
    if (buzzer.connections.size >= BUZZ_MAX_CONNECTIONS) return;
    connection = { id: data.from, client, teamIndex: null, lastSeen: 0 };
    buzzer.phones.set(data.from, connection);
    buzzer.connections.add(connection);
    updateBuzzUi();
  }
  connection.client = client;
  connection.lastSeen = Date.now();
  handleBuzzMessage(connection, data);
}

function dropBuzzPhone(connection) {
  buzzer.phones.delete(connection.id);
  if (buzzer.connections.delete(connection)) updateBuzzUi();
}

function sweepBuzzPhones() {
  const cutoff = Date.now() - BUZZ_PHONE_TIMEOUT;
  buzzer.connections.forEach(connection => {
    if (connection.lastSeen < cutoff) dropBuzzPhone(connection);
  });
}

function stopBuzzers() {
  clearInterval(buzzer.sweepTimerId);
  buzzer.sweepTimerId = null;
  resetBuzzDecision();
  const code = buzzer.code;
  const clients = buzzer.clients;
  if (code) clients.forEach(client => client.publish(SSSS_RELAY.allTopic(code), { type: "ended" }));
  buzzer.clients = [];
  buzzer.code = null;
  buzzer.status = "off";
  buzzer.connections.clear();
  buzzer.phones.clear();
  buzzer.phase = "idle";
  buzzer.buzzedTeam = null;
  buzzer.lockedOut.clear();
  buzzer.sounds.clear();
  buzzer.soundRequests.clear();
  buzzer.onBuzz = null;
  if (clients.length) setTimeout(() => clients.forEach(client => client.close()), 400);
  updateBuzzUi();
}

function sendBuzz(connection, message) {
  if (!buzzer.code) return false;
  return connection.client.publish(SSSS_RELAY.phoneTopic(buzzer.code, connection.id), message);
}

function buzzWelcome() {
  return {
    type: "welcome",
    quiz: localized(getTheme(), "name"),
    visualTheme: getVisualTheme(),
    buzzers: !!state.game.buzzers,
    hostPhone: !!state.game.hostPhone,
    teams: state.players.map((player, index) => ({ name: player.name, color: playerColor(player, index) }))
  };
}

function buzzStateFor(connection) {
  const team = connection.teamIndex;
  return {
    type: "state",
    phase: buzzer.phase,
    started: !buzzWaitingForBoard,
    team,
    score: team !== null ? state.players[team]?.score ?? null : null,
    lockedOut: team !== null && buzzer.lockedOut.has(team),
    buzzedTeam: buzzer.buzzedTeam
  };
}

function broadcastBuzzState() {
  buzzer.connections.forEach(connection => sendBuzz(connection, buzzStateFor(connection)));
}

async function receiveBuzzSound(connection, data) {
  const id = data.id;
  if (typeof id !== "string" || !/^[a-z0-9]{12}$/.test(id)) return;
  const reject = message => sendBuzz(connection, { type: "buzz-sound-result", id, ok: false, message });
  const team = connection.teamIndex;
  if (!state.game.buzzers || !Number.isInteger(team) || team < 0 || team >= state.players.length) {
    reject("Vælg et hold, før I sender en buzzerlyd.");
    return;
  }
  const code = buzzer.code;
  const request = {};
  connection.soundRequest = request;
  buzzer.soundRequests.set(team, request);
  const currentRequest = () => buzzer.connections.has(connection) && buzzer.code === code &&
    connection.teamIndex === team && connection.soundRequest === request && buzzer.soundRequests.get(team) === request;
  if (typeof data.sound !== "string" || !data.sound ||
      data.sound.length > Math.ceil(SSSS_RELAY.SOUND_MAX_BYTES / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data.sound)) {
    reject("Optagelsen er ugyldig eller for stor. Prøv en kortere lyd.");
    return;
  }
  try {
    const raw = atob(data.sound);
    if (raw.length > SSSS_RELAY.SOUND_MAX_BYTES) {
      reject("Optagelsen er for stor. Prøv en kortere lyd.");
      return;
    }
    const context = getAudioContext();
    if (!context) {
      reject("Spillets enhed understøtter ikke optagede buzzerlyde.");
      return;
    }
    const bytes = Uint8Array.from(raw, character => character.charCodeAt(0));
    const sound = await context.decodeAudioData(bytes.buffer);
    if (!currentRequest()) return;
    if (!sound.duration || sound.duration > SSSS_RELAY.SOUND_MAX_DURATION_MS / 1000 + 1) {
      reject("Optagelsen er for lang. Prøv en kortere lyd.");
      return;
    }
    buzzer.sounds.set(team, sound);
    sendBuzz(connection, { type: "buzz-sound-result", id, ok: true });
  } catch (error) {
    console.warn("Buzzerlyden kunne ikke indlæses.", error);
    if (currentRequest()) reject("Spillets enhed kunne ikke indlæse lyden. Prøv en anden optagelse.");
  }
}

function playBuzzSound(team) {
  const sound = buzzer.sounds.get(team);
  if (!sound) {
    scheduleSound("buzz");
    return;
  }
  if (!soundsEnabled()) return;
  try {
    const context = getAudioContext();
    if (!context) {
      scheduleSound("buzz");
      return;
    }
    const play = () => {
      if (!soundsEnabled()) return;
      try {
        const source = context.createBufferSource();
        source.buffer = sound;
        source.connect(masterGain);
        source.start();
      } catch (error) {
        console.warn("Buzzerlyden kunne ikke afspilles.", error);
        scheduleSound("buzz");
      }
    };
    if (context.state === "suspended") {
      context.resume().then(play).catch(error => {
        console.warn("Buzzerlyden kunne ikke afspilles.", error);
        scheduleSound("buzz");
      });
    } else play();
  } catch (error) {
    console.warn("Buzzerlyden kunne ikke afspilles.", error);
    scheduleSound("buzz");
  }
}

function handleBuzzMessage(connection, data) {
  if (!buzzer.connections.has(connection) || !data || typeof data !== "object" || !state.game) return;
  if (data.type === "hello") {
    sendBuzz(connection, buzzWelcome());
    sendBuzz(connection, buzzStateFor(connection));
    if (connection.host) sendHostAnswer(connection, true);
  } else if (data.type === "host-join") {
    if (!state.game.hostPhone) {
      sendBuzz(connection, { type: "host-rejected" });
      return;
    }
    connection.soundRequest = null;
    connection.teamIndex = null;
    connection.host = true;
    connection.lastHostPayload = null;
    sendBuzz(connection, { type: "host-accepted" });
    sendHostAnswer(connection);
    updateBuzzUi();
  } else if (data.type === "host-action") {
    if (!connection.host) return;
    const action = data.screen === hostScreenId && hostActions().find(item => item.id === data.action);
    if (action) action.element.click();
    else sendBuzz(connection, { type: "host-error", message: "Handlingen er ikke længere tilgængelig." });
    sendHostAnswer(connection);
  } else if (data.type === "host-wager") {
    if (!connection.host) return;
    if (data.screen !== hostScreenId || !Number.isInteger(data.team) || typeof data.value !== "string") {
      sendBuzz(connection, { type: "host-error", message: "Indsatsen kunne ikke ændres. Prøv igen." });
      return;
    }
    const field = document.querySelector(`.final-wager[data-player="${data.team}"]`);
    const value = Number(data.value);
    if (!field || field.closest("[hidden]") || document.querySelector("dialog[open]") ||
        !data.value.trim() || !Number.isInteger(value) || value < 0 || value > Number(field.max)) {
      sendBuzz(connection, { type: "host-error", message: "Indtast en gyldig indsats for holdet." });
      return;
    }
    field.value = String(value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    sendHostAnswer(connection);
  } else if (data.type === "join") {
    if (!state.game.buzzers) return;
    const team = Number(data.team);
    if (!Number.isInteger(team) || team < 0 || team >= state.players.length) return;
    const changed = connection.teamIndex !== team;
    if (changed) connection.soundRequest = null;
    connection.host = false;
    connection.teamIndex = team;
    sendBuzz(connection, buzzStateFor(connection));
    if (changed) {
      scheduleSound("select");
      updateBuzzUi();
    }
  } else if (data.type === "leave") {
    connection.soundRequest = null;
    connection.teamIndex = null;
    connection.host = false;
    sendBuzz(connection, buzzStateFor(connection));
    updateBuzzUi();
  } else if (data.type === "buzz-sound") {
    receiveBuzzSound(connection, data);
  } else if (data.type === "sync") {
    const t0 = Number(data.t0);
    if (Number.isFinite(t0)) sendBuzz(connection, { type: "sync", t0, t: buzzClock() });
  } else if (data.type === "buzz") {
    if (!state.game.buzzers) return;
    const team = connection.teamIndex;
    if (buzzer.phase !== "open" || team === null || buzzer.lockedOut.has(team)) return;
    const arrivedAt = buzzClock();
    const claimed = typeof data.at === "number" ? data.at : NaN;
    const pressedAt = Number.isFinite(claimed) ? Math.min(claimed, arrivedAt) : arrivedAt;
    if (pressedAt < buzzer.openedAt) return;
    const earlier = buzzer.pending.get(team);
    if (earlier === undefined || pressedAt < earlier) buzzer.pending.set(team, pressedAt);
    if (buzzer.decideTimerId === null) buzzer.decideTimerId = setTimeout(decideBuzz, BUZZ_DECISION_WINDOW);
  }
}

function sendHostAnswer(connection, force = false) {
  const message = { type: "host-answer", answer: hostAnswer, view: hostView() };
  const serialized = JSON.stringify(message);
  if (!force && connection.lastHostPayload === serialized) return;
  if (sendBuzz(connection, message)) connection.lastHostPayload = serialized;
}

function setHostAnswer(answer) {
  hostAnswer = answer;
  buzzer.connections.forEach(connection => {
    if (connection.host) sendHostAnswer(connection);
  });
}

function hostActions() {
  const actions = [];
  const dialog = document.querySelector("dialog[open]");
  const add = (id, element, label, group = "") => {
    if (!element || element.disabled || element.closest("[hidden]")) return;
    if (dialog && !dialog.contains(element)) return;
    actions.push({ id, element, label: label || element.textContent.trim(), group });
  };
  if (dialog) {
    ["close-buzz", "cancel-end-game", "confirm-end-game", "keep-final", "confirm-cancel-final",
      "cancel-finish-game", "confirm-finish-game"].forEach(id => add(id, document.getElementById(id)));
    return actions;
  }
  const overlay = document.querySelector(".skaal-overlay");
  if (overlay) {
    add("skaal-continue", overlay.querySelector(".skaal-continue"));
    return actions;
  }
  if (document.querySelector("#app").inert || document.querySelector(".tile-zoom")) return actions;
  const theme = getTheme();
  document.querySelectorAll(".board-screen .clue-button[data-category]").forEach(button => {
    const category = Number(button.dataset.category);
    const clue = Number(button.dataset.clue);
    add(`tile:${category}:${clue}`, button, `${theme.categories[category].clues[clue].value} point`,
      localized(theme.categories[category], "name"));
  });
  document.querySelectorAll(".manual-team").forEach(button => add(`team:${button.dataset.team}`, button, null, "Vælg hold"));
  if (document.querySelector("#buzz-callout:not([hidden]):not(.buzz-callout--scored)") &&
      document.querySelector("#answer[hidden]")) {
    ["host-correct", "host-wrong"].forEach(id => {
      const element = document.getElementById(id);
      if (element) actions.push({ id, element, label: element.textContent.trim(), group: "Bedøm svar" });
    });
  }
  ["buzz-correct", "buzz-wrong", "cancel-team-answer", "reveal-answer", "timeout-back",
    "pass-clue", "undo-score", "finish-game", "back-board", "undo-final", "start-final", "end-game",
    "reveal-final", "show-final-answer", "calculate-final", "cancel-final"].forEach(id => add(id, document.getElementById(id)));
  document.querySelectorAll(".final-result").forEach(button => {
    const team = Number(button.dataset.player);
    add(`final:${team}:${button.dataset.result}`, button,
      `${state.players[team].name} – ${button.textContent.trim()}`, "Finale");
  });
  return actions;
}

function hostView() {
  const app = document.querySelector("#app");
  const actions = hostActions().map(({ id, label, group }) => ({ id, label, group }));
  const wagers = [...document.querySelectorAll(".final-wager")].map(field => ({
    team: Number(field.dataset.player), name: state.players[Number(field.dataset.player)].name,
    value: field.value, max: Number(field.max)
  }));
  const clueMeta = app.querySelector(".clue-meta");
  return {
    screen: hostScreenId,
    title: document.querySelector(".skaal-overlay") ? "Skååål!"
      : clueMeta ? [...clueMeta.children].map(element => element.textContent.trim()).join(" · ")
        : app.querySelector("h1")?.textContent.trim() || "Spillet",
    question: app.querySelector(".clue-text")?.textContent.trim() || "",
    hasImage: !!app.querySelector(".clue-image"),
    selected: document.querySelector("#buzz-callout:not([hidden]):not(.buzz-callout--scored) #buzz-callout-team")?.textContent || "",
    actions,
    wagers
  };
}

let hostViewTimer = null;
function queueHostView() {
  if (!state.game?.hostPhone || ![...buzzer.connections].some(connection => connection.host)) return;
  clearTimeout(hostViewTimer);
  hostViewTimer = setTimeout(() => {
    buzzer.connections.forEach(connection => {
      if (connection.host) sendHostAnswer(connection);
    });
  }, 100);
}

function buzzClock() {
  return performance.timeOrigin + performance.now();
}

function decideBuzz() {
  buzzer.decideTimerId = null;
  if (buzzer.phase !== "open" || !buzzer.pending.size) return;
  const [team] = [...buzzer.pending].reduce((best, entry) => entry[1] < best[1] ? entry : best);
  buzzer.pending.clear();
  buzzer.phase = "buzzed";
  buzzer.buzzedTeam = team;
  broadcastBuzzState();
  buzzer.onBuzz?.(team);
  updateBuzzUi();
}

function resetBuzzDecision() {
  clearTimeout(buzzer.decideTimerId);
  buzzer.decideTimerId = null;
  buzzer.pending.clear();
}

function joinedBuzzTeams() {
  return new Set([...buzzer.connections].map(connection => connection.teamIndex).filter(team => team !== null));
}

function openBuzzers(onBuzz) {
  resetBuzzDecision();
  buzzer.onBuzz = onBuzz;
  buzzer.buzzedTeam = null;
  buzzer.openedAt = buzzClock();
  buzzer.phase = state.players.every((_, index) => buzzer.lockedOut.has(index)) ? "idle" : "open";
  broadcastBuzzState();
  updateBuzzUi();
}

function closeBuzzers() {
  resetBuzzDecision();
  buzzer.phase = "idle";
  buzzer.buzzedTeam = null;
  buzzer.onBuzz = null;
  broadcastBuzzState();
  updateBuzzUi();
}

function resetBuzzRound() {
  buzzer.lockedOut.clear();
  closeBuzzers();
}

function updateBuzzUi() {
  const joined = joinedBuzzTeams();
  const openButton = document.querySelector("#buzz-open");
  const hostConnected = [...buzzer.connections].some(connection => connection.host);
  if (openButton) {
    const game = state.game;
    openButton.hidden = !game || !(game.buzzers || game.hostPhone) ||
      buzzer.status === "unavailable" || !document.querySelector(".board-screen");
    const connected = (game?.buzzers ? joined.size : 0) + (game?.hostPhone && hostConnected ? 1 : 0);
    const total = (game?.buzzers ? state.players.length : 0) + (game?.hostPhone ? 1 : 0);
    openButton.querySelector(".buzz-open-count").textContent = `${connected}/${total}`;
    openButton.setAttribute("aria-label", `Enheder: ${connected} af ${total} forbundet`);
    openButton.title = `Enheder: ${connected} af ${total} forbundet`;
  }
  const indicator = document.querySelector("#buzz-indicator");
  if (indicator) indicator.hidden = buzzer.phase !== "open" || !joined.size;
  const dialog = document.querySelector("#buzz-dialog");
  if (!dialog?.open || !state.game) return;
  const statusText = {
    off: "Buzzerne er slået fra.",
    unavailable: "Buzzere virker ikke i denne browser.",
    connecting: "Forbinder …",
    reconnecting: "Forbindelsen blev afbrudt – prøver igen …",
    ready: "Klar! Telefonerne kan forbinde nu."
  }[buzzer.status] || "";
  const status = dialog.querySelector("#buzz-status");
  status.textContent = statusText;
  status.dataset.status = buzzer.status;
  const counts = state.players.map((_, index) =>
    [...buzzer.connections].filter(connection => connection.teamIndex === index).length);
  const teams = state.game.buzzers ? state.players.map((player, index) => `
    <li class="team-colored${counts[index] ? " is-connected" : ""}" style="--team-color: ${playerColor(player, index)}">
      <span class="buzz-team-dot" aria-hidden="true"></span>
      <span class="buzz-team-name">${escapeHtml(player.name)}</span>
      <span class="buzz-team-state">${counts[index]
        ? `Forbundet${counts[index] > 1 ? ` (${counts[index]} telefoner)` : ""}`
        : "Ikke forbundet"}</span>
    </li>
  `).join("") : "";
  const host = state.game.hostPhone ? `
    <li class="team-colored${hostConnected ? " is-connected" : ""}" style="--team-color: var(--gold)">
      <span class="buzz-team-dot" aria-hidden="true"></span>
      <span class="buzz-team-name">Quizmaster</span>
      <span class="buzz-team-state" role="status">${hostConnected ? "Forbundet" : "Ikke forbundet"}</span>
    </li>
  ` : "";
  dialog.querySelector("#buzz-teams").innerHTML = teams + host;
}

function renderBuzzDialog() {
  const dialog = document.querySelector("#buzz-dialog");
  const code = state.game?.buzzCode || "";
  const url = buzzJoinUrl(code);
  const shortUrl = buzzJoinUrl("").replace(/^https?:\/\//, "");
  dialog.querySelector("#buzz-code").textContent = code;
  dialog.querySelector("#buzz-url").textContent = shortUrl;
  dialog.querySelector("#buzz-teams").hidden = !state.game.buzzers && !state.game.hostPhone;
  const qrBox = dialog.querySelector("#buzz-qr");
  if (typeof qrcode === "function" && code) {
    const qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    qrBox.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    qrBox.querySelector("svg")?.setAttribute("aria-hidden", "true");
    qrBox.hidden = false;
  } else {
    qrBox.hidden = true;
  }
  updateBuzzUi();
}

function openBuzzDialog({ beforeBoard = false } = {}) {
  const dialog = document.querySelector("#buzz-dialog");
  if (!state.game || dialog.open || document.querySelector("dialog[open]")) return;
  dialog.dataset.beforeBoard = String(beforeBoard);
  document.querySelector("#close-buzz").textContent = beforeBoard ? "Start spillet" : "Luk";
  dialog.showModal();
  renderBuzzDialog();
  document.querySelector("#close-buzz").focus();
}

function setupBuzzDialog() {
  const dialog = document.querySelector("#buzz-dialog");
  document.querySelector("#buzz-open").addEventListener("click", () => {
    if (document.querySelector(".tile-zoom, .skaal-overlay")) return;
    openBuzzDialog();
  });
  document.querySelector("#close-buzz").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    const box = dialog.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right
      || event.clientY < box.top || event.clientY > box.bottom;
    if (dialog.dataset.beforeBoard !== "true" && event.target === dialog && outside) dialog.close();
  });
  dialog.addEventListener("cancel", event => {
    if (dialog.dataset.beforeBoard === "true") event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    if (dialog.dataset.beforeBoard === "true") {
      dialog.dataset.beforeBoard = "false";
      buzzWaitingForBoard = false;
      scheduleSound("start");
      renderBoard({ intro: true });
      return;
    }
    const openButton = document.querySelector("#buzz-open");
    if (openButton && !openButton.hidden) openButton.focus();
  });
}

function renderSetup() {
  stopClueTimer();
  applyVisualTheme();
  if (!state.players.length) state.players = [{ name: "", score: 0 }, { name: "", score: 0 }];
  let addedNames = false;
  if (!state.sillyNamesMigrated) {
    state.players.forEach((player, index) => {
      const match = player.name.match(/^(\S+)(?: ([2-9]\d*|1\d+))?$/);
      const pair = match && PLAYER_NAME_PAIRS.find(([oldName]) => oldName === match[1]);
      if (!pair) return;
      const base = pair[1];
      let suffix = match[2] ? Number(match[2]) : 1;
      let replacement = suffix === 1 ? base : `${base} ${suffix}`;
      while (state.players.some((other, otherIndex) =>
        otherIndex !== index && other.name.trim().toLocaleLowerCase("da") === replacement.toLocaleLowerCase("da")
      )) {
        suffix++;
        replacement = `${base} ${suffix}`;
      }
      player.name = replacement;
    });
    state.sillyNamesMigrated = true;
    addedNames = true;
  }
  state.players.slice(0, 2).forEach(player => {
    if (!player.name.trim()) {
      player.name = randomPlayerName();
      addedNames = true;
    }
  });
  if (addedNames) saveState();

  showScreen(`
    <section class="screen setup-card">
      <h1 tabindex="-1">${t("gameTitle")}</h1>
      ${photoMigrationNotice ? `<p class="validation-message" role="status">${escapeHtml(photoMigrationNotice)}</p>` : ""}
      <label for="theme-select">${t("chooseTheme")}</label>
      <div class="quiz-selection">
        <select id="theme-select">
          ${state.themes.map(theme => `
            <option value="${theme.id}" ${theme.id === state.activeThemeId ? "selected" : ""}>${escapeHtml(localized(theme, "name"))}</option>
          `).join("")}
        </select>
        <button class="secondary" id="edit-themes">${t("editThemes")}</button>
      </div>
      <h2 class="setup-team-heading">${t("players")}</h2>
      <div class="players-list" id="players-list"></div>
      <p class="validation-message" id="players-error" role="alert" hidden>${t("minimumPlayers")}</p>
      <p class="validation-message start-error" id="start-error" role="alert" hidden></p>
      <label class="buzz-option">
        <input type="checkbox" id="use-buzzers" ${state.useBuzzers ? "checked" : ""}>
        <span class="buzz-option-text">
          <strong>Brug telefoner som buzzere</strong>
          <small>Holdene forbinder med en spilkode. Slå fra, hvis I bare råber svarene.</small>
        </span>
      </label>
      <label class="buzz-option">
        <input type="checkbox" id="use-host-phone" ${state.useHostPhone ? "checked" : ""}>
        <span class="buzz-option-text">
          <strong>Brug telefon som quizmaster fjernbetjening</strong>
          <small>Vælg spørgsmål og hold, se svarene og styr point fra telefonen.</small>
        </span>
      </label>
      <div class="setup-actions">
        <button class="primary" id="start-game">${t("startGame")}</button>
      </div>
    </section>
  `);

  const list = document.querySelector("#players-list");
  const addButton = document.createElement("button");

  function drawPlayers() {
    applyPlayerColors(state.players);
    list.innerHTML = state.players.map((player, index) => `
      <div class="player-input" style="--team-color: ${player.color}">
        <span class="player-number" aria-hidden="true">${index + 1}</span>
        <input id="player-${index}" aria-label="Navn på spiller eller hold ${index + 1}"
          value="${escapeHtml(player.name)}" maxlength="30">
        <button class="player-color-toggle" type="button" popovertarget="player-colors-${index}"
          aria-label="Vælg farve for spiller eller hold ${index + 1}" title="Vælg holdfarve"></button>
        <button class="icon-button remove-player" data-index="${index}" title="${t("remove")}">${t("remove")}</button>
        <div class="player-colors" id="player-colors-${index}" popover role="group" aria-label="Farve for spiller eller hold ${index + 1}">
          ${PLAYER_COLORS.map((color, colorIndex) => {
            const holder = state.players.find((other, otherIndex) => otherIndex !== index && other.color === color);
            const label = holder
              ? `${PLAYER_COLOR_NAMES[colorIndex]} – byt med ${holder.name.trim() || "et andet hold"}`
              : PLAYER_COLOR_NAMES[colorIndex];
            return `
            <button class="player-color${holder ? " player-color--taken" : ""}" type="button" data-index="${index}" data-color="${color}"
              style="--swatch-color: ${color}" aria-label="${escapeHtml(label)}"
              title="${escapeHtml(label)}" aria-pressed="${player.color === color}"></button>
          `;
          }).join("")}
        </div>
      </div>
    `).join("");

    list.querySelectorAll("input").forEach((input, index) => {
      input.addEventListener("input", () => {
        state.players[index].name = input.value;
        saveState();
      });
    });

    list.querySelectorAll(".player-color").forEach(button => {
      button.addEventListener("click", () => {
        const index = Number(button.dataset.index);
        const player = state.players[index];
        const other = state.players.find(item => item !== player && item.color === button.dataset.color);
        if (other) other.color = player.color;
        player.color = button.dataset.color;
        button.parentElement.hidePopover();
        drawPlayers();
        saveState();
        list.querySelectorAll(".player-color-toggle")[index].focus();
      });
    });

    list.querySelectorAll(".player-colors").forEach(palette => {
      palette.addEventListener("beforetoggle", event => {
        if (event.newState !== "open") return;
        const rect = palette.parentElement.querySelector(".player-color-toggle").getBoundingClientRect();
        palette.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 190))}px`;
        palette.style.top = `${rect.bottom + 104 <= window.innerHeight ? rect.bottom + 6 : Math.max(8, rect.top - 104)}px`;
      });
    });

    list.querySelectorAll(".remove-player").forEach(button => {
      button.addEventListener("click", () => {
        const error = document.querySelector("#players-error");
        if (state.players.length <= 2) {
          error.textContent = t("minimumPlayers");
          error.hidden = false;
          return;
        }
        error.hidden = true;
        const index = Number(button.dataset.index);
        state.players.splice(index, 1);
        drawPlayers();
        saveState();
        list.querySelector(`#player-${Math.min(index, state.players.length - 1)}`).focus();
      });
    });
  }

  drawPlayers();

  addButton.className = "secondary";
  addButton.textContent = t("addPlayer");
  addButton.addEventListener("click", () => {
    if (state.players.length >= MAX_PLAYERS) {
      const error = document.querySelector("#players-error");
      error.textContent = `Maks. ${MAX_PLAYERS} spillere/hold.`;
      error.hidden = false;
      return;
    }
    document.querySelector("#players-error").hidden = true;
    state.players.push({ name: randomPlayerName(), score: 0 });
    drawPlayers();
    saveState();
    list.querySelector(`#player-${state.players.length - 1}`).focus();
  });
  document.querySelector(".setup-card .setup-actions").prepend(addButton);

  const startError = document.querySelector("#start-error");
  const hideStartError = () => { startError.hidden = true; };
  list.addEventListener("input", hideStartError);

  document.querySelector("#theme-select").addEventListener("change", event => {
    state.activeThemeId = event.target.value;
    applyVisualTheme();
    saveState();
    hideStartError();
  });

  document.querySelector("#edit-themes").addEventListener("click", renderEditor);
  document.querySelector("#use-buzzers").addEventListener("change", event => {
    state.useBuzzers = event.target.checked;
    saveState();
  });
  document.querySelector("#use-host-phone").addEventListener("change", event => {
    state.useHostPhone = event.target.checked;
    saveState();
  });
  document.querySelector("#start-game").addEventListener("click", () => {
    const players = state.players
      .map(player => ({ ...player, name: player.name.trim(), score: 0 }))
      .filter(player => player.name);
    let problem = "";
    if (players.length < 2) problem = t("needPlayers");
    else if (players.length > MAX_PLAYERS) problem = `Fjern spillere/hold, så der højst er ${MAX_PLAYERS}, før spillet startes.`;
    else if (getTheme().categories.length > MAX_CATEGORIES) problem = `Fjern kategorier, så quizzen højst har ${MAX_CATEGORIES}, før spillet startes.`;
    else if (!isThemePlayable(getTheme())) problem = t("incompleteQuiz");
    if (problem) {
      startError.textContent = problem;
      startError.hidden = false;
      return;
    }
    state.players = players;
    state.game = {
      activePlayer: 0,
      usedClues: [],
      skaalClues: pickSkaalClues(),
      buzzers: !!state.useBuzzers,
      hostPhone: !!state.useHostPhone
    };
    buzzWaitingForBoard = state.game.buzzers || state.game.hostPhone;
    saveState();
    if (state.game.buzzers || state.game.hostPhone) {
      showScreen(`<section class="screen setup-card"><h1 tabindex="-1">${t("gameTitle")}</h1></section>`);
      openBuzzDialog({ beforeBoard: true });
    } else {
      scheduleSound("start");
      renderBoard({ intro: true });
    }
  });
}

function clueKey(categoryIndex, clueIndex) {
  return `${categoryIndex}-${clueIndex}`;
}

function pickSkaalClues(used = []) {
  if (getVisualTheme() !== "newyear") return [];
  const open = getTheme().categories
    .flatMap((category, categoryIndex) => category.clues.map((_, clueIndex) => clueKey(categoryIndex, clueIndex)))
    .filter(key => !used.includes(key));
  for (let i = open.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [open[i], open[j]] = [open[j], open[i]];
  }
  return open.slice(0, SKAAL_TILE_COUNT);
}

function takeSkaalClue(key) {
  const skaal = state.game.skaalClues || [];
  if (getVisualTheme() !== "newyear" || !skaal.includes(key)) return false;
  state.game.skaalClues = skaal.filter(item => item !== key);
  saveState();
  return true;
}

function showSkaal(done) {
  const motion = motionAllowed();
  document.querySelector("#app").inert = true;
  document.querySelector("#game-status").textContent = "Skååål!";
  scheduleSound("skaal");
  const glass = side => `
    <svg class="skaal-glass skaal-glass--${side}" viewBox="0 0 60 160" aria-hidden="true">
      <path d="M15 34 H45 L43 68 Q30 84 17 68 Z" fill="#f6ca70" opacity=".92"/>
      <circle cx="26" cy="60" r="2" fill="#fff8e8"/><circle cx="34" cy="50" r="1.6" fill="#fff8e8"/>
      <circle cx="29" cy="42" r="1.3" fill="#fff8e8"/>
      <path d="M12 8 H48 L44 70 Q30 88 16 70 Z" fill="rgba(255,255,255,.14)" stroke="#fff8e8" stroke-width="3" stroke-linejoin="round"/>
      <path d="M30 84 V140" stroke="#fff8e8" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="30" cy="144" rx="18" ry="5" fill="#fff8e8"/>
    </svg>`;
  const overlay = document.createElement("div");
  overlay.className = "skaal-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Skååål!");
  overlay.innerHTML = `
    ${Array.from({ length: 16 }, (_, i) => `<i class="skaal-bubble" aria-hidden="true" style="--x: ${(i * 41 + 9) % 100}%; --delay: ${(i % 8) * .18}s; --size: ${6 + (i % 4) * 3}px"></i>`).join("")}
    <div class="skaal-glasses" aria-hidden="true">
      ${glass("left")}${glass("right")}
      <span class="skaal-burst">${Array.from({ length: 12 }, (_, i) => `<i style="--angle: ${i * 30}deg"></i>`).join("")}</span>
    </div>
    <strong class="skaal-text">Skååål!</strong>
    <button class="primary skaal-continue" type="button">Videre til spørgsmålet</button>
  `;
  document.body.appendChild(overlay);
  const button = overlay.querySelector(".skaal-continue");
  let closed = false;
  button.addEventListener("click", () => {
    if (closed) return;
    closed = true;
    overlay.classList.add("skaal-overlay--closing");
    setTimeout(() => {
      overlay.remove();
      done();
    }, motion ? 300 : 0);
  });
  button.focus({ preventScroll: true });
}

function allCluesPlayed() {
  const used = new Set(state.game.usedClues);
  return getTheme().categories.every((category, categoryIndex) =>
    category.clues.every((_, clueIndex) => used.has(clueKey(categoryIndex, clueIndex)))
  );
}

function stopClueTimer() {
  if (clueTimerId !== null) {
    clearTimeout(clueTimerId);
    clueTimerId = null;
  }
}

function updateBoardOverflow() {
  const board = document.querySelector(".board");
  if (!board) return;
  const overflows = board.scrollWidth > board.clientWidth;
  document.querySelector("#board-scroll-hint").hidden = !overflows;
  board.tabIndex = overflows ? 0 : -1;
  if (overflows) board.setAttribute("aria-describedby", "board-scroll-hint");
  else board.removeAttribute("aria-describedby");
}

function renderBoard({ intro = false } = {}) {
  stopClueTimer();
  applyVisualTheme();
  const theme = getTheme();
  const categories = theme.categories;
  const used = new Set(state.game.usedClues);
  if (!Array.isArray(state.game.skaalClues)) {
    state.game.skaalClues = pickSkaalClues(state.game.usedClues);
    saveState();
  }
  const total = categories.reduce((count, category) => count + category.clues.length, 0);

  showScreen(`
    <section class="screen board-screen${intro ? " board-screen--intro" : ""}">
      <header class="game-header">
        <h1 tabindex="-1" id="board-title">${escapeHtml(localized(theme, "name"))}</h1>
        <p class="board-progress">${used.size} af ${total} spillet</p>
        <p class="board-scroll-hint" id="board-scroll-hint" hidden>${t("boardScroll")}</p>
      </header>
      <div class="board" role="group" aria-labelledby="board-title"
        style="--category-count: ${categories.length}">
        ${categories.map((category, categoryIndex) => `
          <div class="category ${localized(category, "name").length > 24 ? "category--long" : ""}" style="--col: ${categoryIndex}">${escapeHtml(localized(category, "name"))}</div>
        `).join("")}
        ${[0, 1, 2, 3, 4].map(clueIndex => categories.map((category, categoryIndex) => {
          const clue = category.clues[clueIndex];
          if (!clue) return `<div class="clue-button used" aria-hidden="true"></div>`;
          const played = used.has(clueKey(categoryIndex, clueIndex));
          return `
            <button class="clue-button${played ? " used" : ""}" style="--col: ${categoryIndex}; --row: ${clueIndex}"
              data-category="${categoryIndex}" data-clue="${clueIndex}"
              aria-label="${escapeHtml(localized(category, "name"))}, ${clue.value} ${t("pointValue")}${played ? `: ${t("played")}` : ""}"
              ${played ? "disabled" : ""}>
              ${played
                ? `<span class="tile-check" aria-hidden="true"></span><span class="tile-unit">${t("played")}</span>`
                : `<span class="tile-value">${clue.value}</span><span class="tile-unit">${t("points")}</span>`}
            </button>
          `;
        }).join("")).join("")}
      </div>
      <div class="scoreboard">
        ${rankedPlayers().map((player, place) => `
          <div class="score-chip team-colored ${player.index === state.game.activePlayer ? "active" : ""}" data-player-index="${player.index}" style="--team-color: ${playerColor(player, player.index)}">
            <span class="score-chip-number" aria-hidden="true">${place + 1}</span>
            <div class="score-chip-info">
              <span class="score-chip-name">${escapeHtml(player.name)}</span>
              <strong><span class="score-value">${player.score}</span> <span class="score-chip-unit">${t("points")}</span></strong>
              ${player.index === state.game.activePlayer ? `<span class="score-chip-turn">${t("nextTurn")}</span>` : ""}
            </div>
          </div>
        `).join("")}
      </div>
      <div class="board-actions">
        ${state.game.lastScore ? `<button class="secondary" id="undo-score">Fortryd seneste spørgsmål</button>` : ""}
        <button class="secondary" id="finish-game">${t("finishGame")}</button>
      </div>
    </section>
  `);
  updateBoardOverflow();
  updateBuzzUi();
  document.querySelectorAll(".clue-button:not(.used)").forEach(button => {
    button.addEventListener("click", () => {
      if (document.querySelector(".tile-zoom, .skaal-overlay")) return;
      const categoryIndex = Number(button.dataset.category);
      const clueIndex = Number(button.dataset.clue);
      const openClue = () => zoomFromTile(button, () => renderClue(categoryIndex, clueIndex));
      if (takeSkaalClue(clueKey(categoryIndex, clueIndex))) {
        showSkaal(openClue);
        return;
      }
      scheduleSound("select");
      openClue();
    });
  });

  document.querySelector("#finish-game").addEventListener("click", () => {
    if (document.querySelector(".tile-zoom, .skaal-overlay")) return;
    renderResults(true);
  });
  const undoButton = document.querySelector("#undo-score");
  if (undoButton) undoButton.addEventListener("click", () => {
    if (document.querySelector(".tile-zoom, .skaal-overlay")) return;
    const last = state.game.lastScore;
    if (Array.isArray(last.previousScores)) {
      last.previousScores.forEach((score, index) => {
        if (state.players[index]) state.players[index].score = score;
      });
    } else if (Number.isInteger(last.playerIndex)) state.players[last.playerIndex].score = last.previousScore;
    state.game.usedClues = state.game.usedClues.filter(key => key !== last.clueKey);
    if (last.restoreTurn) state.game.activePlayer = last.previousActivePlayer;
    delete state.game.lastScore;
    saveState();
    renderBoard();
  });
}

function renderClue(categoryIndex, clueIndex) {
  stopClueTimer();
  applyVisualTheme();
  const pendingClue = state.game.pendingClue;
  const theme = getTheme();
  const category = theme.categories[categoryIndex];
  const clue = category.clues[clueIndex];
  const motion = motionAllowed();
  const questionParts = localized(clue, "clue").split(/(\s+)/);
  const wordCount = questionParts.filter(part => part.trim()).length;
  const wordStep = Math.min(45, 700 / Math.max(1, wordCount));
  let wordIndex = 0;
  const questionMarkup = questionParts.map(part => part.trim()
    ? `<span class="clue-word" style="--word-delay: ${Math.round(250 + wordIndex++ * wordStep)}ms">${escapeHtml(part)}</span>`
    : part).join("");
  const revealMs = motion ? Math.round(250 + wordCount * wordStep + 350) : 0;

  showScreen(`
    <section class="clue-screen">
      <div class="clue-top">
        <div class="clue-timer" role="timer" aria-label="${t("timeRemaining")}">
          <span>${t("timeRemaining")}</span> <strong id="clue-timer-value">${clueSeconds(theme)}</strong> sek.
        </div>
        <p class="buzz-indicator" id="buzz-indicator" hidden>Buzzerne er åbne</p>
      </div>
      <div class="clue-stage">
        <p class="clue-meta"><span>${escapeHtml(localized(category, "name"))}</span><strong>${clue.value} ${t("points")}</strong></p>
        <h1 class="clue-text" tabindex="-1">${questionMarkup}</h1>
        ${clueImageMarkup(clue)}
        ${answerMarkup(localized(clue, "answer"))}
      </div>
      <div>
        <p class="clue-timeout" id="clue-timeout" role="status" hidden>${t("timeExpired")}</p>
        <div class="buzz-callout team-colored" id="buzz-callout" hidden>
          <p class="buzz-callout-title" role="status" tabindex="-1"><strong id="buzz-callout-team"></strong> skal svare!</p>
          <div class="buzz-callout-actions" id="buzz-reveal-actions">
            <button class="primary" id="reveal-answer" type="button">${t("revealAnswer")}</button>
            <button class="secondary" id="cancel-team-answer" type="button">Tilbage</button>
          </div>
          <div class="buzz-callout-actions" id="buzz-callout-actions" hidden>
            <button class="score-button correct" id="buzz-correct">${t("correct")}</button>
            <button class="score-button incorrect" id="buzz-wrong">${t("wrong")}</button>
          </div>
          <div hidden>
            <button id="host-correct" type="button">${t("correct")}</button>
            <button id="host-wrong" type="button">${t("wrong")}</button>
          </div>
          <p class="shortcut-hint" id="reveal-shortcut-hint">Tast <kbd>Mellemrum</kbd> for at vise svaret</p>
          <p class="shortcut-hint" id="score-shortcut-hint" hidden>Tast <kbd>R</kbd> for rigtigt · <kbd>F</kbd> for forkert</p>
        </div>
        <div class="manual-teams" id="manual-teams">
          <p>Vælg holdet, der skal svare</p>
          <div class="manual-team-buttons">
            ${rankedPlayers().map((player, place) => `
              <button class="score-chip team-colored manual-team"
                data-team="${player.index}" data-shortcut="${place + 1}" type="button"
                aria-keyshortcuts="${place + 1}" style="--team-color: ${playerColor(player, player.index)}">
                <span class="score-chip-number" aria-hidden="true">${place + 1}</span>
                <span class="score-chip-info">
                  <span class="score-chip-name">${escapeHtml(player.name)}</span>
                </span>
              </button>
            `).join("")}
          </div>
          <button class="secondary" id="pass-clue" type="button">${t("noPoints")}</button>
        </div>
        <div class="clue-actions">
          <button class="secondary" id="timeout-back" hidden>${t("backBoard")}</button>
        </div>
        <p class="shortcut-hint" id="timeout-shortcut-hint" hidden>Tast <kbd>Mellemrum</kbd> for at fortsætte</p>
      </div>
    </section>
  `);

  const timer = document.querySelector(".clue-timer");
  const timerValue = document.querySelector("#clue-timer-value");
  const answer = document.querySelector("#answer");
  const duration = clueSeconds(theme) * 1000;
  const scoresBefore = pendingClue ? pendingClue.previousScores : state.players.map(player => player.score);
  const orderBefore = rankedPlayers().map(player => player.index);
  const timerHolds = new Set();
  let deadline = Infinity;
  let expired = false;
  let lastTimerSecond = null;
  let timerPhase = "waiting";
  let pausedRemaining = duration;
  let answeringTeam = null;
  let scored = false;
  if (pendingClue) pendingClue.lockedOut.forEach(team => buzzer.lockedOut.add(team));
  setHostAnswer(localized(clue, "answer"));

  clueTimerControl = {
    pause(reason = "info") {
      timerHolds.add(reason);
      if (timerPhase === "running") pausedRemaining = Math.max(0, deadline - Date.now());
      if (timerPhase !== "waiting" && timerPhase !== "running") return;
      stopClueTimer();
      deadline = Infinity;
      timerPhase = `paused-${timerPhase}`;
    },
    resume(reason = "info") {
      timerHolds.delete(reason);
      if (timerHolds.size) return;
      if (timerPhase === "paused-waiting") startClueTimer();
      if (timerPhase !== "paused-running") return;
      timerPhase = "running";
      deadline = Date.now() + pausedRemaining;
      updateClueTimer();
    }
  };

  function settleClue(scoring = null) {
    completeClue(categoryIndex, clueIndex, scoring, scoresBefore);
  }

  function awardTeam(playerIndex, isCorrect, fromHost = false) {
    if (scored || (fromHost ? !answer.hidden : answer.hidden) ||
        answeringTeam !== playerIndex || buzzer.lockedOut.has(playerIndex)) return;
    scored = true;
    const previousScore = state.players[playerIndex].score;
    scheduleSound(isCorrect ? "correct" : "wrong");
    state.players[playerIndex].score += isCorrect ? clue.value : -clue.value;
    if (fromHost && !isCorrect) buzzer.lockedOut.add(playerIndex);
    const retry = fromHost && !isCorrect &&
      state.players.some((_, index) => !buzzer.lockedOut.has(index));
    if (retry) {
      state.game.pendingClue = {
        categoryIndex, clueIndex, previousScores: scoresBefore,
        lockedOut: [...buzzer.lockedOut]
      };
      saveState();
    } else {
      if (fromHost) {
        stopClueTimer();
        timerPhase = "done";
        closeBuzzers();
        timer.hidden = true;
        answer.hidden = false;
      }
      settleClue({ playerIndex, previousScore, isCorrect });
    }
    broadcastBuzzState();
    const callout = document.querySelector("#buzz-callout");
    const title = callout.querySelector(".buzz-callout-title");
    title.replaceChildren(callout.querySelector("#buzz-callout-team"), ` svarede ${isCorrect ? "rigtigt" : "forkert"}!`);
    callout.classList.add("buzz-callout--scored");
    document.querySelector("#buzz-reveal-actions").hidden = true;
    document.querySelector("#buzz-callout-actions").hidden = true;
    document.querySelector("#reveal-shortcut-hint").hidden = true;
    document.querySelector("#score-shortcut-hint").hidden = true;
    if (!retry) screenKeyHandler = null;
    title.focus();
    showScoreEffect(playerIndex, isCorrect, clue.value);
    const feedbackMs = soundsEnabled() ? SCORE_FEEDBACK_MS : motion ? 1900 : 900;
    scoreFeedbackTimerId = setTimeout(() => {
      if (!retry) {
        continueAfterClue();
        return;
      }
      scored = false;
      answeringTeam = null;
      callout.hidden = true;
      callout.classList.remove("buzz-callout--scored", "score-chip--negative");
      title.classList.remove("score-bump", "score-droop");
      callout.querySelectorAll(".score-change, .score-confetti-layer").forEach(element => element.remove());
      document.querySelector("#buzz-reveal-actions").hidden = false;
      document.querySelector("#reveal-shortcut-hint").hidden = false;
      document.querySelector("#manual-teams").hidden = false;
      openClueBuzzers();
      clueTimerControl.resume("buzz");
      document.querySelector(".manual-team:not(:disabled)")?.focus();
    }, feedbackMs);
  }

  function selectAnsweringTeam(team, fromBuzzer = true) {
    hostScreenId += 1;
    answeringTeam = team;
    clueTimerControl.pause("buzz");
    document.querySelector(".clue-text").classList.add("clue-text--shown");
    if (fromBuzzer) playBuzzSound(team);
    else scheduleSound("buzz");
    const player = state.players[team];
    const callout = document.querySelector("#buzz-callout");
    callout.style.setProperty("--team-color", playerColor(player, team));
    const teamName = callout.querySelector("#buzz-callout-team");
    teamName.textContent = player.name;
    callout.querySelector(".buzz-callout-title").replaceChildren(teamName, " skal svare!");
    callout.hidden = false;
    document.querySelector("#manual-teams").hidden = true;
    document.querySelector("#reveal-answer").focus();
  }

  function openClueBuzzers() {
    openBuzzers(selectAnsweringTeam);
    document.querySelectorAll(".manual-team").forEach(button => {
      button.disabled = buzzer.lockedOut.has(Number(button.dataset.team));
    });
  }

  document.querySelectorAll(".manual-team").forEach(button => {
    button.addEventListener("click", () => {
      const team = Number(button.dataset.team);
      if (buzzer.phase !== "open" || buzzer.lockedOut.has(team)) return;
      if (Date.now() >= deadline) {
        expireClue();
        return;
      }
      resetBuzzDecision();
      buzzer.phase = "buzzed";
      buzzer.buzzedTeam = team;
      broadcastBuzzState();
      updateBuzzUi();
      selectAnsweringTeam(team, false);
    });
  });

  document.querySelector("#cancel-team-answer").addEventListener("click", () => {
    if (answeringTeam === null || !answer.hidden) return;
    answeringTeam = null;
    document.querySelector("#buzz-callout").hidden = true;
    document.querySelector("#manual-teams").hidden = false;
    openClueBuzzers();
    clueTimerControl.resume("buzz");
  });

  document.querySelector("#buzz-correct").addEventListener("click", () => {
    if (answeringTeam === null || answer.hidden || document.querySelector("#buzz-callout").hidden) return;
    awardTeam(answeringTeam, true);
  });

  document.querySelector("#buzz-wrong").addEventListener("click", () => {
    if (answeringTeam === null || answer.hidden || document.querySelector("#buzz-callout").hidden) return;
    awardTeam(answeringTeam, false);
  });
  document.querySelector("#host-correct").addEventListener("click", () => {
    if (answeringTeam === null || !answer.hidden || document.querySelector("#buzz-callout").hidden) return;
    awardTeam(answeringTeam, true, true);
  });
  document.querySelector("#host-wrong").addEventListener("click", () => {
    if (answeringTeam === null || !answer.hidden || document.querySelector("#buzz-callout").hidden) return;
    awardTeam(answeringTeam, false, true);
  });
  function expireClue() {
    if (expired) return;
    expired = true;
    timerPhase = "done";
    stopClueTimer();
    closeBuzzers();
    const manualTeams = document.querySelector("#manual-teams");
    const moveFocus = manualTeams.contains(document.activeElement);
    manualTeams.hidden = true;
    scheduleSound("timeout");
    settleClue();
    document.querySelector("#clue-timer-value").textContent = "0";
    timer.style.setProperty("--time-left", "0");
    timer.classList.add("ending");
    answer.hidden = false;
    document.querySelector("#timeout-shortcut-hint").hidden = false;
    document.querySelector("#clue-timeout").hidden = false;
    const continueButton = document.querySelector("#timeout-back");
    if (allCluesPlayed()) {
      continueButton.textContent = hasFinalClue(theme) ? t("startFinal") : t("showResults");
    }
    continueButton.hidden = false;
    if (moveFocus) answer.focus();
  }

  function updateClueTimer() {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      expireClue();
      return;
    }
    const seconds = Math.ceil(remaining / 1000);
    if (seconds !== lastTimerSecond) {
      lastTimerSecond = seconds;
      if (seconds <= 3) {
        scheduleSound("tick");
        if (motion) {
          timerValue.animate([{ transform: "scale(1.7)" }, { transform: "scale(1)" }], { duration: 400, easing: "ease-out" });
        }
      }
    }
    timerValue.textContent = seconds;
    timer.style.setProperty("--time-left", remaining / duration);
    timer.classList.toggle("ending", seconds <= 3);
    clueTimerId = setTimeout(updateClueTimer, Math.min(remaining, 250));
  }

  document.querySelector("#reveal-answer").addEventListener("click", event => {
    if (answeringTeam === null || !answer.hidden) return;
    stopClueTimer();
    timerPhase = "done";
    closeBuzzers();
    scheduleSound("reveal");
    timer.hidden = true;
    answer.hidden = false;
    document.querySelector("#buzz-callout-actions").hidden = false;
    document.querySelector("#cancel-team-answer").hidden = true;
    document.querySelector("#reveal-shortcut-hint").hidden = true;
    document.querySelector("#score-shortcut-hint").hidden = false;
    event.currentTarget.hidden = true;
    answer.focus();
  });

  document.querySelector("#pass-clue").addEventListener("click", () => {
    if (answeringTeam !== null || !answer.hidden) return;
    if (Date.now() >= deadline) {
      expireClue();
      return;
    }
    scheduleSound("pass");
    settleClue();
    continueAfterClue();
  });
  document.querySelector("#timeout-back").addEventListener("click", continueAfterClue);
  function startClueTimer() {
    timerPhase = "running";
    deadline = Date.now() + duration;
    updateClueTimer();
  }
  openClueBuzzers();
  if (revealMs) clueTimerId = setTimeout(startClueTimer, revealMs);
  else startClueTimer();
  if (document.querySelector("#info-dialog").open) clueTimerControl.pause();

  screenKeyHandler = event => {
    if (scored) return false;
    const reveal = document.querySelector("#reveal-answer");
    const continueButton = document.querySelector("#timeout-back");
    const callout = document.querySelector("#buzz-callout");
    if (!callout.hidden) {
      if (event.code === "Space" && !reveal.hidden) {
        reveal.click();
        return true;
      }
      if (answer.hidden) return false;
      const digit = /^(?:Digit|Numpad)([1-8])$/.exec(event.code);
      const forTeam = digit && orderBefore[Number(digit[1]) - 1] === answeringTeam;
      const target = event.code === "KeyR" || (forTeam && !event.shiftKey) ? "#buzz-correct"
        : event.code === "KeyF" || (forTeam && event.shiftKey) ? "#buzz-wrong" : null;
      if (target) document.querySelector(target).click();
      return !!target;
    }
    const digit = /^(?:Digit|Numpad)([1-8])$/.exec(event.code);
    if (digit && !event.shiftKey) {
      const team = document.querySelector(`.manual-team[data-shortcut="${digit[1]}"]`);
      if (team && !team.disabled && !team.closest("[hidden]")) {
        team.click();
        return true;
      }
    }
    if (event.code === "Space") {
      const target = !continueButton.hidden ? continueButton : null;
      target?.click();
      return !!target;
    }
    if (event.code === "Digit0" || event.code === "Numpad0") {
      const pass = document.querySelector("#pass-clue");
      if (!pass.closest("[hidden]")) {
        pass.click();
        return true;
      }
    }
    return false;
  };
}

function completeClue(categoryIndex, clueIndex, scoring = null, previousScores = null) {
  stopClueTimer();
  delete state.game.pendingClue;
  const key = clueKey(categoryIndex, clueIndex);
  if (!state.game.usedClues.includes(key)) state.game.usedClues.push(key);
  state.game.lastScore = {
    clueKey: key,
    playerIndex: scoring ? scoring.playerIndex : null,
    previousScore: scoring ? scoring.previousScore : null,
    previousScores,
    previousActivePlayer: state.game.activePlayer,
    restoreTurn: true
  };
  state.game.activePlayer = scoring && scoring.isCorrect
    ? scoring.playerIndex
    : (state.game.activePlayer + 1) % state.players.length;
  saveState();
}

function continueAfterClue() {
  if (allCluesPlayed()) {
    if (hasFinalClue(getTheme())) startFinal();
    else renderResults(true);
    return;
  }
  renderBoard();
}

function startFinal() {
  state.game.final = {
    phase: "wager",
    entries: state.players.map(() => ({ wager: "0", result: "" }))
  };
  saveState();
  scheduleSound("start");
  renderFinal();
  showFinaleSplash();
}

function renderResults(celebrate = false) {
  stopClueTimer();
  applyVisualTheme();
  const hasFinal = hasFinalClue(getTheme());
  const finalComplete = state.game.final?.phase === "complete";
  const finalPending = hasFinal && !state.game.final;
  const ranking = rankedPlayers();
  const winner = ranking[0];
  const tied = winner && ranking[1]?.score === winner.score;
  const reveal = celebrate && !finalPending && motionAllowed();
  const revealStep = Math.min(.45, 1.6 / Math.max(1, ranking.length - 1));
  const winnerDelay = reveal ? (ranking.length - 1) * revealStep + .4 : 0;

  showScreen(`
    <section class="screen results-card${reveal ? " results-card--reveal" : ""}" style="--winner-delay: ${winnerDelay}s">
      ${!finalPending && winner && !tied ? `<span class="winner-mark" aria-hidden="true">✦</span>` : ""}
      <h1 tabindex="-1">${finalPending ? "Stillingen" : t("gameOver")}</h1>
      ${finalPending ? "" : `<p class="winner">${tied
    ? t("tie")
    : winner ? `${escapeHtml(winner.name)} ${t("wins")}` : t("noWinner")}</p>`}
      <div class="rankings">
        ${ranking.map((player, place) => `
          <div class="ranking team-colored${place === 0 && !tied ? " ranking--leader" : ""}" style="--team-color: ${playerColor(player, player.index)}; --reveal-delay: ${(ranking.length - 1 - place) * revealStep}s">
            <span class="ranking-place">#${place + 1}</span>
            <span class="ranking-name">${escapeHtml(player.name)}</span>
            <span class="ranking-score">${player.score} <span class="score-chip-unit">${t("points")}</span></span>
          </div>
        `).join("")}
      </div>
      <div class="setup-actions">
        ${finalComplete
          ? `<button class="secondary" id="undo-final">Fortryd finalen</button>`
          : `<button class="secondary" id="back-board">${t("back")}</button>`}
        ${finalPending
          ? `<button class="danger-button" id="end-game" aria-haspopup="dialog">Afslut</button>`
          : `<button class="primary" id="end-game" aria-haspopup="dialog">${t("newGame")}</button>`}
        ${hasFinal && !finalComplete ? `<button class="${finalPending ? "primary" : "secondary"}" id="start-final">${t("startFinal")}</button>` : ""}
      </div>
      <dialog class="confirmation-dialog" id="end-game-dialog" aria-labelledby="end-game-title" aria-describedby="end-game-message">
        <h2 id="end-game-title">${finalPending ? "Afslut spillet?" : "Start et nyt spil?"}</h2>
        <p id="end-game-message">${finalPending
          ? "Du vender tilbage til startskærmen, og holdenes point nulstilles."
          : "Resultatet nulstilles, og du vender tilbage til startskærmen."}</p>
        <div class="dialog-actions">
          <button class="secondary" id="cancel-end-game" type="button" autofocus>${t("back")}</button>
          <button class="${finalPending ? "danger-button" : "primary"}" id="confirm-end-game" type="button">${finalPending ? "Afslut spillet" : t("newGame")}</button>
        </div>
      </dialog>
    </section>
  `);

  const backButton = document.querySelector("#back-board");
  if (backButton) backButton.addEventListener("click", renderBoard);
  const finalButton = document.querySelector("#start-final");
  if (finalButton) finalButton.addEventListener("click", startFinal);
  const undoFinal = document.querySelector("#undo-final");
  if (undoFinal) undoFinal.addEventListener("click", () => {
    state.game.final.previousScores.forEach((score, index) => { state.players[index].score = score; });
    state.game.final.phase = "scoring";
    delete state.game.final.previousScores;
    saveState();
    renderFinal();
  });
  function endGame() {
    state.game = null;
    state.players = state.players.map(player => ({ ...player, score: 0 }));
    updateSavedQuizQuestions(state);
    saveState();
    state = addPhotoQuestions(syncPublishedQuizzes(state));
    renderSetup();
  }

  const dialog = document.querySelector("#end-game-dialog");
  document.querySelector("#end-game").addEventListener("click", () => dialog.showModal());
  document.querySelector("#cancel-end-game").addEventListener("click", () => dialog.close());
  document.querySelector("#confirm-end-game").addEventListener("click", () => {
    dialog.close();
    endGame();
  });
  if (celebrate && !finalPending && winner && !tied) {
    const celebrateWinner = () => {
      showFireworks();
      scheduleSound("victory");
    };
    if (reveal) celebrationTimerId = setTimeout(celebrateWinner, winnerDelay * 1000);
    else celebrateWinner();
  }
}

function renderFinal() {
  stopClueTimer();
  applyVisualTheme();
  const final = state.game.final;
  const theme = getTheme();
  const finalClue = theme.finalClue;
  const scoring = final.phase === "scoring";
  const answering = final.phase === "answering";
  const wagering = !scoring && !answering;
  const category = finalClue.category?.trim() || theme.name;
  const duration = 30000;
  if (answering && !Number.isFinite(final.answerDeadline)) {
    final.answerDeadline = Date.now() + (final.remainingMs ?? duration);
    delete final.remainingMs;
    saveState();
  }

  showScreen(`
    <section class="screen final-card">
      <div class="clue-top final-top">
        <p class="eyebrow final-step">${scoring ? "Trin 3 af 3 · Giv point" : answering
    ? "Trin 2 af 3 · Skriv jeres svar" : "Trin 1 af 3 · Sæt jeres indsats"}</p>
        ${answering ? `<div class="clue-timer" role="timer" aria-label="${t("timeRemaining")}">
          <span>${t("timeRemaining")}</span> <strong id="final-timer-value">30</strong> sek.
        </div>` : ""}
      </div>
      <div class="clue-stage">
        <p class="clue-meta"><span>${wagering ? "Finalekategori" : escapeHtml(category)}</span></p>
        <h1 class="clue-text" tabindex="-1">${escapeHtml(wagering ? category : finalClue.clue)}</h1>
        ${wagering ? "" : clueImageMarkup(finalClue)}
        ${scoring ? answerMarkup(finalClue.answer, true) : ""}
      </div>
      <div class="final-controls">
        <p class="final-instructions">${scoring
    ? "Vælg rigtigt eller forkert for hvert hold, og beregn derefter slutresultatet."
    : answering ? "Indsatserne er låst. I har 30 sekunder til at skrive jeres svar på papir."
      : "Indtast jeres indsats og gør jer klar til at skrive jeres svar ned på et stykke papir"}</p>
        ${answering ? `<p class="clue-timeout" id="final-timeout" role="status" hidden>Tiden er gået – læg blyanterne!</p>` : ""}
        <form id="final-form">
          <div class="final-players score-players">
            ${rankedPlayers().map(({ index, ...player }) => `
              <div class="final-player score-player team-colored" style="--team-color: ${playerColor(player, index)}">
                <div class="score-player-name">${escapeHtml(player.name)}</div>
                <p class="final-player-points">${player.score} ${t("points")}</p>
                ${!wagering
                  ? `<p class="final-wager-locked">Indsats <strong>${Number(final.entries[index].wager)}</strong></p>`
                  : `<label for="final-wager-${index}">Indsats (maks. ${Math.max(0, player.score)})</label>
                <input id="final-wager-${index}" class="final-wager" data-player="${index}" type="number"
                  min="0" max="${Math.max(0, player.score)}" step="1" required value="${escapeHtml(final.entries[index].wager)}">`}
                ${scoring ? `<div class="score-player-actions" role="group" aria-label="${escapeHtml(player.name)} – Resultat">
                  <button class="score-button correct final-result" type="button" data-player="${index}" data-result="correct"
                    aria-label="${escapeHtml(player.name)} – ${t("correct")}" aria-pressed="${final.entries[index].result === "correct"}">${t("correct")}</button>
                  <button class="score-button incorrect final-result" type="button" data-player="${index}" data-result="wrong"
                    aria-label="${escapeHtml(player.name)} – ${t("wrong")}" aria-pressed="${final.entries[index].result === "wrong"}">${t("wrong")}</button>
                </div>` : ""}
              </div>
            `).join("")}
          </div>
          ${scoring
            ? `<button class="primary" id="calculate-final" type="submit" ${final.entries.every(entry => ["correct", "wrong"].includes(entry.result)) ? "" : "disabled"}>Beregn slutresultat</button>`
            : answering ? `<button class="primary" id="show-final-answer" type="submit">Vis svaret</button>`
              : `<button class="primary" id="reveal-final" type="submit">Lås indsatser og vis spørgsmålet</button>`}
        </form>
        <div class="setup-actions">
          <button class="secondary" id="cancel-final" aria-haspopup="dialog">Tilbage</button>
        </div>
      </div>
      <dialog class="confirmation-dialog" id="cancel-final-dialog" aria-labelledby="cancel-final-title" aria-describedby="cancel-final-message">
        <h2 id="cancel-final-title">Annuller finalen?</h2>
        <p id="cancel-final-message">Indsatser${scoring ? " og valg af rigtigt/forkert" : ""} slettes, og du vender tilbage til stillingen.</p>
        <div class="dialog-actions">
          <button class="secondary" id="keep-final" type="button" autofocus>Fortsæt finalen</button>
          <button class="danger-button" id="confirm-cancel-final" type="button">Annuller finalen</button>
        </div>
      </dialog>
    </section>
  `);
  setHostAnswer(scoring ? localized(finalClue, "answer") : null);

  let expired = false;
  if (answering) {
    const timer = document.querySelector(".clue-timer");
    const timerValue = document.querySelector("#final-timer-value");
    const holds = new Set();
    let lastTimerSecond = null;
    function updateTimer() {
      const remaining = Math.max(0, final.answerDeadline - Date.now());
      const seconds = Math.ceil(remaining / 1000);
      if (seconds !== lastTimerSecond) {
        lastTimerSecond = seconds;
        if (seconds > 0 && seconds <= 3) scheduleSound("tick");
      }
      timerValue.textContent = String(seconds);
      timer.style.setProperty("--time-left", remaining / duration);
      timer.classList.toggle("ending", remaining <= 3000 && remaining > 0);
      if (remaining <= 0) {
        expired = true;
        document.querySelector("#final-timeout").hidden = false;
        return;
      }
      clueTimerId = setTimeout(updateTimer, Math.min(remaining, 250));
    }
    clueTimerControl = {
      pause(reason = "info") {
        if (expired || holds.has(reason)) return;
        if (!holds.size) {
          final.remainingMs = Math.max(0, final.answerDeadline - Date.now());
          delete final.answerDeadline;
          stopClueTimer();
          saveState();
        }
        holds.add(reason);
      },
      resume(reason = "info") {
        if (!holds.delete(reason) || holds.size || expired) return;
        final.answerDeadline = Date.now() + final.remainingMs;
        delete final.remainingMs;
        saveState();
        updateTimer();
      }
    };
    updateTimer();
    if (document.querySelector("#info-dialog").open) clueTimerControl.pause();
  }

  function cancelFinal() {
    delete state.game.final;
    saveState();
    renderResults();
  }
  const cancelDialog = document.querySelector("#cancel-final-dialog");
  document.querySelector("#cancel-final").addEventListener("click", () => {
    const hasInput = !wagering || final.entries.some(entry => Number(entry.wager) > 0);
    if (hasInput) {
      clueTimerControl?.pause("cancel");
      cancelDialog.showModal();
    }
    else cancelFinal();
  });
  cancelDialog.addEventListener("close", () => clueTimerControl?.resume("cancel"));
  document.querySelector("#keep-final").addEventListener("click", () => cancelDialog.close());
  document.querySelector("#confirm-cancel-final").addEventListener("click", () => {
    cancelDialog.close();
    cancelFinal();
  });

  document.querySelectorAll(".final-wager").forEach(field => {
    field.addEventListener("input", () => {
      const entry = final.entries[Number(field.dataset.player)];
      entry.wager = field.value;
      saveState();
    });
  });
  document.querySelectorAll(".final-result").forEach(button => {
    button.addEventListener("click", () => {
      final.entries[Number(button.dataset.player)].result = button.dataset.result;
      button.parentElement.querySelectorAll(".final-result").forEach(option => {
        option.setAttribute("aria-pressed", String(option === button));
      });
      document.querySelector("#calculate-final").disabled =
        !final.entries.every(entry => ["correct", "wrong"].includes(entry.result));
      saveState();
    });
  });
  document.querySelector("#final-form").addEventListener("submit", event => {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    if (wagering) {
      final.phase = "answering";
      final.answerDeadline = Date.now() + duration;
      saveState();
      renderFinal();
      document.querySelector(".clue-text").focus();
      return;
    }
    if (answering) {
      stopClueTimer();
      scheduleSound("reveal");
      final.phase = "scoring";
      delete final.answerDeadline;
      delete final.remainingMs;
      saveState();
      renderFinal();
      document.querySelector("#answer").focus();
      return;
    }
    if (!final.entries.every(entry => ["correct", "wrong"].includes(entry.result))) return;
    final.previousScores = state.players.map(player => player.score);
    final.entries.forEach((entry, index) => {
      const wager = Number(entry.wager);
      state.players[index].score += entry.result === "correct" ? wager : -wager;
    });
    final.phase = "complete";
    saveState();
    renderResults(true);
  });
}

const QUIZ_FILE_FORMAT = "ssss-quiz";
const QUIZ_FILE_VERSION = 2;
const MAX_QUIZ_FILE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_FILE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_DATA_LENGTH = 100000;
const MAX_IMAGE_PIXELS = 30000000;

function isQuizImage(value) {
  return typeof value === "string" && value.length <= MAX_IMAGE_DATA_LENGTH &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function clueImageMarkup(clue) {
  if (!isQuizImage(clue.image)) return "";
  return `<img class="clue-image" src="${clue.image}" alt="${escapeHtml(clue.imageAlt || "Billede til spørgsmålet")}">`;
}

function imageCreditMarkup(clue) {
  if (!clue.imageCredit || !/^https?:\/\//i.test(clue.imageSource || "") ||
      !/^https?:\/\//i.test(clue.imageLicense || "")) return "";
  return `<p class="image-credit">Foto: <a href="${escapeHtml(clue.imageSource)}" target="_blank" rel="noopener noreferrer">${escapeHtml(clue.imageCredit)}</a>
    · <a href="${escapeHtml(clue.imageLicense)}" target="_blank" rel="noopener noreferrer">${escapeHtml(clue.imageLicenseName || "Licens")}</a> · tilpasset</p>`;
}

function updateImageCredits() {
  const theme = getTheme();
  const entry = (label, clue) => {
    const credit = isQuizImage(clue?.image) ? imageCreditMarkup(clue) : "";
    return credit ? `<div><strong>${escapeHtml(label)}</strong>${credit}</div>` : "";
  };
  const credits = theme.categories.flatMap(category => category.clues.map(clue =>
    entry(`${category.name} · ${clue.value} point`, clue)
  ));
  if (!state.game || ["answering", "scoring", "complete"].includes(state.game.final?.phase)) {
    credits.push(entry("Finale", theme.finalClue));
  }
  const section = document.querySelector("#image-credits");
  document.querySelector("#image-credit-list").innerHTML = credits.join("");
  section.hidden = !credits.some(Boolean);
  section.open = false;
}

function quizImageFields(clue) {
  if (!clue.image) return {};
  return {
    image: clue.image,
    ...(clue.imageAlt ? { imageAlt: clue.imageAlt } : {}),
    ...(clue.imageCredit ? { imageCredit: clue.imageCredit, imageSource: clue.imageSource,
      imageLicenseName: clue.imageLicenseName, imageLicense: clue.imageLicense } : {})
  };
}

async function prepareQuizImage(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Vælg et billede i JPEG-, PNG- eller WebP-format.");
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) throw new Error("Billedfilen er for stor. Vælg et billede på højst 15 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Billedet kunne ikke læses. Prøv en anden fil."));
      image.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > MAX_IMAGE_PIXELS) {
      throw new Error("Billedets opløsning er for stor. Vælg et mindre billede.");
    }
    let scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Billedet kunne ikke behandles i denne browser.");
    for (let attempt = 0; attempt < 10; attempt++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", attempt ? .68 : .8);
      if (isQuizImage(data)) return data;
      scale *= .8;
    }
    throw new Error("Billedet kunne ikke gøres lille nok. Prøv en anden fil.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function exportQuiz(theme) {
  const quiz = {
    name: theme.name,
    visualTheme: getVisualTheme(theme),
    timerSeconds: clueSeconds(theme),
    categories: theme.categories.map(category => ({
      name: category.name,
      clues: category.clues.map(clue => ({
        value: Number(clue.value),
        clue: clue.clue,
        answer: clue.answer,
        ...quizImageFields(clue),
        ...(clue.source ? { source: clue.source } : {})
      }))
    })),
    ...(theme.finalClue && (theme.finalClue.clue.trim() || theme.finalClue.answer.trim() || theme.finalClue.image)
      ? { finalClue: { clue: theme.finalClue.clue, answer: theme.finalClue.answer,
        ...(theme.finalClue.category ? { category: theme.finalClue.category } : {}),
        ...quizImageFields(theme.finalClue) } }
      : {})
  };
  const hasImages = quiz.categories.some(category => category.clues.some(clue => clue.image)) || !!quiz.finalClue?.image;
  const file = JSON.stringify({ format: QUIZ_FILE_FORMAT, version: hasImages ? QUIZ_FILE_VERSION : 1, quiz }, null, 2);
  const fileName = `${theme.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "").trim() || "quiz"}.quiz.json`;
  if (window.showSaveFilePicker) {
    let handle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: "Quizfil", accept: { "application/json": [".json"] } }]
      });
    } catch (error) {
      if (error.name === "AbortError") return false;
      throw error;
    }
    const writable = await handle.createWritable();
    await writable.write(file);
    await writable.close();
    return true;
  }
  const url = URL.createObjectURL(new Blob([file], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function parseQuizFile(text) {
  const invalid = "Filen kunne ikke læses som en quiz. Vælg en fil, der er eksporteret fra spillet.";
  let data;
  try {
    data = JSON.parse(text);
  } catch (_) {
    throw new Error(invalid);
  }
  if (data?.format !== QUIZ_FILE_FORMAT || !data.quiz || typeof data.quiz !== "object") throw new Error(invalid);
  if (!(data.version >= 1)) throw new Error(invalid);
  if (data.version > QUIZ_FILE_VERSION) throw new Error("Filen er lavet med en nyere version af spillet.");
  const quiz = data.quiz;
  const field = (value, max) => {
    if (value === undefined) return "";
    if (typeof value !== "string") throw new Error(invalid);
    return value.slice(0, max);
  };
  const imageFields = item => {
    if (item.image === undefined || item.image === "") return {};
    if (!isQuizImage(item.image)) throw new Error("Quizfilen indeholder et ugyldigt eller for stort billede.");
    const credit = field(item.imageCredit, 300);
    const source = field(item.imageSource, 2000);
    const license = field(item.imageLicense, 2000);
    const licenseName = field(item.imageLicenseName, 100);
    if ((credit || source || license || licenseName) &&
        (!credit || !/^https?:\/\//i.test(source) || !/^https?:\/\//i.test(license) || !licenseName)) {
      throw new Error("Quizfilen indeholder en ugyldig billedkreditering.");
    }
    return { image: item.image, imageAlt: field(item.imageAlt, 300),
      ...(credit ? { imageCredit: credit, imageSource: source, imageLicense: license, imageLicenseName: licenseName } : {}) };
  };
  if (!Array.isArray(quiz.categories) || quiz.categories.length < 1 || quiz.categories.length > MAX_CATEGORIES) {
    throw new Error(`En quiz skal have mellem 1 og ${MAX_CATEGORIES} kategorier.`);
  }
  const categories = quiz.categories.map(category => {
    if (!category || !Array.isArray(category.clues) || category.clues.length !== 5) {
      throw new Error("Hver kategori skal have præcis 5 spørgsmål.");
    }
    return {
      name: field(category.name, 200),
      clues: category.clues.map(clue => {
        const value = Math.round(Number(clue?.value));
        if (!Number.isFinite(value) || value < 1 || value > 100000) throw new Error(invalid);
        const source = field(clue.source, 2000);
        return {
          value,
          clue: field(clue.clue, 2000),
          answer: field(clue.answer, 2000),
          ...imageFields(clue),
          ...(/^https?:\/\//i.test(source) ? { source } : {})
        };
      })
    };
  });
  const finalClue = quiz.finalClue && typeof quiz.finalClue === "object"
    ? { clue: field(quiz.finalClue.clue, 2000), answer: field(quiz.finalClue.answer, 2000),
      ...(quiz.finalClue.category !== undefined ? { category: field(quiz.finalClue.category, 200) } : {}),
      ...imageFields(quiz.finalClue) }
    : null;
  return {
    name: field(quiz.name, 60).trim() || "Importeret quiz",
    visualTheme: Object.hasOwn(VISUAL_THEMES, quiz.visualTheme) ? quiz.visualTheme : "newyear",
    timerSeconds: TIMER_OPTIONS.includes(quiz.timerSeconds) ? quiz.timerSeconds : DEFAULT_TIMER_SECONDS,
    categories,
    ...(finalClue && (finalClue.clue.trim() || finalClue.answer.trim() || finalClue.image) ? { finalClue } : {})
  };
}

function uniqueQuizName(name) {
  const taken = new Set(state.themes.map(theme => theme.name.trim().toLocaleLowerCase("da")));
  if (!taken.has(name.toLocaleLowerCase("da"))) return name;
  let suffix = 2;
  const base = name.slice(0, 54);
  while (taken.has(`${base} (${suffix})`.toLocaleLowerCase("da"))) suffix++;
  return `${base} (${suffix})`;
}

async function importQuiz(text, isCurrent = () => true) {
  const quiz = parseQuizFile(text);
  const pictures = quiz.categories.flatMap(category => category.clues.map(clue => clue.image).filter(Boolean));
  if (quiz.finalClue?.image) pictures.push(quiz.finalClue.image);
  for (const data of pictures) {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Quizfilen indeholder et billede, der ikke kan læses."));
      image.src = data;
    });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > MAX_IMAGE_PIXELS) {
      throw new Error("Quizfilen indeholder et billede med for høj opløsning.");
    }
  }
  if (!isCurrent()) return null;
  const theme = { id: makeId("theme"), ...quiz, name: uniqueQuizName(quiz.name) };
  state.themes.push(theme);
  return theme;
}

function renderEditor() {
  stopClueTimer();
  showScreen(`
    <section class="screen editor-card">
      <header class="game-header">
        <h1 tabindex="-1">${t("editThemeTitle")}</h1>
        <button class="secondary" id="back-setup">${t("back")}</button>
      </header>
      <p class="editor-intro">Ændringer gemmes automatisk.</p>
      <div class="editor-grid">
        <aside class="editor-sidebar" id="theme-list"></aside>
        <div id="theme-editor"></div>
      </div>
      <dialog class="confirmation-dialog" id="delete-dialog" aria-labelledby="delete-dialog-title" aria-describedby="delete-dialog-message">
        <h2 id="delete-dialog-title">Slet quiz?</h2>
        <p id="delete-dialog-message"></p>
        <div class="dialog-actions">
          <button class="secondary" id="cancel-delete" type="button">${t("back")}</button>
          <button class="danger-button" id="confirm-delete" type="button">Slet quiz</button>
        </div>
      </dialog>
    </section>
  `);

  document.querySelector("#cancel-delete").addEventListener("click", () => {
    document.querySelector("#delete-dialog").close();
  });
  document.querySelector("#back-setup").addEventListener("click", () => {
    saveState();
    if (state.game) {
      renderBoard();
    } else {
      renderSetup();
    }
  });
  renderThemeList();
  renderThemeEditor();
}

function renderThemeList() {
  const list = document.querySelector("#theme-list");
  const deleteDisabled = !!state.game;
  list.innerHTML = `
    <h2 class="editor-section-title">Dine quizzer</h2>
    ${state.themes.map(theme => `
      <button class="theme-button ${theme.id === state.activeThemeId ? "active" : ""}" data-theme="${theme.id}"
        ${theme.id === state.activeThemeId ? 'aria-current="true"' : ""}>
        ${escapeHtml(localized(theme, "name"))}
      </button>
    `).join("")}
    <div class="editor-sidebar-divider" aria-hidden="true"><span>✦</span></div>
    <button class="primary" id="new-theme">${t("newTheme")}</button>
    <div class="quiz-transfer">
      <button class="secondary" id="import-theme" type="button">Importer quiz</button>
      <button class="secondary" id="export-theme" type="button">Eksporter quiz</button>
      <input id="import-file" type="file" accept=".json,application/json" hidden>
    </div>
    <p class="quiz-transfer-status" id="quiz-transfer-status" role="status"></p>
    <button class="danger-button" id="delete-theme" ${deleteDisabled ? "disabled" : ""}>${t("deleteTheme")}</button>
    <p class="validation-message" id="delete-theme-error" role="alert" hidden>${t("lastTheme")}</p>
    ${state.game ? `<p class="delete-quiz-hint">${t("gameInProgress")}</p>` : ""}
  `;

  list.querySelectorAll("[data-theme]").forEach(button => {
    button.addEventListener("click", () => {
      state.activeThemeId = button.dataset.theme;
      saveState();
      renderThemeList();
      renderThemeEditor();
      list.querySelector('[aria-current="true"]').focus();
    });
  });

  document.querySelector("#new-theme").addEventListener("click", () => {
    const theme = {
      id: makeId("theme"),
      name: "Ny Quiz",
      visualTheme: "newyear",
      categories: [makeEmptyCategory("Kategori 1"), makeEmptyCategory("Kategori 2")]
    };
    state.themes.push(theme);
    state.activeThemeId = theme.id;
    saveState();
    renderThemeList();
    renderThemeEditor();
    const nameInput = document.querySelector("#theme-name");
    nameInput.focus();
    nameInput.select();
  });

  const showTransferStatus = (message, isError = false) => {
    const status = document.querySelector("#quiz-transfer-status");
    status.textContent = message;
    status.classList.toggle("is-error", isError);
  };

  document.querySelector("#export-theme").addEventListener("click", async () => {
    const theme = getTheme();
    try {
      if (await exportQuiz(theme)) showTransferStatus(`"${theme.name}" er eksporteret.`);
    } catch (_) {
      showTransferStatus("Quizzen kunne ikke gemmes. Prøv igen, eller vælg en anden mappe.", true);
    }
  });

  const fileInput = document.querySelector("#import-file");
  const importButton = document.querySelector("#import-theme");
  importButton.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;
    importButton.disabled = true;
    try {
      if (file.size > MAX_QUIZ_FILE_BYTES) throw new Error("Filen er for stor til at være en quiz.");
      const theme = await importQuiz(await file.text(), () => fileInput.isConnected);
      if (!theme) return;
      const previousActiveThemeId = state.activeThemeId;
      if (!state.game) state.activeThemeId = theme.id;
      try {
        saveState({ throwOnError: true });
      } catch (error) {
        state.themes.splice(state.themes.indexOf(theme), 1);
        state.activeThemeId = previousActiveThemeId;
        throw new Error("Quizzen kunne ikke gemmes. Der er måske ikke mere plads i browseren.");
      }
      renderThemeList();
      renderThemeEditor();
      list.querySelector('[aria-current="true"]').focus();
      showTransferStatus(state.game
        ? `"${theme.name}" er importeret og kan vælges, når spillet er slut.`
        : `"${theme.name}" er importeret.`);
    } catch (error) {
      if (fileInput.isConnected) showTransferStatus(error.message, true);
    } finally {
      importButton.disabled = false;
    }
  });

  document.querySelector("#delete-theme").addEventListener("click", () => {
    if (state.game) return;
    if (state.themes.length <= 1) {
      document.querySelector("#delete-theme-error").hidden = false;
      return;
    }
    const theme = state.themes.find(item => item.id === state.activeThemeId);
    if (!theme) throw new Error("Den valgte quiz blev ikke fundet.");
    const dialog = document.querySelector("#delete-dialog");
    document.querySelector("#delete-dialog-message").textContent =
      `Vil du slette quizzen "${theme.name}"? Det kan ikke fortrydes.`;
    document.querySelector("#confirm-delete").onclick = () => {
      if (state.game || state.themes.length <= 1) {
        dialog.close();
        renderThemeList();
        return;
      }
      const index = state.themes.findIndex(item => item.id === theme.id);
      if (index === -1) throw new Error("Den valgte quiz blev ikke fundet.");
      state.themes.splice(index, 1);
      state.activeThemeId = state.themes[Math.min(index, state.themes.length - 1)].id;
      saveState();
      dialog.close();
      renderThemeList();
      renderThemeEditor();
      list.querySelector('[aria-current="true"]').focus();
    };
    dialog.showModal();
    document.querySelector("#cancel-delete").focus();
  });
}

function makeEmptyCategory(name) {
  return {
    name,
    clues: [100, 200, 300, 400, 500].map(value => ({
      value,
      clue: "",
      answer: ""
    }))
  };
}

function resizeEditorTextareas(textareas = document.querySelectorAll("#category-list textarea, #final-editor textarea")) {
  const fields = Array.from(textareas);
  fields.forEach(field => { field.style.height = "auto"; });
  const heights = fields.map(field => field.scrollHeight + field.offsetHeight - field.clientHeight);
  fields.forEach((field, index) => { field.style.height = `${heights[index]}px`; });
}

function pictureEditorMarkup() {
  return `<div class="picture-editor">
    <button class="secondary picture-choose" type="button">Tilføj billede</button>
    <input class="picture-file" type="file" accept="image/jpeg,image/png,image/webp" hidden>
    <div class="picture-preview" hidden>
      <img alt="Forhåndsvisning af billedet">
      <div class="picture-credit"></div>
      <button class="secondary picture-remove" type="button">Fjern billede</button>
    </div>
    <p class="picture-status" role="status"></p>
  </div>`;
}

function setupPictureEditor(container, clue, attach, onChange) {
  const fileInput = container.querySelector(".picture-file");
  const choose = container.querySelector(".picture-choose");
  const preview = container.querySelector(".picture-preview");
  const image = preview.querySelector("img");
  const credit = preview.querySelector(".picture-credit");
  const remove = container.querySelector(".picture-remove");
  const status = container.querySelector(".picture-status");
  const refresh = () => {
    const valid = isQuizImage(clue.image);
    preview.hidden = !clue.image;
    image.hidden = !valid;
    if (valid) image.src = clue.image;
    else image.removeAttribute("src");
    credit.innerHTML = valid ? imageCreditMarkup(clue) : "";
    choose.textContent = clue.image ? "Skift billede" : "Tilføj billede";
    if (clue.image && !valid) status.textContent = "Billedet kunne ikke vises. Vælg et nyt billede eller fjern det.";
  };
  const commit = update => {
    const previousFields = {};
    const imageKeys = ["image", "imageAlt", "imageCredit", "imageSource", "imageLicenseName", "imageLicense"];
    imageKeys.forEach(key => { previousFields[key] = clue[key]; });
    const undoAttach = attach();
    update();
    try {
      saveState({ throwOnError: true });
    } catch (error) {
      imageKeys.forEach(key => {
        if (previousFields[key] === undefined) delete clue[key];
        else clue[key] = previousFields[key];
      });
      undoAttach();
      console.warn("Billedændringen kunne ikke gemmes.", error);
      throw new Error("Billedet kunne ikke gemmes. Der er måske ikke mere plads i browseren.");
    }
    onChange();
  };
  choose.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;
    choose.disabled = true;
    remove.disabled = true;
    status.textContent = "Behandler billedet …";
    try {
      const data = await prepareQuizImage(file);
      if (!container.isConnected) return;
      commit(() => {
        clue.image = data;
        ["imageAlt", "imageCredit", "imageSource", "imageLicenseName", "imageLicense"].forEach(key => delete clue[key]);
      });
      status.textContent = "Billedet er gemt i quizzen.";
      refresh();
    } catch (error) {
      if (container.isConnected) status.textContent = error.message || "Billedet kunne ikke tilføjes.";
    } finally {
      choose.disabled = false;
      remove.disabled = false;
    }
  });
  remove.addEventListener("click", () => {
    try {
      commit(() => {
        ["image", "imageAlt", "imageCredit", "imageSource", "imageLicenseName", "imageLicense"].forEach(key => delete clue[key]);
      });
      status.textContent = "Billedet er fjernet.";
      refresh();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  refresh();
}

function renderThemeEditor() {
  const theme = getTheme();
  const finalClue = theme.finalClue || { clue: "", answer: "" };
  applyVisualTheme();
  const editor = document.querySelector("#theme-editor");
  editor.innerHTML = `
    <div class="editor-settings">
      <div>
        <label for="theme-name">${t("themeName")}</label>
        <input id="theme-name" value="${escapeHtml(localized(theme, "name"))}" maxlength="60">
      </div>
      <div>
        <label for="visual-theme">${t("visualTheme")}</label>
        <select id="visual-theme">
          ${Object.entries(VISUAL_THEMES).map(([id, visual]) => `
            <option value="${id}" ${id === getVisualTheme(theme) ? "selected" : ""}>${visual.label}</option>
          `).join("")}
        </select>
      </div>
      <div>
        <label for="timer-seconds">Svartid</label>
        <select id="timer-seconds">
          ${TIMER_OPTIONS.map(seconds => `
            <option value="${seconds}" ${seconds === clueSeconds(theme) ? "selected" : ""}>${seconds} sek.</option>
          `).join("")}
        </select>
      </div>
    </div>
    <p class="incomplete-fields-hint" id="incomplete-fields-hint" hidden>Felter mangler udfyldelse</p>
    <h2 class="editor-section-title">Kategorier</h2>
    <div id="category-list"></div>
    <button class="add-category-button" id="add-category">${t("addCategory")}</button>
    <p class="limit-hint">Maks. ${MAX_CATEGORIES} kategorier pr. quiz.</p>
    <div id="final-editor" class="final-editor">
      <p class="final-editor-kicker">Valgfrit</p>
      <h2>Finalespørgsmål</h2>
      <label for="final-category">Kategori (vises før indsatserne låses)</label>
      <input id="final-category" type="text" maxlength="200" placeholder="${escapeHtml(theme.name)}" value="${escapeHtml(finalClue.category || "")}">
      <label for="final-clue">Spørgsmål</label>
      <textarea id="final-clue" aria-describedby="incomplete-fields-hint">${escapeHtml(localized(finalClue, "clue"))}</textarea>
      <label for="final-answer">Svar</label>
      <textarea id="final-answer" aria-describedby="incomplete-fields-hint">${escapeHtml(localized(finalClue, "answer"))}</textarea>
      ${pictureEditorMarkup()}
    </div>
  `;

  editor.oninput = event => {
    if (event.target instanceof HTMLTextAreaElement) resizeEditorTextareas([event.target]);
    if (event.target.matches(".category-name, .clue-text-input, .answer-input, #final-editor textarea")) updateIncompleteFields();
  };

  function updateIncompleteFields() {
    let hasIncompleteFields = false;
    editor.querySelectorAll(".category-name, .clue-text-input, .answer-input").forEach(field => {
      const incomplete = !field.value.trim();
      field.setAttribute("aria-invalid", String(incomplete));
      hasIncompleteFields = hasIncompleteFields || incomplete;
    });
    const finalFields = Array.from(editor.querySelectorAll("#final-editor textarea"));
    const hasFinalContent = finalFields.some(field => field.value.trim()) || !!finalClue.image;
    finalFields.forEach(field => {
      const incomplete = hasFinalContent && !field.value.trim();
      field.setAttribute("aria-invalid", String(incomplete));
      hasIncompleteFields = hasIncompleteFields || incomplete;
    });
    document.querySelector("#incomplete-fields-hint").hidden = !hasIncompleteFields;
  }

  editor.querySelectorAll("#final-editor textarea").forEach(field => {
    field.addEventListener("input", () => {
      if (!theme.finalClue) theme.finalClue = finalClue;
      theme.finalClue[field.id === "final-clue" ? "clue" : "answer"] = field.value;
      saveState();
    });
    document.querySelector("#final-category").addEventListener("input", event => {
      if (!theme.finalClue) theme.finalClue = finalClue;
      theme.finalClue.category = event.target.value;
      saveState();
    });
  });

  setupPictureEditor(editor.querySelector("#final-editor .picture-editor"), finalClue, () => {
    const created = !theme.finalClue;
    if (created) theme.finalClue = finalClue;
    return () => { if (created) delete theme.finalClue; };
  }, updateIncompleteFields);

  const nameInput = document.querySelector("#theme-name");
  nameInput.addEventListener("input", () => {
    theme.name = nameInput.value;
    document.querySelector("#theme-list .theme-button.active").textContent = theme.name;
    updatePageTitle();
    saveState();
  });

  document.querySelector("#visual-theme").addEventListener("change", event => {
    theme.visualTheme = event.target.value;
    applyVisualTheme();
    saveState();
  });

  document.querySelector("#timer-seconds").addEventListener("change", event => {
    theme.timerSeconds = Number(event.target.value);
    saveState();
  });

  function drawCategories() {
    document.querySelector("#add-category").disabled = theme.categories.length >= MAX_CATEGORIES;
    const list = document.querySelector("#category-list");
    list.innerHTML = theme.categories.map((category, categoryIndex) => `
      <article class="category-editor">
        <div class="category-editor-head">
          <span class="category-editor-number">Kategori ${categoryIndex + 1}</span>
          <input aria-label="${t("categoryName")}" aria-describedby="incomplete-fields-hint" class="category-name" data-category="${categoryIndex}"
            placeholder="${t("categoryName")}"
            value="${escapeHtml(localized(category, "name"))}" maxlength="40">
          ${theme.categories.length > 1
            ? `<button class="danger-button remove-category" data-category="${categoryIndex}">${t("removeCategory")}</button>`
            : `<span></span>`}
        </div>
        ${category.clues.map((clue, clueIndex) => `
          <div class="clue-editor">
            <label class="clue-editor-field editor-points">
              ${t("pointValue")}
              <input class="clue-value" data-category="${categoryIndex}" data-clue="${clueIndex}"
                type="number" min="100" step="100" value="${clue.value}">
            </label>
            <label class="clue-editor-field">
              ${t("clue")}
              <textarea aria-describedby="incomplete-fields-hint" class="clue-text-input" data-category="${categoryIndex}" data-clue="${clueIndex}">${escapeHtml(localized(clue, "clue"))}</textarea>
            </label>
            <label class="clue-editor-field">
              ${t("answer")}
              <textarea aria-describedby="incomplete-fields-hint" class="answer-input" data-category="${categoryIndex}" data-clue="${clueIndex}">${escapeHtml(localized(clue, "answer"))}</textarea>
            </label>
            <button class="icon-button clear-clue" data-category="${categoryIndex}" data-clue="${clueIndex}">${t("clear")}</button>
            <div class="clue-picture" data-category="${categoryIndex}" data-clue="${clueIndex}">${pictureEditorMarkup()}</div>
          </div>
        `).join("")}
      </article>
    `).join("");

    list.querySelectorAll(".category-name").forEach(input => {
      input.addEventListener("input", () => {
        theme.categories[Number(input.dataset.category)].name = input.value;
        saveState();
      });
    });
    list.querySelectorAll(".clue-value").forEach(input => {
      input.addEventListener("input", () => {
        const clue = theme.categories[Number(input.dataset.category)].clues[Number(input.dataset.clue)];
        clue.value = Math.max(100, Number(input.value) || 100);
        saveState();
      });
    });
    list.querySelectorAll(".clue-text-input").forEach(input => {
      input.addEventListener("input", () => {
        const clue = theme.categories[Number(input.dataset.category)].clues[Number(input.dataset.clue)];
        clue.clue = input.value;
        saveState();
      });
    });
    list.querySelectorAll(".answer-input").forEach(input => {
      input.addEventListener("input", () => {
        const clue = theme.categories[Number(input.dataset.category)].clues[Number(input.dataset.clue)];
        clue.answer = input.value;
        saveState();
      });
    });
    list.querySelectorAll(".clue-picture").forEach(wrapper => {
      const clue = theme.categories[Number(wrapper.dataset.category)].clues[Number(wrapper.dataset.clue)];
      setupPictureEditor(wrapper.querySelector(".picture-editor"), clue, () => () => {}, () => {});
    });
    list.querySelectorAll(".clear-clue").forEach(button => {
      button.addEventListener("click", () => {
        const categoryIndex = Number(button.dataset.category);
        const clueIndex = Number(button.dataset.clue);
        const clue = theme.categories[categoryIndex].clues[clueIndex];
        clue.clue = "";
        clue.answer = "";
        ["image", "imageAlt", "imageCredit", "imageSource", "imageLicenseName", "imageLicense"].forEach(key => delete clue[key]);
        saveState();
        drawCategories();
        resizeEditorTextareas(editor.querySelectorAll("#final-editor textarea"));
        list.querySelector(`.clue-text-input[data-category="${categoryIndex}"][data-clue="${clueIndex}"]`).focus();
      });
    });
    list.querySelectorAll(".remove-category").forEach(button => {
      button.addEventListener("click", () => {
        const categoryIndex = Number(button.dataset.category);
        theme.categories.splice(categoryIndex, 1);
        saveState();
        drawCategories();
        const nextIndex = Math.min(categoryIndex, theme.categories.length - 1);
        list.querySelector(`.category-name[data-category="${nextIndex}"]`).focus();
      });
    });
    updateIncompleteFields();
    resizeEditorTextareas(list.querySelectorAll("textarea"));
  }

  drawCategories();

  document.querySelector("#add-category").addEventListener("click", () => {
    if (theme.categories.length >= MAX_CATEGORIES) return;
    const index = theme.categories.length + 1;
    theme.categories.push(makeEmptyCategory(`Kategori ${index}`));
    saveState();
    drawCategories();
  });
}

function decorateBackground() {
  const layer = document.querySelector(".sparkle-background");
  const colors = VISUAL_THEMES.newyear.colors;
  for (let i = 0; i < 30; i++) {
    const piece = document.createElement("i");
    piece.className = "bg-confetti";
    piece.style.cssText = [
      `--x: ${(i * 37 + 7) % 100}%`,
      `--w: ${8 + (i % 4) * 2}px`,
      `--duration: ${(11 + (i % 5) * 1.6).toFixed(1)}s`,
      `--delay: ${(-(i * 1.13) % 16).toFixed(1)}s`,
      `--sway: ${(i % 2 ? 1 : -1) * (20 + (i % 4) * 12)}px`,
      `--spin: ${i % 3 ? -420 : 540}deg`,
      `--color: ${colors[i % colors.length]}`
    ].join(";");
    layer.appendChild(piece);
  }
  [[11, 24, 0], [89, 18, 1.95], [88, 70, 3.9], [12, 76, 5.85]].forEach(([x, y, delay], burstIndex) => {
    const burst = document.createElement("i");
    burst.className = "bg-firework";
    burst.style.cssText = `--x: ${x}%; --y: ${y}%; --delay: ${delay}s`;
    for (let i = 0; i < 12; i++) {
      const spark = document.createElement("i");
      spark.style.cssText = `--angle: ${i * 30}deg; --color: ${colors[(i + burstIndex) % colors.length]}`;
      burst.appendChild(spark);
    }
    layer.appendChild(burst);
  });
}

document.documentElement.lang = "da";
document.querySelector("#retry-save").addEventListener("click", () => saveState());
decorateBackground();
setupSoundControls();
setupFullscreenToggle();
setupInfoDialog();
setupBuzzDialog();
setupKeyboardShortcuts();
updatePageTitle();
function updateResponsiveLayout() {
  resizeEditorTextareas();
  updateBoardOverflow();
  requestAnimationFrame(fitClueImage);
  requestAnimationFrame(fitQuestionText);
}
window.addEventListener("resize", updateResponsiveLayout);
if (typeof ResizeObserver !== "undefined") {
  let editorWidth;
  const observer = new ResizeObserver(entries => {
    const width = entries[0].contentRect.width;
    if (width !== editorWidth) {
      editorWidth = width;
      updateResponsiveLayout();
    }
  });
  observer.observe(document.querySelector("#app"));
}
const hostObserver = new MutationObserver(queueHostView);
hostObserver.observe(document.body, {
  childList: true, subtree: true, characterData: true,
  attributes: true, attributeFilter: ["hidden", "disabled", "open", "aria-pressed"]
});
document.addEventListener("input", queueHostView);
if (["complete", "skipped"].includes(state.game?.final?.phase)) renderResults();
else if (state.game?.final) renderFinal();
else if (state.game?.pendingClue) renderClue(state.game.pendingClue.categoryIndex, state.game.pendingClue.clueIndex);
else if (state.game && allCluesPlayed()) {
  if (hasFinalClue(getTheme())) startFinal();
  else renderResults();
}
else if (state.game) renderBoard();
else renderSetup();
