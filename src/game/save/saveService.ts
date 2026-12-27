import { createBoard } from '../merge/board'
import { createGenerators, rechargeGenerator } from '../generators/generators'
import { createInitialOrders } from '../orders/orders'
import type { GameState, Order, PlayerWallet } from '../merge/types'

const KEY = 'archipelago.merge-prototype.v1'
const STARTING_UNLOCKS = ['flora_1', 'flora_2', 'fruit_1', 'fruit_2']
const STARTING_WALLET: PlayerWallet = { coins: 0, experience: 0 }

export function createInitialState(now = Date.now()): GameState {
  return {
    schemaVersion: 2,
    savedAt: now,
    board: createBoard(),
    generators: createGenerators(now),
    wallet: { ...STARTING_WALLET },
    orders: [],
    unlockedItemTypeIds: [...STARTING_UNLOCKS],
    lastOrderRefreshAt: 0,
  }
}

export function loadGameState(now = Date.now()): GameState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return createInitialState(now)
    const parsed = JSON.parse(raw) as Omit<Partial<GameState>, 'schemaVersion'> & { schemaVersion?: number }
    if ((parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2) ||
      !parsed.board || !Array.isArray(parsed.board.cells) || !Array.isArray(parsed.generators)) {
      return createInitialState(now)
    }

    const cells = Array.from({ length: 49 }, (_, i) => parsed.board!.cells[i] ?? null)
    const generators = createGenerators(now).map(fallback => {
      const saved = parsed.generators!.find(g => g.id === fallback.id)
      if (!saved || !Number.isFinite(saved.charges) || !Number.isFinite(saved.lastRechargeAt)) return fallback
      return rechargeGenerator({
        ...fallback,
        charges: Math.max(0, Math.min(fallback.maxCharges, saved.charges)),
        lastRechargeAt: saved.lastRechargeAt,
      }, now)
    })
    const unlocked = new Set<string>([...STARTING_UNLOCKS, ...(parsed.unlockedItemTypeIds ?? [])])
    for (const item of cells) if (item?.itemTypeId) unlocked.add(item.itemTypeId)

    const wallet = parsed.wallet && Number.isFinite(parsed.wallet.coins) && Number.isFinite(parsed.wallet.experience)
      ? { coins: Math.max(0, parsed.wallet.coins), experience: Math.max(0, parsed.wallet.experience) }
      : { ...STARTING_WALLET }
    const orders = Array.isArray(parsed.orders) ? parsed.orders as Order[] : []
    const state: GameState = {
      schemaVersion: 2,
      savedAt: Number.isFinite(parsed.savedAt) ? parsed.savedAt! : now,
      board: { width: 7, height: 7, cells },
      generators,
      wallet,
      orders,
      unlockedItemTypeIds: [...unlocked],
      lastOrderRefreshAt: Number.isFinite(parsed.lastOrderRefreshAt) ? parsed.lastOrderRefreshAt! : 0,
    }
    if (!state.orders.length) state.orders = createInitialOrders(state.unlockedItemTypeIds, now)
    return state
  } catch {
    return createInitialState(now)
  }
}

export function saveGameState(state: GameState, now = Date.now()): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...state, savedAt: now }))
  } catch (error) {
    console.warn('Не удалось сохранить игру', error)
  }
}
