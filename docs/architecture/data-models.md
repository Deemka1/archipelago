# Модели данных

Документ описывает целевые модели. Типы будут добавляться в код по мере реализации соответствующих систем.

## Идентификаторы

Для контентных сущностей использовать стабильные строковые ID (например, `flora_seed_01`, `generator_seed_chest`). Не использовать отображаемые названия как ключи сохранения.

## Предметы

```ts
type ItemChainId = 'flora' | 'fruit'

interface ItemDefinition {
  id: string
  chainId: ItemChainId
  level: number
  name: string
  description?: string
  assetKey: string
  baseValue: number
}

interface BoardItem {
  instanceId: string
  itemDefinitionId: string
  cellId: string
  locked: boolean
}
```

Контентное определение предмета отделено от экземпляра предмета на поле. В MVP предметы могут быть представлены индивидуальными экземплярами; оптимизацию стаков рассматривать отдельно.

## Поле

```ts
interface BoardCell {
  id: string
  x: number
  y: number
  unlocked: boolean
  itemInstanceId?: string
}

interface MergeBoard {
  width: number
  height: number
  cells: BoardCell[]
  items: BoardItem[]
}
```

Начальная конфигурация 7×7 — гипотеза GDD 0.2.

## Генераторы

```ts
interface GeneratorState {
  id: string
  level: number
  charges: number
  maxCharges: number
  rechargeIntervalMs: number
  nextChargeAt?: number
}
```

Время хранить как Unix timestamp в миллисекундах. При загрузке корректно обрабатывать прошедшее время и ограничивать восстановление максимальным запасом.

## Заказы и экономика

```ts
type OrderKind = 'basic' | 'advanced' | 'research'

interface OrderRequirement {
  itemDefinitionId: string
  quantity: number
}

interface Order {
  id: string
  kind: OrderKind
  requirements: OrderRequirement[]
  coinReward: number
  experienceReward: number
  createdAt: number
}

interface PlayerWallet {
  coins: number
  experience: number
  level: number
}
```

## Существа и коллекция

```ts
interface CreatureDefinition {
  id: string
  name: string
  preferredBiomeId: string
  rarity: 'common' | 'uncommon' | 'rare' | 'legendary'
  passiveBonus?: {
    type: string
    value: number
    cap?: number
  }
}

interface CreatureCollection {
  discoveredCreatureIds: string[]
  islandPlacements: Record<string, string>
}
```

Размещение и бонусы не должны быть обязательными для прохождения. В MVP размещение автоматическое.

## Сохранение

```ts
interface GameSaveV1 {
  schemaVersion: 1
  savedAt: number
  board: MergeBoard
  generators: GeneratorState[]
  wallet: PlayerWallet
  discoveredCreatureIds: string[]
  islandState: Record<string, string>
}
```

При изменении схемы вводить миграции по `schemaVersion`. Не полагаться на то, что старые сохранения можно просто перезаписать новой структурой.

## Будущий обмен

Обмен не входит в MVP. Не строить торговлю на доверии к клиентскому состоянию. Если обмен будет добавлен, сервер должен владеть истиной об инвентаре, атомарно блокировать и перемещать предметы, проверять владельца и состояние лота, иметь уникальные ID транзакций и защиту от повторного исполнения.
