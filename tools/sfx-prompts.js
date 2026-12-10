// The ElevenLabs prompt for every sound effect the game plays (src/sr/sound.js) and its length in seconds: what's heard often is short and
// sits soft, what's rare is bigger and rings. tools/sfx.mjs makes public/audio/sfx/<name>.mp3 from them. loop: made to go round (kept whole,
// played looped till it's stopped). mean: the loudness it's levelled to (mean dB; never past -1 dB peak).
// A cue whose step climbs (a reel a step up each, the nth scatter, a gear) is one take, played faster a step at a time: PITCHED in sound.js.
export const SFX_PROMPTS = [
  // ---- buttons and the reels
  { name: 'click', prompt: 'Crisp game menu button click sound effect, a short bright wooden tick, close up', seconds: 0.15, mean: -30 },
  { name: 'spin', prompt: 'Cartoon slot reels kicking off: a quick dirt bike throttle blip with a short mechanical clack and a light whoosh', seconds: 0.55, mean: -25 },
  { name: 'reels', prompt: 'Slot machine reels spinning fast: a steady soft mechanical whirr with light ratchet ticking, constant even volume, seamless loop', seconds: 3, loop: true, mean: -29 },
  { name: 'reel_stop', prompt: 'A slot machine reel snapping to a stop: a loud, crisp, punchy mechanical clack, like a heavy wooden block slammed shut with a metal latch click, a short solid thump underneath and a little gravel crunch; bright, snappy and clear, close-miked, no echo', seconds: 0.4, mean: -18 },
  { name: 'reel_held', prompt: 'A heavy slot reel slamming to a stop: a deep punchy thud, a metal clang and a spray of gravel', seconds: 0.6, mean: -20 },
  { name: 'scatter', prompt: 'Free spins bonus symbol slamming onto a slot reel: a punchy heavy metal clank with a deep thump, then a bright magical shimmer swelling up and one clear golden chime ding, exciting and clean, no voice', seconds: 1.1, mean: -19 },
  { name: 'anticipation', prompt: 'Cinematic suspense bed: fast tremolo low strings on one dark note over a deep warm sub drone, tense and clean, high quality orchestral recording, constant even volume, no drums, no melody, no fade, seamless loop', seconds: 6, loop: true, mean: -23 },
  // over it, while the reel's waited for: a hard beat, played at a tempo that climbs (sound.js: tension())
  { name: 'thump', prompt: 'One single huge hard cinematic kick drum hit: a heavy deep boom with a sharp punchy attack, like a trailer impact drum, dry and tight, no reverb tail, no music', seconds: 0.5, mean: -17 },
  { name: 'lap', prompt: 'Next free spin: a quick motorbike gear click and a short happy throttle blip', seconds: 0.5, mean: -25 },
  // ---- the ride: the bike over the reels
  { name: 'rev', prompt: 'Dirt bike engine revving hard twice, brap brap, with a couple of exhaust pops', seconds: 1, mean: -21 },
  { name: 'route', prompt: 'Cartoon western cue: one cowbell clang and a quick upbeat twangy electric guitar lick of four notes', seconds: 0.8, mean: -23 },
  { name: 'engine', prompt: 'Dirt bike two-stroke engine running steadily at mid revs, constant pitch and volume, no gear changes, seamless loop', seconds: 4, loop: true, mean: -23 },
  { name: 'tyres', prompt: 'Knobbly motorbike tyres rolling fast over dirt and loose gravel, a steady crunching rumble, no engine, seamless loop', seconds: 3, loop: true, mean: -27 },
  { name: 'shift', prompt: 'Motorbike gearshift: one quick metallic clunk and a sharp exhaust pop', seconds: 0.35, mean: -25 },
  { name: 'drift', prompt: 'Dirt bike skidding sideways: knobbly tyres scrubbing through loose dirt and a spray of gravel', seconds: 0.9, mean: -23 },
  { name: 'burnout', prompt: 'Dirt bike burnout: the rear tyre spinning and screeching on dirt, the engine screaming, steady, seamless loop', seconds: 3, loop: true, mean: -23 },
  { name: 'takeoff', prompt: 'Dirt bike launching off a jump: a sharp engine rev and a whoosh of air', seconds: 0.7, mean: -23 },
  { name: 'touchdown', prompt: 'Dirt bike landing hard on dirt: a heavy suspension thud, a spring creak and a gravel crunch', seconds: 0.5, mean: -21 },
  { name: 'wild_drop', prompt: 'A gold multiplier token dropping onto a slot reel: a bright metallic coin clink with a little sparkle, cartoon game', seconds: 0.6, mean: -22 },
  { name: 'lock', prompt: 'Wilds locked in place: a heavy metal latch clunk and a short chain rattle', seconds: 0.6, mean: -22 },
  // what the bike picks up
  { name: 'nitro', prompt: 'Cartoon nitro boost: a sharp gas hiss and a whooshing dirt bike engine surge', seconds: 1, mean: -21 },
  { name: 'fuel', prompt: 'Metal jerrycan picked up: a hollow tin clank and fuel sloshing, then a cheerful double cowbell ding', seconds: 0.9, mean: -21 },
  { name: 'letter', prompt: 'Cartoon game collectible pickup: a bright twangy guitar note with a small coin ding', seconds: 0.5, mean: -22 },
  { name: 'upgrade', prompt: 'Cartoon game power-up: a rising twangy guitar strum, sparkling chimes and a bell, level up', seconds: 1.2, mean: -20 },
  // ---- wins
  { name: 'win_line', prompt: 'Satisfying slot game win: a crisp bright gold coin ka-ching with a sparkling bell ding on top and a soft warm shimmer tail, rewarding, clean and punchy, no voice, no music', seconds: 1, mean: -20 },
  // the win screen: a stinger at every tier it climbs to, each a bigger bang, the money counter looped under the count, and the figure landing
  { name: 'win_small', prompt: 'Happy slot machine win hit: a bright punchy bass boom, a short cheerful twangy guitar and brass stab, cowbell and a sparkling burst of coins', seconds: 2, mean: -19 },
  { name: 'win_big', prompt: 'Big win hit in a cartoon western slot game: a punchy boom with a cymbal crash, a triumphant brass fanfare with twangy guitar, cowbells and a shower of coins, warm and full, not shrill', seconds: 2.5, mean: -18.5 },
  { name: 'win_super', prompt: 'Super win: a deep cinematic boom and a roaring dirt bike rev, then a huge soaring brass and guitar fanfare with crashing cymbals and a cascade of gold coins, triumphant', seconds: 3, mean: -17.5 },
  { name: 'win_epic', prompt: 'Epic win: a thunderous boom, a whip crack and a dirt bike screaming past, then a heroic western brass and choir fanfare with timpani and coins exploding everywhere', seconds: 3.5, mean: -17 },
  { name: 'win_max', prompt: 'Ultimate max win jackpot: a colossal explosion boom, fireworks bursting, a roaring crowd cheering, a triumphant full western orchestra and choir fanfare with timpani rolls and cymbal crashes, and an endless avalanche of gold coins and jackpot bells', seconds: 7, mean: -16 },
  { name: 'win_count', prompt: 'Slot machine win counter rolling up: rapid steady ticking and clinking of coins being counted, constant even speed and volume, seamless loop', seconds: 3, loop: true, mean: -26 },
  { name: 'win_end', prompt: 'Win total landing: one punchy boom, a burst of coins and a bright cowbell hit', seconds: 1.2, mean: -19 },
  // ---- the bonus
  { name: 'fs_trigger', prompt: 'Free spins bonus triggered: a dirt bike engine revving on the limiter, a whip crack, then a triumphant twangy guitar and brass fanfare with cowbells and coins', seconds: 2.2, mean: -18 },
  { name: 'bonus_intro', prompt: 'A whoosh into a metal clank, electric sparks crackling, then flags snapping in the wind', seconds: 1.4, mean: -21 },
  { name: 'slam', prompt: 'Huge heavy slam: a deep boom, a metal clang and a spray of gravel, cinematic cartoon impact', seconds: 1, mean: -18 },
  { name: 'go', prompt: 'Dirt bike taking off fast: a throttle twist, the engine roaring away and a whoosh', seconds: 0.8, mean: -21 },
  { name: 'god_mode', prompt: 'Magical golden moment at sunset: a deep resonant bell toll, shimmering rising chimes and a warm choir swell', seconds: 3, mean: -19 },
  { name: 'bonus_end', prompt: 'Dirt bike engine switched off: it sputters and backfires as it dies, the wheels roll to a stop, then one distant bell rings out', seconds: 2, mean: -21 },
  // the God Ride: the music out, a heartbeat (one beat, played at a tempo that climbs) and a low drone under it, both rising as the last
  // reel's waited for (sound.js: heartbeat())
  { name: 'heartbeat', prompt: 'One single heavy human heartbeat, a deep booming lub-dub thump, close and muffled as if heard from inside the chest, dry, no reverb, no music', seconds: 0.6, mean: -18 },
  { name: 'drone', prompt: 'Dark ominous low drone for suspense: a deep sub bass hum with a faint eerie metallic shimmer and distant desert wind, constant, no melody, no beats, no fade, seamless loop', seconds: 8, loop: true, mean: -27 },
  // ---- the welcome's tap, and the rider tapped
  { name: 'start', prompt: 'Dirt bike kick-start: the kick lever, the engine sputters, catches and revs up, brap', seconds: 1.5, mean: -20 },
  { name: 'whistle', prompt: 'A young man whistling a cheerful short rising two-note whistle', seconds: 0.8, mean: -23 },
]
