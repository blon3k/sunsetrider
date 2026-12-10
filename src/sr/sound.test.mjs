// node src/sr/sound.test.mjs
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { LOOPS, PITCHED, SFX, TRACKS, heartbeat, music, pitch, sfx } from './sound.js'
import { SFX_PROMPTS } from '../../tools/sfx-prompts.js'
import { MUSIC_PROMPTS } from '../../tools/music-prompts.js'

// everything that's played there's an effect for, and every effect's played by something (the click, reel_held and the tyres by sound.js
// itself, the reels' whirr by reels(), the anticipation by tension(), the heartbeat and its drone by heartbeat())
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? (f.name === 'stories' ? [] : files(`${dir}/${f.name}`)) : /\.(svelte|js)$/.test(f.name) ? [`${dir}/${f.name}`] : []))
const src = files('src').filter((f) => f !== 'src/sr/sound.js').map((f) => readFileSync(f, 'utf8')).join('\n')
const asked = new Set(['click', 'reel_held', 'tyres']), ask = (n) => (assert(SFX.includes(n), `no effect for ${n}`), asked.add(n))
for (const [, n] of src.matchAll(/sfx\(\s*'(\w+)'/g)) ask(n)
for (const [, n] of readFileSync('src/game.js', 'utf8').matchAll(/key: '(\w+)'/g)) ask(`win_${n}`) // (BigWin's sfx(`win_${tier}`))
for (const [, n] of readFileSync('src/sr/math.js', 'utf8').matchAll(/place\('(\w+)'/g)) ask(n) // (what the bike picks up: sfx(q.type))
assert(/\btension\(/.test(src)); ask('anticipation'); ask('thump') // (tension()'s beat)
assert(/\breels\(/.test(src)); ask('reels')
assert(/\bheartbeat\(true\)/.test(src) && /\bheartbeat\(false\)/.test(src)); ask('heartbeat'); ask('drone')
assert(/sfx\(`win_\$\{/.test(src) && /sfx\(q\.type/.test(src))
assert.deepEqual(SFX.filter((n) => !asked.has(n)), [], 'never played')

// a prompt for each, and a file made from it: as long as it was asked for, neither silent nor clipped
assert.deepEqual(SFX_PROMPTS.map((p) => p.name).toSorted(), SFX.toSorted(), 'the prompts and the effects differ')
assert.deepEqual(SFX_PROMPTS.filter((p) => p.loop).map((p) => p.name).toSorted(), [...LOOPS].toSorted(), 'the loops differ')
const ffmpeg = !spawnSync('ffprobe', ['-version']).error
for (const { name, seconds, loop } of SFX_PROMPTS) {
  const file = `public/audio/sfx/${name}.mp3`
  assert(existsSync(file), `${file} missing`)
  if (!ffmpeg) continue
  const s = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }))
  assert(loop ? s > 1 : s > 0.1 && s < seconds + 0.2, `${name}: ${s} s`)
  const log = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
  const mean = Number(log.match(/mean_volume: (\S+) dB/)[1]), peak = Number(log.match(/max_volume: (\S+) dB/)[1])
  assert(mean > -40 && peak > -20, `${name}: silent (${mean} dB mean, ${peak} dB peak)`)
  assert(peak < -0.5, `${name}: clipped (${peak} dB)`)
}

// the music: every track asked for is there (each bonus tier its own, and the God spins'), every one's asked for, and each file's long enough
// for its loop and the 0.2 s either side of it (a prompt for each bonus's, as tools/music.mjs makes them)
const game = readFileSync('src/game.js', 'utf8')
for (const [, k] of src.matchAll(/music\('(\w+)'\)/g)) assert(TRACKS[k], `no music for ${k}`)
assert(/music\(e\.tier\b/.test(game), "the free spins' music isn't by their tier")
for (const tier of ['normal', 'super', 'hidden']) assert(readFileSync('src/sr/math.js', 'utf8').includes(`'${tier}'`) && TRACKS[tier], `no music for the ${tier} free spins`)
assert(/music\('god'\)/.test(game) && /music\('base'\)/.test(game))
assert.deepEqual(MUSIC_PROMPTS.map((p) => p.name).toSorted(), Object.keys(TRACKS).filter((k) => k !== 'base').toSorted(), 'the music prompts and the tracks differ')
for (const [kind, { url, from, to }] of Object.entries(TRACKS)) {
  const file = `public/${url}`
  assert(existsSync(file), `${file} missing`)
  assert(from === 0.2 && to > from + 10, `${kind}: ${from}-${to}`)
  const p = MUSIC_PROMPTS.find((q) => q.name === kind)
  if (p) assert(url === `audio/${p.file}.m4a` && Math.abs((p.bars * 240) / (to - from) / p.bpm - 1) < 0.1, `${kind}: not ${p.bars} bars near ${p.bpm} bpm`)
  if (!ffmpeg) continue
  const s = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }))
  assert(s > to + 0.12 && s < to + 0.3, `${kind}: ${s} s for a loop to ${to} s`)
}

// a climbing cue climbs, a step at a time, and stops (no take played slower than made, nor past twice as fast)
for (const name of Object.keys(PITCHED)) {
  assert(SFX.includes(name), `${name} pitched, not an effect`)
  const rates = Array.from({ length: 24 }, (_, i) => pitch(name, i - 4))
  for (let i = 1; i < rates.length; i++) assert(rates[i] >= rates[i - 1])
  assert(rates.every((r) => Number.isFinite(r) && r >= 1 && r <= 2), `${name}: ${rates}`)
}
assert.equal(pitch('click', 7), 1)
// with no context (here, or before a press) a sound is nothing, and stopping it is safe
const none = sfx('win_count')
none.stop(); none.rate(1.2); none.ground(true); sfx('engine').stop()
heartbeat(true); heartbeat(false); music('god'); music('base')
console.log('ok', SFX.length, 'effects,', Object.keys(TRACKS).length, 'tracks')
