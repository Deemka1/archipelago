import {describe,expect,it} from 'vitest'
import {createBoard,createItem,addItem,moveOrMerge,findFreeCells} from '../src/game/merge/board'
import {createGenerators,rechargeGenerator,spendCharge,rollGeneratorDrop} from '../src/game/generators/generators'
describe('merge board',()=>{
 it('creates 49 empty cells',()=>expect(findFreeCells(createBoard())).toHaveLength(49))
 it('moves an item to an empty cell',()=>{const b=createBoard();addItem(b,createItem('flora',1,0,0),0,0);expect(moveOrMerge(b,{x:0,y:0},{x:1,y:0})).toBe('moved');expect(b.cells[0]).toBeNull();expect(b.cells[1]?.itemTypeId).toBe('flora_1')})
 it('merges two identical items into next level',()=>{const b=createBoard();addItem(b,createItem('flora',1,0,0),0,0);addItem(b,createItem('flora',1,1,0),1,0);expect(moveOrMerge(b,{x:0,y:0},{x:1,y:0})).toBe('merged');expect(b.cells[1]?.itemTypeId).toBe('flora_2');expect(b.cells[0]).toBeNull()})
 it('rejects different items and occupied cells',()=>{const b=createBoard();addItem(b,createItem('flora',1,0,0),0,0);addItem(b,createItem('fruit',1,1,0),1,0);expect(moveOrMerge(b,{x:0,y:0},{x:1,y:0})).toBe('blocked')})
})
describe('generators',()=>{
 it('starts with configured charges and spends one',()=>{const gs=createGenerators(1000);expect(gs.map(g=>g.charges)).toEqual([10,8]);expect(spendCharge(gs[0],1000)?.charges).toBe(9)})
 it('recharges one charge after its interval',()=>{const g=createGenerators(1000)[0];const spent=spendCharge(g,1000)!;expect(rechargeGenerator(spent,31000).charges).toBe(10)})
 it('uses configured drop probabilities',()=>{expect(rollGeneratorDrop('seed_chest',.69).level).toBe(1);expect(rollGeneratorDrop('seed_chest',.7).level).toBe(2);expect(rollGeneratorDrop('fruit_bush',.74).level).toBe(1);expect(rollGeneratorDrop('fruit_bush',.75).level).toBe(2)})
})
