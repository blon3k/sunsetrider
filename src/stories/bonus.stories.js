// The free spins: their start (Figma 32:307) on its own, and a whole bonus: a spin that lands the scatters, the start, the free spins, the total.
import App from '../App.svelte'

export default { title: 'BONUS', component: App, argTypes: { start: { control: false }, force: { control: false }, spin: { control: false } } }
export const FREE_SPINS = { args: { start: 'free-spins' } }
export const FULL_BONUS = { args: { start: 'main', force: 'fs', spin: true } }
