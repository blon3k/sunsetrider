// MAIN: the game from the top (loading, welcome, play); then each screen on its own.
import App from '../App.svelte'

export default { title: 'MAIN', component: App, argTypes: { start: { control: false } } }
export const MAIN = { args: { start: 'loading' } }
export const WELCOME = { args: { start: 'welcome' } }
export const GAME = { args: { start: 'main' } }
export const BUY_BONUS = { args: { start: 'buy-bonus' } }
export const GAME_INFO = { args: { start: 'game-info' } }
