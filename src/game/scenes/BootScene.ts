import Phaser from 'phaser'

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene')
  }

  create(): void {
    const { width, height } = this.scale

    this.add
      .text(width / 2, height / 2 - 36, 'Архипелаг открытий', {
        fontFamily: 'Georgia, serif',
        fontSize: '38px',
        color: '#f4e7c5',
      })
      .setOrigin(0.5)

    this.add
      .text(width / 2, height / 2 + 20, 'Игровой прототип готовится к созданию', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '17px',
        color: '#c4d8c8',
      })
      .setOrigin(0.5)

    this.add
      .text(width / 2, height - 34, 'GDD 0.2 · технический каркас', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '12px',
        color: '#8fae9c',
      })
      .setOrigin(0.5)
  }
}
