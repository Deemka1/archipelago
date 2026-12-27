import type { ItemChain } from '../merge/types'

export const ORDER_CONFIG = {
  maxActiveOrders: 3,
  initialActiveOrders: 2,
  minItemLevel: 3,
  maxItemLevel: 5,
  rejectCooldownMs: 60_000,
  rewardMultiplier: 1.8,
  orderExperienceRate: 0.1,
  mergeExperienceFromLevel: 5,
} as const

export const CHAIN_BASE_VALUES: Record<ItemChain, number> = {
  flora: 5,
  fruit: 6,
}

export function getItemValue(chain: ItemChain, level: number): number {
  return CHAIN_BASE_VALUES[chain] * 2 ** (level - 1)
}

export function getMergeExperience(level: number): number {
  return level >= ORDER_CONFIG.mergeExperienceFromLevel ? level - 3 : 0
}

export function getOrderExperience(coinReward: number): number {
  return Math.max(1, Math.round(coinReward * ORDER_CONFIG.orderExperienceRate))
}
