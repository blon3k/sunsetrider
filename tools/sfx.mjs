// Makes the game's sound effects (public/audio/sfx/<name>.mp3) with ElevenLabs: `node tools/sfx.mjs [name ...]`, every one when none are
// named. Prompts and lengths: tools/sfx-prompts.js. A take loses its lead-in silence, is cut to its length with a short fade (loops are kept
// whole), made mono 44.1k and levelled to its mean: a take whose hits stand far over the rest has them held down by up to 6 dB on the way
// (a limiter at -2 dB, room for the mp3's own overshoot), so it's as loud as asked and never past -1 dB peak. Then each file's length, mean
// and peak are checked: none silent, none clipped, none much quieter than asked. Needs ffmpeg and ELEVENLABS_API_KEY in the environment
// (`node --env-file=<a .env with it> tools/sfx.mjs`).
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SFX_PROMPTS } from './sfx-prompts.js'

const DIR = fileURLToPath(new URL('../public/audio/sfx/', import.meta.url))
const KEY = process.env.ELEVENLABS_API_KEY
if (!KEY) throw new Error('ELEVENLABS_API_KEY is not set')
mkdirSync(DIR, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'sfx-'))

const ffmpeg = (...args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args])
const duration = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }))
// mean and peak, dB (volumedetect logs to stderr)
const level = (file) => {
  const log = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
  return { mean: Number(log.match(/mean_volume: (\S+) dB/)[1]), peak: Number(log.match(/max_volume: (\S+) dB/)[1]) }
}

async function make({ name, prompt, seconds, loop, mean }, tries = 3) {
  const res = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
    method: 'POST',
    headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: prompt, duration_seconds: Math.max(0.5, seconds), loop: !!loop, model_id: 'eleven_text_to_sound_v2' }), // (0.5 s: the API's shortest; cut back below)
  })
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`)
  const raw = join(tmp, `${name}.mp3`)
  writeFileSync(raw, Buffer.from(await res.arrayBuffer()))
  // a take can come back silent (short ones, mostly): it's asked for again
  if (level(raw).peak < -25) {
    if (tries > 1) return make({ name, prompt, seconds, loop, mean }, tries - 1)
    throw new Error('silent take')
  }

  let take = join(tmp, `${name}.wav`)
  ffmpeg('-i', raw, ...(loop ? [] : ['-af', 'silenceremove=start_periods=1:start_threshold=-45dB']), '-ac', '1', '-ar', '44100', take)
  if (!loop) {
    const length = Math.min(seconds, duration(take)), fade = Math.min(0.08, length / 4), cut = join(tmp, `${name}.cut.wav`)
    ffmpeg('-i', take, '-af', `atrim=0:${length},afade=t=out:st=${length - fade}:d=${fade}`, cut)
    take = cut
  }
  const now = level(take), gain = Math.min(mean - now.mean, 5 - now.peak)
  const out = `${DIR}${name}.mp3`
  ffmpeg('-i', take, '-af', `volume=${gain}dB,alimiter=limit=0.79:level=disabled`, '-c:a', 'libmp3lame', '-q:a', '5', out)

  // what's made, checked: as long as asked (a loop as the API gave it), not silent, not clipped
  const s = duration(out), got = level(out), bad = []
  if (!loop && (s < Math.min(0.12, seconds * 0.6) || s > seconds + 0.15)) bad.push(`length ${s.toFixed(2)}s`)
  if (got.mean < -45) bad.push('silent')
  if (got.peak > -0.5) bad.push('clipped')
  if (got.mean < mean - 3) bad.push(`quiet (asked ${mean} dB)`)
  console.log(`${name}: ${s.toFixed(2)}s, mean ${got.mean} dB, peak ${got.peak} dB${bad.length ? `  CHECK: ${bad.join(', ')}` : ''}`)
}

const names = process.argv.slice(2), todo = SFX_PROMPTS.filter((p) => !names.length || names.includes(p.name))
// a few at a time (the API limits how many it makes at once)
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let p; (p = todo.shift()); ) {
    try { await make(p) } catch (error) { console.error(`${p.name}: ${error.message}`); process.exitCode = 1 }
  }
}))
