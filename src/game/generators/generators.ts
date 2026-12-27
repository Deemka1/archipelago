import type { Generator, ItemChain } from '../merge/types'
export const GENERATOR_CONFIG=[
 {id:'seed_chest',type:'seed_chest' as const,maxCharges:10,rechargeTime:30000,chain:'flora' as const,level1Chance:.7},
 {id:'fruit_bush',type:'fruit_bush' as const,maxCharges:8,rechargeTime:45000,chain:'fruit' as const,level1Chance:.75},
]
export function createGenerators(now=Date.now()):Generator[]{return GENERATOR_CONFIG.map(g=>({id:g.id,type:g.type,charges:g.maxCharges,maxCharges:g.maxCharges,rechargeTime:g.rechargeTime,lastRechargeAt:now}))}
export function rechargeGenerator(g:Generator,now=Date.now()):Generator {
 if(g.charges>=g.maxCharges)return {...g,charges:g.maxCharges,lastRechargeAt:now}
 const elapsed=Math.max(0,now-g.lastRechargeAt),gained=Math.floor(elapsed/g.rechargeTime)
 if(!gained)return g
 const charges=Math.min(g.maxCharges,g.charges+gained)
 return {...g,charges,lastRechargeAt:charges===g.maxCharges?now:g.lastRechargeAt+gained*g.rechargeTime}
}
export function timeToNextCharge(g:Generator,now=Date.now()):number{return g.charges>=g.maxCharges?0:Math.max(0,g.rechargeTime-(now-g.lastRechargeAt))}
export function spendCharge(g:Generator,now=Date.now()):Generator|null {
 const current=rechargeGenerator(g,now);if(!current.charges)return null
 return {...current,charges:current.charges-1,lastRechargeAt:current.charges===current.maxCharges?now:current.lastRechargeAt}
}
export function rollGeneratorDrop(type:Generator['type'],random=Math.random()):{chain:ItemChain;level:number}{
 const config=GENERATOR_CONFIG.find(g=>g.type===type);if(!config)throw new Error('Unknown generator')
 return {chain:config.chain,level:random<config.level1Chance?1:2}
}
