import Phaser from 'phaser'
import { ITEM_TYPE_BY_ID } from '../merge/catalog'
import { addItem, createItem, findFreeCells, moveOrMerge, BOARD_SIZE } from '../merge/board'
import { GENERATOR_CONFIG, rechargeGenerator, rollGeneratorDrop, spendCharge, timeToNextCharge } from '../generators/generators'
import { getMergeExperience, ORDER_CONFIG } from '../orders/catalog'
import { completeOrder, createInitialOrders, hasOrderItems, refillOrders } from '../orders/orders'
import { loadGameState, saveGameState } from '../save/saveService'
import type { GameState, Generator, Item, Order } from '../merge/types'

const C = {
  sea: 0x42b8d7, seaDeep: 0x2296bd, island: 0xf4d28d, islandEdge: 0xb77b45,
  panel: 0xfff1cf, panelShadow: 0x70472c, ink: '#57351f', muted: '#8b6846',
  green: 0x76bd4b, greenDark: 0x397d42, gold: 0xffc640, coral: 0xef7657,
  cell: 0x8bcf4e, cellStroke: 0x4e9a43, white: '#fffdf4',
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
    this.ordersY = 207
    const orderCardsHeight = Math.max(1, orderCount) * 52
    const boardTop = this.ordersY + 25 + orderCardsHeight + 34
    const maxCellByWidth = Math.floor((width - 34 - this.gap * 6) / 7)
    const maxCellByHeight = Math.floor((height - boardTop - 72 - this.gap * 6) / 7)
    this.cellSize = Math.max(24, Math.min(50, maxCellByWidth, maxCellByHeight))
    const boardWidth = this.cellSize * 7 + this.gap * 6
    this.boardX = Math.floor((width - boardWidth) / 2)
    this.boardY = boardTop

    this.drawHeader(width, panelW)
    this.drawGenerators(width, panelW)
    this.drawHowToPlay(width, panelW)
    this.drawOrders(width)
    this.drawBoard()
    this.drawBottomNav(width, height)
  }

  private drawBackdrop(width: number, height: number): void {
    const g = this.add.graphics()
    g.fillStyle(C.sea, 1)
    g.fillRect(0, 0, width, height)
    // Distant green islands and pale tropical clouds.
    g.fillStyle(0x1d8da8, 0.36)
    g.fillEllipse(width * 0.08, height * 0.20, width * 0.58, 76)
    g.fillEllipse(width * 0.92, height * 0.34, width * 0.62, 92)
    g.fillStyle(0x77c96e, 0.88)
    g.fillEllipse(width * 0.04, height * 0.205, width * 0.40, 43)
    g.fillEllipse(width * 0.98, height * 0.345, width * 0.46, 54)
    g.fillStyle(0xe4f8e9, 0.56)
    g.fillEllipse(width * 0.18, height * 0.10, 78, 20)
    g.fillEllipse(width * 0.25, height * 0.095, 56, 23)
    g.fillEllipse(width * 0.82, height * 0.16, 94, 24)
    g.fillEllipse(width * 0.90, height * 0.155, 56, 22)
    // Sunlit wave bands.
    for (let i = 0; i < 7; i++) {
      const y = height * 0.27 + i * 84
      g.lineStyle(2, i % 2 ? 0xd3f7e7 : 0x167fa6, 0.20)
      g.beginPath()
      g.moveTo(-20, y)
      g.lineTo(width * 0.22, y - 12)
      g.lineTo(width * 0.55, y + 8)
      g.lineTo(width + 20, y - 5)
      g.strokePath()
    }
    g.fillStyle(0xffffff, 0.34)
    for (let i = 0; i < 18; i++) {
      const x = ((i * 83 + 31) % Math.max(1, width))
      const y = 120 + ((i * 137) % Math.max(1, Math.floor(height * 0.72)))
      g.fillEllipse(x, y, 5 + (i % 3) * 2, 2)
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
    const titleX = (width - panelW) / 2
    this.card(titleX, 5, panelW, 42, 0x9c5b2f, 0x63391f, 14)
    this.hudObjects.push(this.add.rectangle(width / 2, 9, panelW - 20, 2, 0xd89a54, 0.8))
    this.text(width / 2, 10, 'АРХИПЕЛАГ ОТКРЫТИЙ', titleSize, '#fff1c8', true, 0.5)
    this.text(width / 2, 32, 'ВОССТАНАВЛИВАЙ ОСТРОВА', 8, '#f8dca8', true, 0.5)

    const y = 53
    this.card((width - panelW) / 2, y, panelW, 32, 0xfff8e6, 0xe6cf9c, 12)
    this.hudObjects.push(this.add.circle(width / 2 - panelW * 0.22, y + 17, 9, C.gold).setStrokeStyle(2, 0xe4a83b))
    this.text(width / 2 - panelW * 0.22 + 15, y + 8, this.state.wallet.coins.toLocaleString('ru-RU'), 14, '#805b25', true)
    this.hudObjects.push(this.add.star(width / 2 + panelW * 0.12, y + 17, 5, 5, 9, 0xf2c64f).setStrokeStyle(1, 0xd99e35))
    this.text(width / 2 + panelW * 0.12 + 13, y + 8, this.state.wallet.experience.toLocaleString('ru-RU'), 14, '#805b25', true)
  }

  private drawGenerators(width: number, panelW: number): void {
    const y = 94
    const gap = 10
    const w = (panelW - gap) / 2
    GENERATOR_CONFIG.forEach((cfg, i) => {
      const x = (width - panelW) / 2 + i * (w + gap)
      const g = this.getGenerator(cfg.id)
      this.card(x, y, w, 82, i === 0 ? 0xffedc4 : 0xffe2c9, i === 0 ? 0xd6a84f : 0xd89b67, 16)
      this.hudObjects.push(this.add.circle(x + 29, y + 31, 23, i === 0 ? 0xd9edb7 : 0xf7c2a6).setStrokeStyle(2, 0xffffff))
      if (i === 0) this.drawMiniChest(x + 29, y + 31)
      else this.drawMiniBush(x + 29, y + 31)
      const name = i === 0 ? 'Семенной сундук' : 'Плодовый куст'
      this.text(x + 58, y + 9, name, Math.min(12, w * 0.058), '#704327', true)
      this.text(x + 58, y + 28, g.charges + ' / ' + g.maxCharges + ' зарядов', 10, '#806246', true)
      const barX = x + 58
      const barY = y + 46
      const barW = Math.max(25, w - 64)
      this.hudObjects.push(this.add.rectangle(barX + barW / 2, barY, barW, 6, 0xe3d5b3).setOrigin(0.5))
      this.hudObjects.push(this.add.rectangle(barX + (barW * g.charges / g.maxCharges) / 2, barY,
        Math.max(2, barW * g.charges / g.maxCharges), 6, i === 0 ? 0x70b56e : 0xe99a60).setOrigin(0.5))
      const wait = timeToNextCharge(g)
      this.text(x + w / 2, y + 62, g.charges > 0 ? 'НАЖМИ — ПОЛУЧИ ПРЕДМЕТ' : 'ИДЁТ ПОДЗАРЯДКА', Math.min(8, w * 0.039), '#795a36', true, 0.5)
      const timerLabel = this.text(x + w / 2, y + 72, wait ? '+1 через ' + this.clock(wait) : 'заряды готовы', 8, '#94744e', false, 0.5)
      this.generatorTimerLabels.push({ id: cfg.id, label: timerLabel })
      const hit = this.add.rectangle(x + w / 2, y + 43, w, 82, 0xffffff, 0)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerdown', () => this.useGenerator(cfg.id))
      this.hudObjects.push(hit)
    })
  }

  private drawHowToPlay(width: number, panelW: number): void {
    const x = (width - panelW) / 2
    const y = 181
    this.card(x, y, panelW, 21, 0xffe7a9, 0xd7aa59, 10)
    this.text(width / 2, y + 5, '1. ПОЛУЧИ ПРЕДМЕТ   2. ОБЪЕДИНИ   3. СДАЙ ЗАКАЗ', Math.min(9, panelW * 0.024), '#79502b', true, 0.5)
  }

  private drawOrders(width: number): void {
    const headingY = this.ordersY
    this.text(16, headingY, 'ЗАКАЗЫ', 13, '#fff2d0', true)
    this.text(width - 16, headingY + 2, 'СОБЕРИ И ПОЛУЧИ НАГРАДУ', 8, '#fff0c8', true, 1)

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
    const y = this.ordersY + 22 + index * 52
    const x = 12
    const w = width - 24
    const ready = hasOrderItems(order, this.state.board.cells)
    const req = order.requirements[0]
    const def = ITEM_TYPE_BY_ID.get(req.itemTypeId)
    const count = this.state.board.cells.filter(item => item?.itemTypeId === req.itemTypeId).length
    this.card(x, y, w, 47, ready ? 0xffd77b : 0xfff4db, ready ? 0xe5a93e : 0xd7b87d, 13)

    if (def) {
      this.hudObjects.push(this.add.circle(x + 29, y + 23, 18, def.chain === 'flora' ? 0xd9edc9 : 0xf8d7c6))
      const icon = this.add.image(x + 29, y + 23, 'item_atlas', def.id).setDisplaySize(32, 32)
      this.hudObjects.push(icon)
    }

    this.text(x + 56, y + 4, def?.name ?? 'Предмет', 11, '#704327', true)
    this.text(x + 56, y + 19, Math.min(count, req.quantity) + ' / ' + req.quantity + ' предметов', 9, '#896c4c', true)
    this.text(x + 56, y + 32, '🪙 ' + order.coinReward + '   ⭐ ' + order.experienceReward, 9, '#a06b2c', true)

    const buttonX = x + w - 58
    const button = this.add.rectangle(buttonX, y + 23, 62, 29, ready ? 0x70b74d : 0xd9cfb8)
      .setStrokeStyle(1.5, ready ? 0x438e5c : 0xc9c4aa)
      .setInteractive({ useHandCursor: true })
    const label = this.text(buttonX, y + 17, ready ? 'СДАТЬ' : 'СОБИРАЙ',
      8, ready ? '#ffffff' : '#927c5d', true, 0.5)
    button.on('pointerdown', () => this.deliverOrder(order.id))
    const reject = this.add.text(x + w - 14, y + 2, '×', {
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
    island.fillStyle(0x98633c, 1)
    island.fillRoundedRect(this.boardX - 10, this.boardY - 10, boardWidth + 20, boardHeight + 20, 24)
    island.fillStyle(0xe9bd75, 1)
    island.fillRoundedRect(this.boardX - 8, this.boardY - 12, boardWidth + 16, boardHeight + 16, 23)
    island.fillStyle(0x6da948, 1)
    island.fillRoundedRect(this.boardX - 3, this.boardY - 7, boardWidth + 6, boardHeight + 6, 19)
    island.lineStyle(2, 0xffe8b8, 0.95)
    island.strokeRoundedRect(this.boardX - 8, this.boardY - 12, boardWidth + 16, boardHeight + 16, 23)
    island.lineStyle(1, 0x6da967, 0.25)
    for (let i = 0; i < 7; i++) {
      const dx = this.boardX + 8 + i * (boardWidth - 16) / 6
      island.beginPath()
      island.moveTo(dx, this.boardY - 4)
      island.lineTo(dx + 5, this.boardY + 3)
      island.strokePath()
    }
    this.boardObjects.push(island)

    const boardTitle = this.add.text(this.scale.width / 2, this.boardY - 29, 'ТВОЯ ПОЛЯНА', {
      fontFamily: 'Trebuchet MS, Arial, sans-serif', fontSize: '13px',
      color: '#fff5d5', fontStyle: 'bold', stroke: '#4d7c3d', strokeThickness: 3,
    }).setOrigin(0.5)
    this.boardObjects.push(boardTitle)

    const tiles = this.add.graphics()
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        const px = this.boardX + x * (this.cellSize + this.gap)
        const py = this.boardY + y * (this.cellSize + this.gap)
        tiles.fillStyle((x + y) % 2 === 0 ? 0x9cdb5c : 0x8dce4e, 1)
        tiles.fillRoundedRect(px, py + 1, this.cellSize, this.cellSize, 9)
        tiles.lineStyle(2, 0x5b9c3d, 0.95)
        tiles.strokeRoundedRect(px, py + 1, this.cellSize, this.cellSize, 9)
        tiles.lineStyle(1, 0xe9ffc1, 0.48)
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

  private drawMiniChest(x: number, y: number): void {
    const g = this.add.graphics()
    g.fillStyle(0x80502b, 1); g.fillRoundedRect(x - 16, y - 5, 32, 22, 5)
    g.fillStyle(0xc9893e, 1); g.fillRoundedRect(x - 16, y - 11, 32, 17, 7)
    g.lineStyle(2, 0xf5c96b, 1); g.strokeRoundedRect(x - 16, y - 11, 32, 17, 7)
    g.fillStyle(0x6b4928, 1); g.fillRoundedRect(x - 3, y - 3, 6, 11, 2)
    g.fillStyle(0xffdf82, 1); g.fillCircle(x, y + 1, 2)
    this.hudObjects.push(g)
  }

  private drawMiniBush(x: number, y: number): void {
    const g = this.add.graphics()
    g.fillStyle(0x6c9d42, 1); g.fillRoundedRect(x - 3, y + 2, 6, 15, 2)
    g.fillStyle(0x39864a, 1); g.fillCircle(x - 10, y - 2, 11); g.fillCircle(x + 2, y - 8, 13); g.fillCircle(x + 12, y + 1, 10)
    g.fillStyle(0x72bd4e, 1); g.fillCircle(x - 12, y - 5, 5); g.fillCircle(x + 1, y - 12, 6); g.fillCircle(x + 11, y - 3, 5)
    g.fillStyle(0xe94e54, 1); g.fillCircle(x - 8, y + 1, 3); g.fillCircle(x + 8, y - 5, 3); g.fillCircle(x + 2, y + 5, 3)
    this.hudObjects.push(g)
  }

  private drawBottomNav(width: number, height: number): void {
    const items = [{ icon: '🏝️', label: 'ОСТРОВ' }, { icon: '📖', label: 'АЛЬБОМ' }, { icon: '🧭', label: 'КАРТА' }, { icon: '🏆', label: 'ЦЕЛИ' }]
    const y = height - 49
    const w = Math.min(width - 22, 360)
    const left = (width - w) / 2
    this.card(left, y, w, 43, 0x9b5b30, 0x63391f, 14)
    items.forEach((item, i) => {
      const cx = left + (i + 0.5) * w / items.length
      this.hudObjects.push(this.add.text(cx, y + 3, item.icon, { fontSize: '18px' }).setOrigin(0.5, 0))
      this.text(cx, y + 26, item.label, 7, '#fff0c8', true, 0.5)
    })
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
    this.drawBottomNav(this.scale.width, this.scale.height)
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
