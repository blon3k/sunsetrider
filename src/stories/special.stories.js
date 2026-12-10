// Rounds that set something off (the demo wallet's QA switch, ?force=, redraws till one does): each spins as it opens, and again on every
// spin (Space or the button; tap the reels to hurry it). Press anything once first: browsers hold sound until then.
import App from '../App.svelte'

export default { title: 'SPECIAL', component: App, argTypes: { start: { control: false }, force: { control: false }, spin: { control: false } } }
const round = (force) => ({ args: { start: 'main', force, spin: true } })

export const RIDER_RUN = round('run') // any route
export const STRAIGHT = round('row')
export const DRIFT = round('corner')
export const SNAKE = round('snake')
export const RAMP = round('ramp')
export const BURNOUT = round('burnout')
export const BIG_WIN = round('big') // 20x or more, from the base game
export const GOD_MODE = round('god')
