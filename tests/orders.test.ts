import { describe, expect, it } from 'vitest'
import { createOrder, completeOrder, hasOrderItems, refillOrders } from '../src/game/orders/orders'
import { getItemValue, getMergeExperience } from '../src/game/orders/catalog'
import type { Item } from '../src/game/merge/types'

const item = (itemTypeId: string, id = itemTypeId): Item => ({
  id, itemTypeId, position: { x: 0, y: 0 },
})
const oneItemRandom = () => 0.99

describe('order generation', () => {
  it('uses only unlocked items from levels 3 to 5', () => {
    const order = createOrder(['flora_1', 'flora_2', 'flora_3'], 1000, () => 0)
    expect(order).not.toBeNull()
    expect(order!.requirements[0].itemTypeId).toBe('flora_3')
  })

  it('does not create orders before a level 3 item is unlocked', () => {
    expect(createOrder(['flora_1', 'flora_2', 'fruit_1', 'fruit_2'])).toBeNull()
  })

  it('calculates chain value and 1.8 order multiplier', () => {
    expect(getItemValue('flora', 3)).toBe(20)
    expect(getItemValue('fruit', 3)).toBe(24)
    const order = createOrder(['flora_3'], 1000, oneItemRandom)
    expect(order?.coinReward).toBe(36)
  })

  it('keeps at most three active orders when refilling', () => {
    const first = createOrder(['flora_3'], 1, oneItemRandom)!
    const orders = refillOrders([first], ['flora_3', 'fruit_3'], 2)
    expect(orders.length).toBeLessThanOrEqual(3)
  })
})

describe('order completion', () => {
  it('checks, removes required items and returns rewards', () => {
    const order = createOrder(['flora_3'], 1, oneItemRandom)!
    const items = [item('flora_3', 'a'), item('fruit_1', 'b'), null]
    expect(hasOrderItems(order, items)).toBe(true)
    const result = completeOrder(order, items)
    expect(result?.items[0]).toBeNull()
    expect(result?.items[1]?.id).toBe('b')
    expect(result?.coins).toBe(order.coinReward)
    expect(result?.experience).toBe(order.experienceReward)
  })

  it('does not change inventory if requirements are missing', () => {
    const order = createOrder(['flora_3'], 1, oneItemRandom)!
    const items = [item('flora_1'), null]
    expect(completeOrder(order, items)).toBeNull()
    expect(items[0]?.itemTypeId).toBe('flora_1')
  })
})

describe('merge experience bonus', () => {
  it('only awards a small bonus for resulting level 5 and above', () => {
    expect(getMergeExperience(4)).toBe(0)
    expect(getMergeExperience(5)).toBe(2)
    expect(getMergeExperience(8)).toBe(5)
  })
})
