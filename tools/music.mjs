// Makes the bonuses' music (public/audio/<file>.m4a) with ElevenLabs' music API: `node tools/music.mjs [name ...]`, every one when none are
// named (names: tools/music-prompts.js). Each take is kept in art/music-takes/<name>_<n>.mp3 (the newest is used), then
// tools/music_loop.py cuts a seamless loop of whole bars out of it. `--cut` skips the API and cuts the newest take again.
// Needs ffmpeg, uv, afconvert, and ELEVENLABS_API_KEY in the environment (`node --env-file=<a .env with it> tools/music.mjs`).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { MUSIC_PROMPTS } from './music-prompts.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TAKES = `${ROOT}art/music-takes/`
mkdirSync(TAKES, { recursive: true })
const args = process.argv.slice(2), cutOnly = args.includes('--cut'), names = args.filter((a) => !a.startsWith('--'))
const todo = MUSIC_PROMPTS.filter((p) => !names.length || names.includes(p.name))
const takes = (name) => readdirSync(TAKES).filter((f) => new RegExp(`^${name}_\\d+\\.mp3$`).test(f)).map((f) => Number(f.match(/_(\d+)\./)[1])).sort((a, b) => a - b)

async function compose({ name, prompt, seconds }, tries = 2) {
  const KEY = process.env.ELEVENLABS_API_KEY
  if (!KEY) throw new Error('ELEVENLABS_API_KEY is not set')
  const res = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192', {
    method: 'POST',
    headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, music_length_ms: seconds * 1000, model_id: 'music_v1', force_instrumental: true }),
  })
  if (!res.ok) {
    const why = `${res.status} ${(await res.text()).slice(0, 300)}`
    if (tries > 1 && res.status >= 500) return compose({ name, prompt, seconds }, tries - 1)
    throw new Error(why)
  }
  const n = (takes(name).at(-1) ?? 0) + 1, file = `${TAKES}${name}_${n}.mp3`
  writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  console.log(`${name}: take ${n} in`)
}

// a couple at a time (the API limits how many it makes at once)
await Promise.all(Array.from({ length: 2 }, async () => {
  for (let p; (p = todo.shift()); ) {
    try {
      if (!cutOnly || !takes(p.name).length) await compose(p)
      const take = `${TAKES}${p.name}_${takes(p.name).at(-1)}.mp3`
      if (!existsSync(take)) throw new Error('no take')
      process.stdout.write(execFileSync('uv', ['run', '--quiet', '--with', 'numpy', 'python', '-I', 'tools/music_loop.py', take, p.file, String(p.bpm), String(p.bars), String(p.level)], { cwd: ROOT, encoding: 'utf8' }))
    } catch (error) { console.error(`${p.name}: ${error.message}`); process.exitCode = 1 }
  }
}))
