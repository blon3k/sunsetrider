// The win screens (Figma 31:277 … 31:305), over the game.
import App from '../App.svelte'

export default { title: 'WINNING', component: App, argTypes: { start: { control: false } } }
export const SMALL = { args: { start: 'small-win' } }
export const BIG = { args: { start: 'big-win' } }
export const SUPER = { args: { start: 'super-win' } }
export const EPIC = { args: { start: 'epic-win' } }
export const MAX = { args: { start: 'max-win' } }
