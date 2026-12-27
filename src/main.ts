import { createGame } from './core/createGame'
import './ui/styles.css'

const parent = document.querySelector<HTMLDivElement>('#game')

if (!parent) {
  throw new Error('Game root element #game was not found')
}

createGame(parent)
