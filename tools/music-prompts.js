// The ElevenLabs prompt for each bonus's music (src/sr/sound.js: TRACKS), one a tier, each hotter than the last: the normal free spins, the
// super ones, the hidden (epic) ones, and the God spins. tools/music.mjs asks for `seconds` of it at `bpm`, and tools/music_loop.py cuts
// `bars` whole bars out of the middle of what comes back (clear of any intro and ending) into public/audio/<file>.m4a, levelled to `level`
// (dB rms). The tempo asked for is a guide: the loop is cut at the tempo actually played.
const ALWAYS = 'Steady groove and full energy from the very first beat to the very last, no intro, no outro, no fade, no breakdown, no silence, no vocals.'
export const MUSIC_PROMPTS = [
  {
    name: 'normal', file: 'free', bpm: 150, bars: 24, seconds: 70, level: -19.5,
    prompt: `Fun upbeat instrumental cartoon western surf rock, 150 BPM, E minor. A twangy reverb-soaked electric guitar playing a catchy spaghetti-western riff, galloping floor-tom drums with a snappy snare backbeat, a bouncy picked bass, tambourine and cowbell accents, a whistled melody answering the guitar, playful and adventurous, a dirt bike racing across the desert at sunset. ${ALWAYS}`,
  },
  {
    name: 'super', file: 'super', bpm: 160, bars: 24, seconds: 70, level: -19.2,
    prompt: `High-energy instrumental desert rock and surf rock, 160 BPM, E minor. A driving overdriven baritone guitar riff, a fast tremolo-picked surf guitar lead, punchy mariachi trumpets blasting a heroic western hook, pounding kick and floor toms, handclaps, cowbell and whip cracks, a thick fuzzy bass, exciting chase music for a dirt bike tearing through red canyons at sunset, fun cartoon slot game bonus. ${ALWAYS}`,
  },
  {
    name: 'hidden', file: 'epic', bpm: 168, bars: 32, seconds: 75, level: -18.9,
    prompt: `Epic cinematic instrumental western rock, 168 BPM, E minor. Heavy distorted desert-rock guitars under a soaring twangy surf guitar lead, Morricone-style mariachi trumpets and big brass, sweeping orchestral strings, thundering timpani and taiko drums, a tolling mission bell, whip cracks and galloping double-time drums, heroic and larger than life, a legendary dirt bike ride through a blazing sunset, cartoon slot game epic bonus. ${ALWAYS}`,
  },
  {
    name: 'god', file: 'god', bpm: 176, bars: 32, seconds: 75, level: -18.5,
    prompt: `Triumphant godlike instrumental anthem, 176 BPM, E major. The golden hour in all its glory: huge stacked distorted guitars and a screaming twangy surf guitar lead, a full orchestra with heroic french horns and trumpets, soaring strings, bright heavenly bells and shimmering glockenspiel, thundering timpani and fast driving rock drums with crashing cymbals, euphoric, majestic and overwhelming, the final climax of a cartoon western dirt bike slot game. ${ALWAYS}`,
  },
]
