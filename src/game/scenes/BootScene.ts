import Phaser from 'phaser'
import { ITEM_TYPE_BY_ID } from '../merge/catalog'
import { addItem, createItem, findFreeCells, moveOrMerge, BOARD_SIZE } from '../merge/board'
import { GENERATOR_CONFIG, rechargeGenerator, rollGeneratorDrop, spendCharge, timeToNextCharge } from '../generators/generators'
import { getMergeExperience, ORDER_CONFIG } from '../orders/catalog'
import { completeOrder, createInitialOrders, hasOrderItems, refillOrders } from '../orders/orders'
import { loadGameState, saveGameState } from '../save/saveService'
import type { GameState, Generator, Item, Order } from '../merge/types'

const C = {
  sea: 0x78c9bd, seaDeep: 0x5bb4a8, island: 0xf2d69a, islandEdge: 0xd7b477,
  panel: 0xfff5dc, panelShadow: 0x327c70, ink: '#24534b', muted: '#66877a',
  green: 0x5aab70, greenDark: 0x347d58, gold: 0xf3bd4d, coral: 0xe87860,
  cell: 0xf9e8bd, cellStroke: 0xd4bd86, white: '#fffdf4',
}

export class BootScene extends Phaser.Scene {
  private state!: GameState
  private cellSize = 42
  private gap = 4
  private boardX = 0
  private boardY = 0
  private ordersY = 0
  private boardObjects: Phaser.GameObjects.GameObject[] = []
  private hudObjects: Phaser.GameObjects.GameObject[] = []
  private generatorTimerLabels: Array<{ id: string; label: Phaser.GameObjects.Text }> = []
  private message?: Phaser.GameObjects.Text
  private dragging?: { from: { x: number; y: number }; view: Phaser.GameObjects.Container }

  constructor() { super('BootScene') }

  preload(): void {
    this.load.svg('item_atlas', 'items/item_atlas.svg', { width: 384, height: 384 })
  }

  create(): void {
    const atlas = this.textures.get('item_atlas')
    for (let level = 1; level <= 8; level++) {
      atlas.add('flora_' + level, 0, ((level - 1) % 4) * 96, Math.floor((level - 1) / 4) * 96, 96, 96)
      atlas.add('fruit_' + level, 0, ((level - 1) % 4) * 96, (Math.floor((level - 1) / 4) + 2) * 96, 96, 96)
    }
    this.state = loadGameState()
    this.cameras.main.setBackgroundColor(C.sea)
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
    const width = this.scale.width
    const height = this.scale.height
    this.children.removeAll(true)
    this.boardObjects = []
    this.hudObjects = []
    this.generatorTimerLabels = []
    this.message = undefined

    this.drawBackdrop(width, height)

    const panelW = Math.min(width - 24, 460)
    const orderCount = Math.min(this.state.orders.length, ORDER_CONFIG.maxActiveOrders)
    this.ordersY = 244
    const orderCardsHeight = Math.max(1, orderCount) * 58
    const boardTop = this.ordersY + 34 + orderCardsHeight + 48
    const maxCellByWidth = Math.floor((width - 34 - this.gap * 6) / 7)
    const maxCellByHeight = Math.floor((height - boardTop - 24 - this.gap * 6) / 7)
    this.cellSize = Math.max(24, Math.min(50, maxCellByWidth, maxCellByHeight))
    const boardWidth = this.cellSize * 7 + this.gap * 6
    this.boardX = Math.floor((width - boardWidth) / 2)
    this.boardY = boardTop

    this.drawHeader(width, panelW)
    this.drawGenerators(width, panelW)
    this.drawHowToPlay(width, panelW)
    this.drawOrders(width)
    this.drawBoard()
  }

  private drawBackdrop(width: number, height: number): void {
    const g = this.add.graphics()
    g.fillStyle(C.sea, 1)
    g.fillRect(0, 0, width, height)
    g.fillStyle(0x4ca99f, 0.24)
    g.fillEllipse(width * 0.08, height * 0.42, width * 0.62, height * 0.22)
    g.fillEllipse(width * 0.93, height * 0.68, width * 0.72, height * 0.26)
    g.fillStyle(0xa6e0c6, 0.13)
    g.fillEllipse(width * 0.78, height * 0.18, width * 0.46, height * 0.11)
    g.fillEllipse(width * 0.2, height * 0.83, width * 0.55, height * 0.1)
    g.lineStyle(2, 0xd4f2dc, 0.18)
    for (let i = 0; i < 5; i++) {
      const y = 95 + i * 118
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(width * 0.24, y - 10)
      g.lineTo(width * 0.55, y + 5)
      g.lineTo(width, y - 7)
      g.strokePath()
    }
    g.fillStyle(0xffffff, 0.2)
    for (let i = 0; i < 13; i++) {
      const x = ((i * 83 + 31) % Math.max(1, width))
      const y = 115 + ((i * 137) % Math.max(1, Math.floor(height * 0.72)))
      g.fillCircle(x, y, 1.5 + (i % 3))
    }
  }

  private card(x: number, y: number, w: number, h: number, fill: number, stroke: number, radius = 15): Phaser.GameObjects.Graphics {
    const g = this.add.graphics()
    g.fillStyle(C.panelShadow, 0.16)
    g.fillRoundedRect(x + 1, y + 4, w, h, radius)
    g.fillStyle(fill, 1)
    g.fillRoundedRect(x, y, w, h, radius)
    g.lineStyle(1.5, stroke, 0.9)
    g.strokeRoundedRect(x, y, w, h, radius)
    this.hudObjects.push(g)
    return g
  }

  private text(x: number, y: number, value: string, size: number, color: string, bold = false, originX = 0): Phaser.GameObjects.Text {
    const t = this.add.text(x, y, value, {
      fontFamily: 'Trebuchet MS, Arial, sans-serif',
      fontSize: size + 'px',
      color,
      fontStyle: bold ? 'bold' : 'normal',
      resolution: 2,
    }).setOrigin(originX, 0)
    this.hudObjects.push(t)
    return t
  }

  private drawHeader(width: number, panelW: number): void {
    const titleSize = Math.min(23, Math.max(18, width * 0.052))
    this.text(width / 2, 8, 'АРХИПЕЛАГ ОТКРЫТИЙ', titleSize, '#164f49', true, 0.5)
    this.text(width / 2, 34, 'ВОССТАНАВЛИВАЙ ОСТРОВА · СОБИРАЙ', 9, '#347b70', true, 0.5)

    const y = 54
    this.card((width - panelW) / 2, y, panelW, 34, 0xfff8e6, 0xe6cf9c, 12)
    this.hudObjects.push(this.add.circle(width / 2 - panelW * 0.22, y + 17, 9, C.gold).setStrokeStyle(2, 0xe4a83b))
    this.text(width / 2 - panelW * 0.22 + 15, y + 8, this.state.wallet.coins.toLocaleString('ru-RU'), 14, '#805b25', true)
    this.hudObjects.push(this.add.star(width / 2 + panelW * 0.12, y + 17, 5, 5, 9, 0xf2c64f).setStrokeStyle(1, 0xd99e35))
    this.text(width / 2 + panelW * 0.12 + 13, y + 8, this.state.wallet.experience.toLocaleString('ru-RU'), 14, '#805b25', true)
  }

  private drawGenerators(width: number, panelW: number): void {
    const y = 98
    const gap = 10
    const w = (panelW - gap) / 2
    GENERATOR_CONFIG.forEach((cfg, i) => {
      const x = (width - panelW) / 2 + i * (w + gap)
      const g = this.getGenerator(cfg.id)
      this.card(x, y, w, 86, i === 0 ? 0xfff1d2 : 0xffe9d7, i === 0 ? 0xd8bd79 : 0xe1b18a, 16)
      this.hudObjects.push(this.add.circle(x + 29, y + 31, 22, i === 0 ? 0xd9edb7 : 0xf7c2a6).setStrokeStyle(2, 0xffffff))
      const icon = this.add.image(x + 29, y + 31, 'item_atlas', i === 0 ? 'flora_2' : 'fruit_3')
        .setDisplaySize(38, 38)
      this.hudObjects.push(icon)
      const name = i === 0 ? 'Семенной сундук' : 'Плодовый куст'
      this.text(x + 58, y + 11, name, Math.min(12, w * 0.058), '#315d4d', true)
      this.text(x + 58, y + 30, g.charges + ' из ' + g.maxCharges + ' зарядов', 10, '#63816d', true)
      const barX = x + 58
      const barY = y + 48
      const barW = Math.max(25, w - 64)
      this.hudObjects.push(this.add.rectangle(barX + barW / 2, barY, barW, 6, 0xe3d5b3).setOrigin(0.5))
      this.hudObjects.push(this.add.rectangle(barX + (barW * g.charges / g.maxCharges) / 2, barY,
        Math.max(2, barW * g.charges / g.maxCharges), 6, i === 0 ? 0x70b56e : 0xe99a60).setOrigin(0.5))
      const wait = timeToNextCharge(g)
      const actionLabel = g.charges > 0 ? 'КОСНИСЬ, ЧТОБЫ СОЗДАТЬ' : 'ЗАРЯД ВОССТАНАВЛИВАЕТСЯ'
      this.text(x + w / 2, y + 66, g.charges > 0 ? 'НАЖМИ, ЧТОБЫ ПОЛУЧИТЬ ПРЕДМЕТ' : 'ИДЁТ ПОДЗАРЯДКА', Math.min(8, w * 0.039), '#6e8068', true, 0.5)
      const timerLabel = this.text(x + w / 2, y + 76, wait ? '+1 через ' + this.clock(wait) : 'все заряды готовы', 8, '#8a8064', false, 0.5)
      this.generatorTimerLabels.push({ id: cfg.id, label: timerLabel })
      const hit = this.add.rectangle(x + w / 2, y + 43, w, 82, 0xffffff, 0)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerdown', () => this.useGenerator(cfg.id))
      this.hudObjects.push(hit)
    })
  }

  private drawHowToPlay(width: number, panelW: number): void {
    const x = (width - panelW) / 2
    const y = 194
    this.card(x, y, panelW, 42, 0xe5f3d4, 0xb7d39a, 13)
    this.text(x + 12, y + 6, 'ТВОЯ ЗАДАЧА', 9, '#4d8052', true)
    this.text(x + 12, y + 20, 'Нажми генератор → соедини 2 одинаковых → выполни заказ', Math.min(10, panelW * 0.025), '#315d4d', true)
  }

  private drawOrders(width: number): void {
    const headingY = this.ordersY
    this.text(16, headingY, 'ЗАКАЗЫ', 13, '#245b50', true)
    this.text(width - 16, headingY + 2, 'Собирай предметы — получай монеты', 9, '#397d70', false, 1)

    if (!this.state.orders.length) {
      this.card(12, headingY + 24, width - 24, 54, 0xfff5dc, 0xe4cf9f, 13)
      this.text(24, headingY + 34, 'Создай предметы и объедини две одинаковые вещи.', 10, '#597769')
      this.text(24, headingY + 50, 'Заказы появятся после первых объединений.', 9, '#8a805e')
      return
    }

    this.state.orders.slice(0, ORDER_CONFIG.maxActiveOrders).forEach((order, index) => {
      this.drawOrder(order, index, width)
    })
  }

  private drawOrder(order: Order, index: number, width: number): void {
    const y = this.ordersY + 24 + index * 58
    const x = 12
    const w = width - 24
    const ready = hasOrderItems(order, this.state.board.cells)
    const req = order.requirements[0]
    const def = ITEM_TYPE_BY_ID.get(req.itemTypeId)
    const count = this.state.board.cells.filter(item => item?.itemTypeId === req.itemTypeId).length
    this.card(x, y, w, 52, ready ? 0xffedc2 : 0xfff9eb, ready ? 0xc5ad68 : 0xe5d6b7, 14)

    if (def) {
      this.hudObjects.push(this.add.circle(x + 29, y + 26, 19, def.chain === 'flora' ? 0xd9edc9 : 0xf8d7c6))
      const icon = this.add.image(x + 29, y + 26, 'item_atlas', def.id).setDisplaySize(34, 34)
      this.hudObjects.push(icon)
    }

    this.text(x + 56, y + 6, def?.name ?? 'Предмет', 11, '#31594c', true)
    this.text(x + 56, y + 23, 'Собрано: ' + Math.min(count, req.quantity) + ' / ' + req.quantity, 9, '#6d806c', true)
    this.text(x + 56, y + 37, '🪙 ' + order.coinReward + '   ⭐ ' + order.experienceReward, 9, '#9a763c', true)

    const buttonX = x + w - 58
    const button = this.add.rectangle(buttonX, y + 26, 62, 32, ready ? 0x5baf72 : 0xe2dfc9)
      .setStrokeStyle(1.5, ready ? 0x438e5c : 0xc9c4aa)
      .setInteractive({ useHandCursor: true })
    const label = this.text(buttonX, y + 20, ready ? 'СДАТЬ' : 'В РАБОТЕ',
      8, ready ? '#ffffff' : '#829080', true, 0.5)
    button.on('pointerdown', () => this.deliverOrder(order.id))
    const reject = this.add.text(x + w - 14, y + 4, '×', {
      fontFamily: 'Arial', fontSize: '13px', color: '#b76f5a',
      backgroundColor: '#f5e1d3', padding: { x: 3, y: 1 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true })
    reject.on('pointerdown', () => this.rejectOrder(order.id))
    this.hudObjects.push(button, label, reject)
  }

  private drawBoard(): void {
    const boardWidth = this.cellSize * 7 + this.gap * 6
    const boardHeight = boardWidth
    const shadow = this.add.ellipse(this.boardX + boardWidth / 2, this.boardY + boardHeight - 1,
      boardWidth + 26, 22, 0x286f65, 0.22)
    this.boardObjects.push(shadow)

    const island = this.add.graphics()
    island.fillStyle(C.islandEdge, 1)
    island.fillRoundedRect(this.boardX - 10, this.boardY - 10, boardWidth + 20, boardHeight + 20, 22)
    island.fillStyle(0xe8c982, 1)
    island.fillRoundedRect(this.boardX - 8, this.boardY - 12, boardWidth + 16, boardHeight + 16, 22)
    island.fillStyle(0x9bd17c, 1)
    island.fillRoundedRect(this.boardX - 3, this.boardY - 7, boardWidth + 6, boardHeight + 6, 18)
    island.lineStyle(2, 0xffe8b8, 0.95)
    island.strokeRoundedRect(this.boardX - 8, this.boardY - 12, boardWidth + 16, boardHeight + 16, 22)
    island.lineStyle(1, 0x6da967, 0.25)
    for (let i = 0; i < 7; i++) {
      const dx = this.boardX + 8 + i * (boardWidth - 16) / 6
      island.beginPath()
      island.moveTo(dx, this.boardY - 4)
      island.lineTo(dx + 5, this.boardY + 3)
      island.strokePath()
    }
    this.boardObjects.push(island)

    const boardTitle = this.add.text(this.scale.width / 2, this.boardY - 31, 'ТВОЯ ПОЛЯНА', {
      fontFamily: 'Trebuchet MS, Arial, sans-serif', fontSize: '13px',
      color: '#1e6257', fontStyle: 'bold',
    }).setOrigin(0.5)
    this.boardObjects.push(boardTitle)

    const tiles = this.add.graphics()
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        const px = this.boardX + x * (this.cellSize + this.gap)
        const py = this.boardY + y * (this.cellSize + this.gap)
        tiles.fillStyle((x + y) % 2 === 0 ? 0xeaf4c9 : 0xe2efc1, 1)
        tiles.fillRoundedRect(px, py + 1, this.cellSize, this.cellSize, 9)
        tiles.lineStyle(1.4, 0xaac780, 0.95)
        tiles.strokeRoundedRect(px, py + 1, this.cellSize, this.cellSize, 9)
        tiles.lineStyle(1, 0xffffff, 0.55)
        tiles.beginPath()
        tiles.moveTo(px + 7, py + 4)
        tiles.lineTo(px + this.cellSize - 7, py + 4)
        tiles.strokePath()
        const item = this.state.board.cells[y * BOARD_SIZE + x]
        if (item) this.drawItem(item, px, py)
      }
    }
    this.boardObjects.push(tiles)

  }

  private drawItem(item: Item, px: number, py: number): void {
    const def = ITEM_TYPE_BY_ID.get(item.itemTypeId)
    if (!def) return
    const size = Math.floor(this.cellSize * 0.88)
    const c = this.add.container(px + this.cellSize / 2, py + this.cellSize / 2)
    const icon = this.add.image(0, -1, 'item_atlas', def.id).setDisplaySize(size, size)
    const badge = this.add.circle(size * 0.34, size * 0.34, Math.max(5, size * 0.105), 0x397d5c)
      .setStrokeStyle(1, 0xfff1c7)
    const level = this.add.text(size * 0.34, size * 0.34, String(def.level), {
      fontFamily: 'Arial', fontSize: Math.max(7, Math.floor(size * 0.13)) + 'px',
      color: '#ffffff', fontStyle: 'bold',
    }).setOrigin(0.5)
    c.add([icon, badge, level])
    c.setSize(this.cellSize * 0.9, this.cellSize * 0.9)
      .setInteractive({ draggable: true, useHandCursor: true })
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
    obj.setDepth(100).setScale(1.1)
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
          this.showMessage('Объединение! +' + bonus + ' опыта')
        } else this.showMessage('Отлично! Новый уровень')
      }
      this.ensureOrders()
    } else if (result === 'blocked') this.showMessage('Сюда нельзя — попробуй пустую клетку или такой же предмет')
    this.save()
    obj.destroy()
    this.refreshBoard()
    this.refreshHud()
  }

  private useGenerator(id: string): void {
    const now = Date.now()
    const g = rechargeGenerator(this.getGenerator(id), now)
    const free = findFreeCells(this.state.board)
    if (!free.length) { this.showMessage('Остров заполнен — объедини несколько предметов'); return }
    if (!g.charges) {
      this.showMessage('Генератор заряжается. Скоро будет новый предмет!')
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
    this.state.unlockedItemTypeIds = [...new Set([...this.state.unlockedItemTypeIds, drop.chain + '_' + drop.level])]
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
    if (!result) { this.showMessage('Собери нужные предметы — тогда заказ можно будет сдать'); return }
    this.state.board.cells = result.items
    this.state.wallet.coins += result.coins
    this.state.wallet.experience += result.experience
    this.state.orders = refillOrders(this.state.orders.filter(value => value.id !== id), this.state.unlockedItemTypeIds)
    this.showMessage('Заказ выполнен! +' + result.coins + ' монет · +' + result.experience + ' опыта')
    this.save()
    this.refreshBoard()
    this.refreshHud()
  }

  private rejectOrder(id: string): void {
    const now = Date.now()
    if (now - this.state.lastOrderRefreshAt < ORDER_CONFIG.rejectCooldownMs) {
      const remaining = Math.ceil((ORDER_CONFIG.rejectCooldownMs - (now - this.state.lastOrderRefreshAt)) / 1000)
      this.showMessage('Новый заказ можно взять через ' + remaining + ' сек.')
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
    if (changed) {
      this.save()
      this.refreshHud()
      return
    }
    this.generatorTimerLabels.forEach(({ id, label }) => {
      const generator = this.getGenerator(id)
      const wait = timeToNextCharge(generator, now)
      label.setText(wait ? 'ещё ' + this.clock(wait) : 'запас готов')
    })
  }

  private getGenerator(id: string): Generator {
    const g = this.state.generators.find(v => v.id === id)
    if (!g) throw new Error('Generator missing')
    return g
  }

  private setGenerator(next: Generator): void {
    this.state.generators = this.state.generators.map(g => g.id === next.id ? next : g)
  }

  private clock(ms: number): string {
    const s = Math.ceil(ms / 1000)
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
  }

  private refreshHud(): void {
    this.hudObjects.forEach(o => o.destroy())
    this.hudObjects = []
    this.generatorTimerLabels = []
    const panelW = Math.min(this.scale.width - 24, 460)
    this.drawHeader(this.scale.width, panelW)
    this.drawGenerators(this.scale.width, panelW)
    this.drawHowToPlay(this.scale.width, panelW)
    this.drawOrders(this.scale.width)
  }

  private refreshBoard(): void {
    this.boardObjects.forEach(o => o.destroy())
    this.boardObjects = []
    this.drawBoard()
  }

  private showMessage(value: string): void {
    this.message?.destroy()
    this.message = this.add.text(this.scale.width / 2, this.boardY - 19, value, {
      fontFamily: 'Trebuchet MS, Arial, sans-serif', fontSize: '11px',
      color: '#ffffff', backgroundColor: '#276d62',
      padding: { x: 12, y: 7 }, fontStyle: 'bold',
    }).setOrigin(0.5, 1).setDepth(200)
    this.time.delayedCall(1900, () => this.message?.destroy())
  }

  private save(): void { if (this.state) saveGameState(this.state) }
}
