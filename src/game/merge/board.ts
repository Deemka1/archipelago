import { ITEM_TYPE_BY_ID } from './catalog'
import type { BoardState, Item, ItemChain } from './types'
export const BOARD_SIZE = 7
export function createBoard(): BoardState { return {width:7,height:7,cells:Array(49).fill(null)} }
export function findFreeCells(board:BoardState):Array<{x:number;y:number}> {
  return board.cells.flatMap((item,i)=>item?[]:[{x:i%board.width,y:Math.floor(i/board.width)}])
}
export function createItem(chain:ItemChain,level:number,x:number,y:number):Item {
  const itemTypeId=`${chain}_${level}`; if(!ITEM_TYPE_BY_ID.has(itemTypeId)) throw new Error('Unknown item type')
  return {id:crypto.randomUUID(),itemTypeId,position:{x,y}}
}
export function addItem(board:BoardState,item:Item,x:number,y:number):boolean {
  if(x<0||y<0||x>=board.width||y>=board.height) return false
  const i=y*board.width+x; if(board.cells[i]) return false
  board.cells[i]={...item,position:{x,y}}; return true
}
export function moveOrMerge(board:BoardState,from:{x:number;y:number},to:{x:number;y:number}):'moved'|'merged'|'blocked'|'same' {
  if(from.x===to.x&&from.y===to.y) return 'same'
  const a=from.y*board.width+from.x,b=to.y*board.width+to.x
  const source=board.cells[a]; if(!source||to.x<0||to.y<0||to.x>=board.width||to.y>=board.height) return 'blocked'
  const target=board.cells[b]
  if(!target){board.cells[b]={...source,position:{...to}};board.cells[a]=null;return 'moved'}
  if(source.itemTypeId!==target.itemTypeId) return 'blocked'
  const def=ITEM_TYPE_BY_ID.get(source.itemTypeId); if(!def||def.level>=8) return 'blocked'
  board.cells[b]={id:target.id,itemTypeId:`${def.chain}_${def.level+1}`,position:{...to}}
  board.cells[a]=null; return 'merged'
}
