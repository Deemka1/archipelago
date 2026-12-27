import Phaser from 'phaser'
import {ITEM_TYPE_BY_ID} from '../merge/catalog'
import {addItem,createItem,findFreeCells,moveOrMerge,BOARD_SIZE} from '../merge/board'
import {GENERATOR_CONFIG,rechargeGenerator,rollGeneratorDrop,spendCharge,timeToNextCharge} from '../generators/generators'
import {loadGameState,saveGameState} from '../save/saveService'
import type {GameState,Generator,Item} from '../merge/types'
const C={bg:0x102a2a,panel:0x183a37,cell:0x23443e,stroke:0x42675a,text:'#f4e7c5',muted:'#a9c5b3'}
export class BootScene extends Phaser.Scene{
 private state!:GameState;private cellSize=48;private gap=5;private boardX=0;private boardY=0
 private boardObjects:Phaser.GameObjects.GameObject[]=[];private hudObjects:Phaser.GameObjects.GameObject[]=[]
 private message?:Phaser.GameObjects.Text
 private dragging?:{from:{x:number;y:number};view:Phaser.GameObjects.Container}
 constructor(){super('BootScene')}
 create():void{
  this.state=loadGameState();this.cameras.main.setBackgroundColor(C.bg)
  this.scale.on('resize',this.layout,this);this.input.on('dragstart',this.onDragStart,this);this.input.on('drag',this.onDrag,this);this.input.on('dragend',this.onDragEnd,this)
  this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{this.scale.off('resize',this.layout,this);this.save()})
  this.layout();this.time.addEvent({delay:1000,loop:true,callback:this.tick,callbackScope:this})
  this.game.events.on('hidden',this.save,this);this.game.events.on('blur',this.save,this)
 }
 private layout():void{
  const {width,height}=this.scale;this.children.removeAll(true);this.boardObjects=[];this.hudObjects=[]
  const top=Math.min(150,Math.max(112,height*.22)),available=Math.min(width-28,height-top-24)
  this.cellSize=Math.max(30,Math.floor((available-this.gap*6)/7))
  const boardWidth=this.cellSize*7+this.gap*6;this.boardX=Math.floor((width-boardWidth)/2);this.boardY=Math.max(top,Math.floor((height-boardWidth+top)/2))
  this.drawHud(width);this.drawBoard()
 }
 private drawHud(width:number):void{
  const title=this.add.text(width/2,10,'АРХИПЕЛАГ ОТКРЫТИЙ',{fontFamily:'Arial',fontSize:Math.min(22,Math.max(15,width*.045))+'px',color:C.text,fontStyle:'bold'}).setOrigin(.5,0);this.hudObjects.push(title)
  const panelW=Math.min(width-24,440),gap=10,bw=(panelW-gap)/2,px=(width-panelW)/2
  GENERATOR_CONFIG.forEach((cfg,i)=>{
   const g=this.getGenerator(cfg.id),x=px+i*(bw+gap),bg=this.add.rectangle(x+bw/2,75,bw,54,C.panel).setStrokeStyle(1,0x52796b).setInteractive({useHandCursor:true})
   const name=cfg.id==='seed_chest'?'🌱 Семенной сундук':'🍓 Плодовый куст'
   const t=this.add.text(x+bw/2,63,name,{fontFamily:'Arial',fontSize:Math.min(14,bw*.065)+'px',color:C.text,fontStyle:'bold'}).setOrigin(.5)
   const status=this.add.text(x+bw/2,87,this.status(g),{fontFamily:'Arial',fontSize:'11px',color:C.muted}).setOrigin(.5)
   bg.on('pointerdown',()=>this.useGenerator(cfg.id));this.hudObjects.push(bg,t,status)
  })
  const hint=this.add.text(width/2,112,'Перетащи одинаковые предметы друг на друга — они объединятся',{fontFamily:'Arial',fontSize:Math.min(12,width*.032)+'px',color:C.muted,align:'center',wordWrap:{width:width-24}}).setOrigin(.5,0);this.hudObjects.push(hint)
 }
 private drawBoard():void{
  for(let y=0;y<BOARD_SIZE;y++)for(let x=0;x<BOARD_SIZE;x++){
   const px=this.boardX+x*(this.cellSize+this.gap),py=this.boardY+y*(this.cellSize+this.gap)
   const bg=this.add.rectangle(px,py,this.cellSize,this.cellSize,C.cell).setOrigin(0).setStrokeStyle(1,C.stroke);this.boardObjects.push(bg)
   const item=this.state.board.cells[y*BOARD_SIZE+x];if(item)this.drawItem(item,px,py)
  }
 }
 private drawItem(item:Item,px:number,py:number):void{
  const def=ITEM_TYPE_BY_ID.get(item.itemTypeId);if(!def)return
  const color=Phaser.Display.Color.HexStringToColor(def.imagePath).color,size=this.cellSize-8
  const c=this.add.container(px+this.cellSize/2,py+this.cellSize/2)
  c.add([this.add.rectangle(0,0,size,size,color).setStrokeStyle(2,0xffffff,.35),this.add.text(0,-2,String(def.level),{fontFamily:'Arial',fontSize:Math.max(15,this.cellSize*.36)+'px',color:'#fff',fontStyle:'bold'}).setOrigin(.5),this.add.text(0,this.cellSize*.22,def.chain==='flora'?'🌿':'🍒',{fontSize:Math.max(10,this.cellSize*.18)+'px'}).setOrigin(.5)])
  c.setSize(size,size).setInteractive({draggable:true,useHandCursor:true});this.input.setDraggable(c)
  c.setData('itemId',item.id);c.setData('fromX',item.position?.x??0);c.setData('fromY',item.position?.y??0);this.boardObjects.push(c)
 }
 private onDragStart(_p:Phaser.Input.Pointer,obj:Phaser.GameObjects.GameObject):void{
  if(!(obj instanceof Phaser.GameObjects.Container))return
  const id=obj.getData('itemId') as string,item=this.state.board.cells.find(v=>v?.id===id)
  if(!item?.position)return
  this.dragging={from:{...item.position},view:obj};obj.setDepth(100).setScale(1.08)
 }
 private onDrag(_p:Phaser.Input.Pointer,obj:Phaser.GameObjects.GameObject,x:number,y:number):void{if(this.dragging?.view===obj&&obj instanceof Phaser.GameObjects.Container)obj.setPosition(x,y)}
 private onDragEnd(pointer:Phaser.Input.Pointer,obj:Phaser.GameObjects.GameObject):void{
  if(!this.dragging||this.dragging.view!==obj)return
  const from=this.dragging.from;this.dragging=undefined;const step=this.cellSize+this.gap
  const x=Math.floor((pointer.x-this.boardX)/step),y=Math.floor((pointer.y-this.boardY)/step)
  const valid=x>=0&&y>=0&&x<BOARD_SIZE&&y<BOARD_SIZE,result=valid?moveOrMerge(this.state.board,from,{x,y}):'blocked'
  if(result==='merged')this.showMessage('Объединение! Новый уровень')
  else if(result==='blocked')this.showMessage('Перемещение невозможно')
  this.save();obj.destroy();this.refreshBoard()
 }
 private useGenerator(id:string):void{
  const now=Date.now(),g=rechargeGenerator(this.getGenerator(id),now),free=findFreeCells(this.state.board)
  if(!free.length){this.showMessage('Поле заполнено');return}
  if(!g.charges){this.showMessage('Генератор перезаряжается');this.setGenerator(g);this.refreshHud();return}
  const next=spendCharge(g,now);if(!next)return
  const cfg=GENERATOR_CONFIG.find(v=>v.id===id);if(!cfg)return
  const drop=rollGeneratorDrop(cfg.type),cell=free[Math.floor(Math.random()*free.length)]
  addItem(this.state.board,createItem(drop.chain,drop.level,cell.x,cell.y),cell.x,cell.y)
  this.setGenerator(next);this.save();this.refreshBoard();this.refreshHud()
 }
 private tick():void{
  const now=Date.now();let changed=false
  this.state.generators=this.state.generators.map(g=>{const next=rechargeGenerator(g,now);if(next.charges!==g.charges)changed=true;return next})
  if(changed)this.save()
  this.refreshHud()
 }
 private getGenerator(id:string):Generator{const g=this.state.generators.find(v=>v.id===id);if(!g)throw new Error('Generator missing');return g}
 private setGenerator(next:Generator):void{this.state.generators=this.state.generators.map(g=>g.id===next.id?next:g)}
 private status(g:Generator):string{const ms=timeToNextCharge(g);return `Заряды: ${g.charges}/${g.maxCharges}${ms? ' · +1 через '+this.clock(ms):' · готов'}`}
 private clock(ms:number):string{const s=Math.ceil(ms/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`}
 private refreshHud():void{this.hudObjects.forEach(o=>o.destroy());this.hudObjects=[];this.drawHud(this.scale.width)}
 private refreshBoard():void{this.boardObjects.forEach(o=>o.destroy());this.boardObjects=[];this.drawBoard()}
 private showMessage(text:string):void{this.message?.destroy();this.message=this.add.text(this.scale.width/2,this.boardY-8,text,{fontFamily:'Arial',fontSize:'13px',color:'#ffe6a8',backgroundColor:'#183a37',padding:{x:10,y:6}}).setOrigin(.5,1).setDepth(200);this.time.delayedCall(1800,()=>this.message?.destroy())}
 private save():void{if(this.state)saveGameState(this.state)}
}
