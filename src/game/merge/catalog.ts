import type { ItemType } from './types'
const flora = ['Семечко','Росток','Маленький цветок','Цветущий куст','Редкое растение','Экзотический цветок','Древнее дерево','Древо жизни']
const fruit = ['Ягодка','Гроздь ягод','Яблоко','Корзина фруктов','Экзотический плод','Золотой фрукт','Волшебный урожай','Плод вечности']
export const ITEM_TYPES: ItemType[] = [
  ...flora.map((name,i)=>({id:`flora_${i+1}`,chain:'flora' as const,level:i+1,name,imagePath:['#78b95d','#64ad72','#4dba91','#43a68b','#a0b94f','#d2a84e','#5b9b70','#b6d77a'][i]})),
  ...fruit.map((name,i)=>({id:`fruit_${i+1}`,chain:'fruit' as const,level:i+1,name,imagePath:['#d95d69','#e77d55','#d84b45','#bd704b','#e89a45','#e6bf45','#b95c78','#a64c63'][i]})),
]
export const ITEM_TYPE_BY_ID = new Map(ITEM_TYPES.map(item=>[item.id,item] as const))
