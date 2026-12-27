export type ItemChain = 'flora' | 'fruit'
export interface ItemType { id: string; chain: ItemChain; level: number; name: string; imagePath: string }
export interface Item { id: string; itemTypeId: string; position: { x: number; y: number } | null }
export interface Generator { id: string; type: 'seed_chest' | 'fruit_bush'; charges: number; maxCharges: number; rechargeTime: number; lastRechargeAt: number }
export interface BoardState { width: number; height: number; cells: Array<Item | null> }
export interface OrderRequirement { itemTypeId: string; quantity: number }
export interface Order { id: string; kind: 'basic' | 'advanced'; requirements: OrderRequirement[]; coinReward: number; experienceReward: number; createdAt: number }
export interface PlayerWallet { coins: number; experience: number }
export interface GameState {
  schemaVersion: 2
  savedAt: number
  board: BoardState
  generators: Generator[]
  wallet: PlayerWallet
  orders: Order[]
  unlockedItemTypeIds: string[]
  lastOrderRefreshAt: number
}
