import Phaser from 'phaser'
import { ITEM_TYPE_BY_ID } from '../merge/catalog'
import { addItem, createItem, findFreeCells, moveOrMerge, BOARD_SIZE } from '../merge/board'
import { GENERATOR_CONFIG, rechargeGenerator, rollGeneratorDrop, spendCharge, timeToNextCharge } from '../generators/generators'
import { getMergeExperience, ORDER_CONFIG } from '../orders/catalog'
import { completeOrder, createInitialOrders, hasOrderItems, refillOrders } from '../orders/orders'
import { loadGameState, saveGameState } from '../save/saveService'
import type { GameState, Generator, Item, Order } from '../merge/types'

const C = { bg: 0x102a2a, panel: 0x183a37, cell: 0x23443e, stroke: 0x42675a, text: '#f4e7c5', muted: '#a9c5b3', gold: '#f4d27a' }

export class BootScene extends Phaser.Scene {
  private state!: GameState
  private cellSize = 48
  private gap = 5
  private boardX = 0
  private boardY = 0
  private boardObjects: Phaser.GameObjects.GameObject[] = []
  private hudObjects: Phaser.GameObjects.GameObject[] = []
  private message?: Phaser.GameObjects.Text
  private dragging?: { from: { x: number; y: number }; view: Phaser.GameObjects.Container }

  constructor() { super('BootScene') }

  preload(): void {
    this.load.svg('item_atlas', 'items/item_atlas.svg', { width: 384, height: 384 })
  }

  create(): void {
    const atlas = this.textures.get('item_atlas')
    for (let level = 1; level <= 8; level++) {
      atlas.add(`flora_${level}`, 0, ((level - 1) % 4) * 96, Math.floor((level - 1) / 4) * 96, 96, 96)
      atlas.add(`fruit_${level}`, 0, ((level - 1) % 4) * 96, (Math.floor((level - 1) / 4) + 2) * 96, 96, 96)
    }
    this.state = loadGameState()
    this.cameras.main.setBackgroundColor(C.bg)
    if (!this.state.orders.length) this.state.orders = createInitialOrders(this.state.unlockedItemTypeIds)
    this.scale.on('resize', this.layout, this)
    this.input.on('dragstart', this.onDragStart, this)
    this.input.on('drag', this.onDrag, this)
    this.input.on('dragend', this.onDragEnd, this)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.layout, this)
      this.save()
    })
    this.layout()
    this.time.addEvent({ delay: 1000, loop: true, callback: this.tick, callbackScope: this })
    this.game.events.on('hidden', this.save, this)
    this.game.events.on('blur', this.save, this)
  }

  private layout(): void {
    const { width, height } = this.scale
    this.children.removeAll(true)
    this.boardObjects = []
    this.hudObjects = []

    // Keep the board anchored near the bottom and reserve a readable area for controls.
    const available = Math.min(width - 28, Math.max(7 * 30 + this.gap * 6, height - 430))
    this.cellSize = Math.max(30, Math.floor((available - this.gap * 6) / 7))
    const boardWidth = this.cellSize * 7 + this.gap * 6
    this.boardX = Math.floor((width - boardWidth) / 2)
    this.boardY = Math.max(0, height - boardWidth - 18)

    this.drawHud(width)
    this.drawBoard()
  }

  private drawHud(width: number): void {
    const title = this.add.text(width / 2, 8, 'АРХИПЕЛАГ ОТКРЫТИЙ', {
      fontFamily: 'Arial', fontSize: Math.min(22, Math.max(16, width * 0.047)) + 'px',
      color: C.text, fontStyle: 'bold',
    }).setOrigin(0.5, 0)
    this.hudObjects.push(title)

    const wallet = this.add.text(width / 2, 37,
      `🪙 ${this.state.wallet.coins} монет     ⭐ ${this.state.wallet.experience} опыта`,
      { fontFamily: 'Arial', fontSize: '14px', color: C.gold, fontStyle: 'bold' },
    ).setOrigin(0.5, 0)
    this.hudObjects.push(wallet)

    const panelW = Math.min(width - 24, 440)
    const generatorGap = 10
    const bw = (panelW - generatorGap) / 2
    const px = (width - panelW) / 2
    GENERATOR_CONFIG.forEach((cfg, i) => {
      const g = this.getGenerator(cfg.id)
      const x = px + i * (bw + generatorGap)
      const bg = this.add.rectangle(x + bw / 2, 91, bw, 62, C.panel)
        .setStrokeStyle(1.5, 0x668d78).setInteractive({ useHandCursor: true })
      const name = cfg.id === 'seed_chest' ? '🌱 Семенной сундук' : '🍓 Плодовый куст'
      const t = this.add.text(x + bw / 2, 77, name, {
        fontFamily: 'Arial', fontSize: Math.min(14, bw * 0.066) + 'px',
        color: C.text, fontStyle: 'bold',
      }).setOrigin(0.5)
      const status = this.add.text(x + bw / 2, 101, this.status(g), {
        fontFamily: 'Arial', fontSize: Math.min(11, bw * 0.052) + 'px', color: C.muted,
      }).setOrigin(0.5)
      const action = this.add.text(x + bw / 2, 121, 'НАЖМИ, ЧТОБЫ ПОЛУЧИТЬ', {
        fontFamily: 'Arial', fontSize: Math.min(8, bw * 0.038) + 'px',
        color: '#b8d9bd', fontStyle: 'bold',
      }).setOrigin(0.5)
      bg.on('pointerdown', () => this.useGenerator(cfg.id))
      t.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.useGenerator(cfg.id))
      status.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.useGenerator(cfg.id))
      action.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.useGenerator(cfg.id))
      this.hudObjects.push(bg, t, status, action)
    })

    const tutorialBg = this.add.rectangle(width / 2, 170, panelW, 48, 0x1d4038)
      .setStrokeStyle(1, 0x52796b)
    const tutorialTitle = this.add.text(18, 151, 'КАК ИГРАТЬ', {
      fontFamily: 'Arial', fontSize: '10px', color: C.gold, fontStyle: 'bold',
    })
    const tutorial = this.add.text(18, 164,
      '1. Нажми на генератор.  2. Перетащи одинаковые предметы друг на друга.  3. Собери предмет из заказа и нажми «Сдать».',
      { fontFamily: 'Arial', fontSize: '10px', color: C.text,
        wordWrap: { width: width - 48 }, lineSpacing: 1 },
    )
    this.hudObjects.push(tutorialBg, tutorialTitle, tutorial)

    const heading = this.add.text(14, 202, 'ЗАКАЗЫ  ·  собирай предметы и получай награды', {
      fontFamily: 'Arial', fontSize: Math.min(11, width * 0.031) + 'px',
      color: C.gold, fontStyle: 'bold',
    })
    this.hudObjects.push(heading)

    if (!this.state.orders.length) {
      const empty = this.add.text(width / 2, 228, 'Объедини предметы до 3 уровня — появятся заказы', {
        fontFamily: 'Arial', fontSize: '11px', color: C.muted,
        wordWrap: { width: width - 28 }, align: 'center',
      }).setOrigin(0.5, 0)
      this.hudObjects.push(empty)
    } else {
      this.state.orders.slice(0, ORDER_CONFIG.maxActiveOrders).forEach((order, index) => {
        this.drawOrder(order, index, width)
      })
    }

    const hasItems = this.state.board.cells.some(Boolean)
    const hint = this.add.text(width / 2, 378,
      hasItems
        ? 'Перетащи предмет на такой же, чтобы улучшить его'
        : 'Поле пустое? Нажми на один из генераторов выше',
      { fontFamily: 'Arial', fontSize: Math.min(11, width * 0.03) + 'px',
        color: '#c4d9c8', fontStyle: 'bold', align: 'center',
        wordWrap: { width: width - 24 } },
    ).setOrigin(0.5, 0)
    this.hudObjects.push(hint)
  }

  private drawOrder(order: Order, index: number, width: number): void {
    const y = 225 + index * 50
    const panelW = width - 28
    const ready = hasOrderItems(order, this.state.board.cells)
    const requirement = order.requirements.map(req => {
      const def = ITEM_TYPE_BY_ID.get(req.itemTypeId)
      const count = this.state.board.cells.filter(item => item?.itemTypeId === req.itemTypeId).length
      return `${def?.name ?? req.itemTypeId}  ${Math.min(count, req.quantity)}/${req.quantity}`
    }).join(', ')
    const panel = this.add.rectangle(width / 2, y + 17, panelW, 44, C.panel)
      .setStrokeStyle(1.2, ready ? 0x8dbd83 : 0x42675a)
    const text = this.add.text(22, y + 3,
      `${requirement}\n🪙 ${order.coinReward} монет   ⭐ ${order.experienceReward} опыта`,
      { fontFamily: 'Arial', fontSize: Math.min(11, width * 0.03) + 'px',
        color: ready ? '#d9f0b4' : C.text, fontStyle: ready ? 'bold' : 'normal',
        wordWrap: { width: panelW - 112 }, lineSpacing: 0 },
    ).setOrigin(0, 0)
    const deliver = this.add.text(width - 75, y + 17, 'СДАТЬ', {
      fontFamily: 'Arial', fontSize: '11px',
      color: ready ? '#eaffdc' : '#9aada2',
      backgroundColor: ready ? '#356d4b' : '#30483e',
      padding: { x: 7, y: 6 },
      fontStyle: 'bold',
    }).setOrigin(0.5).setInteractive({ useHandCursor: true })
    deliver.on('pointerdown', () => this.deliverOrder(order.id))
    const reject = this.add.text(width - 25, y + 17, '×', {
      fontFamily: 'Arial', fontSize: '16px', color: '#f2b5a8',
      backgroundColor: '#4b302e', padding: { x: 6, y: 3 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true })
    reject.on('pointerdown', () => this.rejectOrder(order.id))
    this.hudObjects.push(panel, text, deliver, reject)
  }

  private drawBoard(): void {
    for (let y = 0; y < BOARD_SIZE; y++) for (let x = 0; x < BOARD_SIZE; x++) {
      const px = this.boardX + x * (this.cellSize + this.gap)
      const py = this.boardY + y * (this.cellSize + this.gap)
      const bg = this.add.rectangle(px, py, this.cellSize, this.cellSize, C.cell)
        .setOrigin(0).setStrokeStyle(1, C.stroke)
      this.boardObjects.push(bg)
      const item = this.state.board.cells[y * BOARD_SIZE + x]
      if (item) this.drawItem(item, px, py)
    }
  }

  private drawItem(item: Item, px: number, py: number): void {
    const def = ITEM_TYPE_BY_ID.get(item.itemTypeId)
    if (!def) return
    const size = Math.floor(this.cellSize * 0.68)
    const c = this.add.container(px + this.cellSize / 2, py + this.cellSize / 2)
    const icon = this.add.image(0, 0, 'item_atlas', def.id).setDisplaySize(size, size)
    const badgeRadius = Math.max(6, Math.floor(size * 0.17))
    const levelBadge = this.add.circle(size * 0.34, size * 0.34, badgeRadius, 0x173b34)
      .setStrokeStyle(1, 0xd4e6a2)
    const levelText = this.add.text(size * 0.34, size * 0.34, String(def.level), {
      fontFamily: 'Arial', fontSize: Math.max(8, Math.floor(size * 0.25)) + 'px',
      color: '#f8f2d5', fontStyle: 'bold',
    }).setOrigin(0.5)
    c.add([icon, levelBadge, levelText])
    c.setSize(size, size).setInteractive({ draggable: true, useHandCursor: true })
    this.input.setDraggable(c)
    c.setData('itemId', item.id)
    c.setData('fromX', item.position?.x ?? 0)
    c.setData('fromY', item.position?.y ?? 0)
    this.boardObjects.push(c)
  }

  private onDragStart(_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject): void {
    if (!(obj instanceof Phaser.GameObjects.Container)) return
    const id = obj.getData('itemId') as string
    const item = this.state.board.cells.find(v => v?.id === id)
    if (!item?.position) return
    this.dragging = { from: { ...item.position }, view: obj }
    obj.setDepth(100).setScale(1.08)
  }

  private onDrag(_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject, x: number, y: number): void {
    if (this.dragging?.view === obj && obj instanceof Phaser.GameObjects.Container) obj.setPosition(x, y)
  }

  private onDragEnd(pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject): void {
    if (!this.dragging || this.dragging.view !== obj) return
    const from = this.dragging.from
    this.dragging = undefined
    const step = this.cellSize + this.gap
    const x = Math.floor((pointer.x - this.boardX) / step)
    const y = Math.floor((pointer.y - this.boardY) / step)
    const valid = x >= 0 && y >= 0 && x < BOARD_SIZE && y < BOARD_SIZE
    const result = valid ? moveOrMerge(this.state.board, from, { x, y }) : 'blocked'
    if (result === 'merged') {
      const merged = this.state.board.cells[y * BOARD_SIZE + x]
      const definition = merged ? ITEM_TYPE_BY_ID.get(merged.itemTypeId) : undefined
      if (merged) this.state.unlockedItemTypeIds = [...new Set([...this.state.unlockedItemTypeIds, merged.itemTypeId])]
      if (definition) {
        const bonus = getMergeExperience(definition.level)
        if (bonus) {
          this.state.wallet.experience += bonus
          this.showMessage(`Объединение! +${bonus} опыта`)
        } else this.showMessage('Объединение! Новый уровень')
      }
      this.ensureOrders()
    } else if (result === 'blocked') this.showMessage('Перемещение невозможно')
    this.save()
    obj.destroy()
    this.refreshBoard()
    this.refreshHud()
  }

  private useGenerator(id: string): void {
    const now = Date.now()
    const g = rechargeGenerator(this.getGenerator(id), now)
    const free = findFreeCells(this.state.board)
    if (!free.length) { this.showMessage('Поле заполнено'); return }
    if (!g.charges) {
      this.showMessage('Генератор перезаряжается')
      this.setGenerator(g)
      this.refreshHud()
      return
    }
    const next = spendCharge(g, now)
    if (!next) return
    const cfg = GENERATOR_CONFIG.find(v => v.id === id)
    if (!cfg) return
    const drop = rollGeneratorDrop(cfg.type)
    const cell = free[Math.floor(Math.random() * free.length)]
    addItem(this.state.board, createItem(drop.chain, drop.level, cell.x, cell.y), cell.x, cell.y)
    this.state.unlockedItemTypeIds = [...new Set([...this.state.unlockedItemTypeIds, `${drop.chain}_${drop.level}`])]
    this.setGenerator(next)
    this.ensureOrders()
    this.save()
    this.refreshBoard()
    this.refreshHud()
  }

  private ensureOrders(): void {
    if (this.state.orders.length < ORDER_CONFIG.maxActiveOrders) {
      this.state.orders = refillOrders(this.state.orders, this.state.unlockedItemTypeIds)
    }
  }

  private deliverOrder(id: string): void {
    const order = this.state.orders.find(value => value.id === id)
    if (!order) return
    const result = completeOrder(order, this.state.board.cells)
    if (!result) { this.showMessage('Пока не хватает предметов для заказа'); return }
    this.state.board.cells = result.items
    this.state.wallet.coins += result.coins
    this.state.wallet.experience += result.experience
    this.state.orders = refillOrders(this.state.orders.filter(value => value.id !== id), this.state.unlockedItemTypeIds)
    this.showMessage(`Заказ выполнен: +${result.coins} монет, +${result.experience} опыта`)
    this.save()
    this.refreshBoard()
    this.refreshHud()
  }

  private rejectOrder(id: string): void {
    const now = Date.now()
    if (now - this.state.lastOrderRefreshAt < ORDER_CONFIG.rejectCooldownMs) {
      const remaining = Math.ceil((ORDER_CONFIG.rejectCooldownMs - (now - this.state.lastOrderRefreshAt)) / 1000)
      this.showMessage(`Обновление заказов через ${remaining} сек.`)
      return
    }
    if (!this.state.orders.some(order => order.id === id)) return
    this.state.orders = refillOrders(this.state.orders.filter(order => order.id !== id), this.state.unlockedItemTypeIds)
    this.state.lastOrderRefreshAt = now
    this.save()
    this.refreshHud()
  }

  private tick(): void {
    const now = Date.now()
    let changed = false
    this.state.generators = this.state.generators.map(g => {
      const next = rechargeGenerator(g, now)
      if (next.charges !== g.charges) changed = true
      return next
    })
    if (changed) this.save()
    this.refreshHud()
  }

  private getGenerator(id: string): Generator {
    const g = this.state.generators.find(v => v.id === id)
    if (!g) throw new Error('Generator missing')
    return g
  }

  private setGenerator(next: Generator): void {
    this.state.generators = this.state.generators.map(g => g.id === next.id ? next : g)
  }

  private status(g: Generator): string {
    const ms = timeToNextCharge(g)
    return `Заряды: ${g.charges}/${g.maxCharges}${ms ? ' · +1 через ' + this.clock(ms) : ' · готов'}`
  }

  private clock(ms: number): string {
    const s = Math.ceil(ms / 1000)
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }

  private refreshHud(): void {
    this.hudObjects.forEach(o => o.destroy())
    this.hudObjects = []
    this.drawHud(this.scale.width)
  }

  private refreshBoard(): void {
    this.boardObjects.forEach(o => o.destroy())
    this.boardObjects = []
    this.drawBoard()
  }

  private showMessage(text: string): void {
    this.message?.destroy()
    this.message = this.add.text(this.scale.width / 2, this.boardY - 8, text, {
      fontFamily: 'Arial', fontSize: '13px', color: '#ffe6a8',
      backgroundColor: '#183a37', padding: { x: 10, y: 6 },
    }).setOrigin(0.5, 1).setDepth(200)
    this.time.delayedCall(1800, () => this.message?.destroy())
  }

  private save(): void { if (this.state) saveGameState(this.state) }
}
