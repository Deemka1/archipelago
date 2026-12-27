import { ITEM_TYPES, ITEM_TYPE_BY_ID } from '../merge/catalog'
import type { Item, Order, OrderRequirement } from '../merge/types'
import { getItemValue, getOrderExperience, ORDER_CONFIG } from './catalog'

function makeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `order-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function createOrder(
  unlockedItemTypeIds: string[],
  now = Date.now(),
  random = Math.random,
  excludedChain?: 'flora' | 'fruit',
): Order | null {
  const candidates = ITEM_TYPES.filter(item =>
    item.level >= ORDER_CONFIG.minItemLevel &&
    item.level <= ORDER_CONFIG.maxItemLevel &&
    unlockedItemTypeIds.includes(item.id) &&
    (!excludedChain || item.chain !== excludedChain),
  )
  if (!candidates.length) return null

  const definition = candidates[Math.floor(random() * candidates.length)]
  const quantity: 1 | 2 = random() < 0.78 ? 1 : 2
  const unitValue = getItemValue(definition.chain, definition.level)
  const coinReward = Math.round(unitValue * quantity * ORDER_CONFIG.rewardMultiplier)

  const requirements: OrderRequirement[] = [{ itemTypeId: definition.id, quantity }]
  return {
    id: makeId(),
    kind: definition.level >= 4 ? 'advanced' : 'basic',
    requirements,
    coinReward,
    experienceReward: getOrderExperience(coinReward),
    createdAt: now,
  }
}

export function createInitialOrders(unlockedItemTypeIds: string[], now = Date.now()): Order[] {
  const orders: Order[] = []
  for (let i = 0; i < ORDER_CONFIG.initialActiveOrders; i += 1) {
    const previousChain = orders[orders.length - 1]?.requirements[0]
      ? ITEM_TYPE_BY_ID.get(orders[orders.length - 1].requirements[0].itemTypeId)?.chain
      : undefined
    const order = createOrder(unlockedItemTypeIds, now + i, Math.random, previousChain)
      ?? createOrder(unlockedItemTypeIds, now + i)
    if (order) orders.push(order)
  }
  return orders
}

export function hasOrderItems(order: Order, items: Array<Item | null>): boolean {
  return order.requirements.every(requirement =>
    items.filter(item => item?.itemTypeId === requirement.itemTypeId).length >= requirement.quantity,
  )
}

export function completeOrder(order: Order, items: Array<Item | null>): { items: Array<Item | null>; coins: number; experience: number } | null {
  if (!hasOrderItems(order, items)) return null
  const remaining = [...items]
  for (const requirement of order.requirements) {
    let needed = requirement.quantity
    for (let i = 0; i < remaining.length && needed > 0; i += 1) {
      if (remaining[i]?.itemTypeId === requirement.itemTypeId) {
        remaining[i] = null
        needed -= 1
      }
    }
  }
  return { items: remaining, coins: order.coinReward, experience: order.experienceReward }
}

export function refillOrders(
  current: Order[],
  unlockedItemTypeIds: string[],
  now = Date.now(),
): Order[] {
  const next = [...current]
  while (next.length < ORDER_CONFIG.maxActiveOrders) {
    const previousChain = next.length
      ? ITEM_TYPE_BY_ID.get(next[next.length - 1].requirements[0].itemTypeId)?.chain
      : undefined
    const order = createOrder(unlockedItemTypeIds, now + next.length, Math.random, previousChain)
      ?? createOrder(unlockedItemTypeIds, now + next.length)
    if (!order) break
    next.push(order)
  }
  return next
}
