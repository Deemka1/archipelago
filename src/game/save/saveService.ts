import {createBoard} from '../merge/board'
import {createGenerators,rechargeGenerator} from '../generators/generators'
import type {GameState} from '../merge/types'
const KEY='archipelago.merge-prototype.v1'
export function createInitialState(now=Date.now()):GameState{return {schemaVersion:1,savedAt:now,board:createBoard(),generators:createGenerators(now)}}
export function loadGameState(now=Date.now()):GameState {
 try{
  const raw=localStorage.getItem(KEY);if(!raw)return createInitialState(now)
  const parsed=JSON.parse(raw) as GameState
  if(parsed.schemaVersion!==1||!parsed.board||!Array.isArray(parsed.board.cells)||!Array.isArray(parsed.generators))return createInitialState(now)
  const cells=Array.from({length:49},(_,i)=>parsed.board.cells[i]??null)
  const generators=createGenerators(now).map(fallback=>{
   const saved=parsed.generators.find(g=>g.id===fallback.id)
   if(!saved||!Number.isFinite(saved.charges)||!Number.isFinite(saved.lastRechargeAt))return fallback
   return rechargeGenerator({...fallback,charges:Math.max(0,Math.min(fallback.maxCharges,saved.charges)),lastRechargeAt:saved.lastRechargeAt},now)
  })
  return {schemaVersion:1,savedAt:Number.isFinite(parsed.savedAt)?parsed.savedAt:now,board:{width:7,height:7,cells},generators}
 }catch{return createInitialState(now)}
}
export function saveGameState(state:GameState,now=Date.now()):void {
 try{localStorage.setItem(KEY,JSON.stringify({...state,savedAt:now}))}catch(error){console.warn('Не удалось сохранить игру',error)}
}
