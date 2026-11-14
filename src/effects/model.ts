export type EffectType = 'vignette' | 'floating_dust';
export interface Effect { id:string; type:EffectType; enabled:boolean; order:number; parameters:Record<string,number> }
export const definitions = {
  vignette: {name:'Vignette', parameters:{intensity:{label:'Yoğunluk',min:0,max:1,step:.05,value:.55},radius:{label:'Yarıçap',min:.1,max:1,step:.05,value:.45},softness:{label:'Yumuşaklık',min:.05,max:1,step:.05,value:.5}}},
  floating_dust: {name:'Floating Dust',parameters:{density:{label:'Parçacık yoğunluğu',min:0,max:120,step:1,value:35},speed:{label:'Hız',min:.1,max:5,step:.1,value:1},size:{label:'Boyut (1080p px)',min:1,max:20,step:1,value:5},opacity:{label:'Opaklık',min:0,max:1,step:.05,value:.45}}},
};
export function createEffect(type:EffectType, order:number):Effect {
  return {id:crypto.randomUUID(),type,enabled:true,order,parameters:Object.fromEntries(Object.entries(definitions[type].parameters).map(([k,p])=>[k,p.value]))};
}
export function moveEffect(stack:Effect[], index:number, direction:number):Effect[] {
  const next=[...stack], to=index+direction;
  if(to<0||to>=next.length)return stack;
  [next[index],next[to]]=[next[to],next[index]];
  return next.map((e,order)=>({...e,order}));
}
