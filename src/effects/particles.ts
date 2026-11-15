// Python random.Random(int.from_bytes(sha256(id)[:8], 'big')) compatible MT19937.
// Keeps existing preset particle positions identical without spawning a worker.
export interface Particle { x:number; drift:number; velocity:number; phase:number; size:number; opacity:number }
class Random {
  private state = new Uint32Array(624);
  private index = 624;
  constructor(keys:number[]) {
    const mt=this.state;mt[0]=19650218;
    for(let i=1;i<624;i++)mt[i]=(Math.imul(1812433253,mt[i-1]^(mt[i-1]>>>30))+i)>>>0;
    let i=1,j=0;
    for(let k=624;k>0;k--){mt[i]=((mt[i]^Math.imul(mt[i-1]^(mt[i-1]>>>30),1664525))+keys[j]+j)>>>0;
      i++;j++;if(i>=624){mt[0]=mt[623];i=1;}if(j>=keys.length)j=0;}
    for(let k=623;k>0;k--){mt[i]=((mt[i]^Math.imul(mt[i-1]^(mt[i-1]>>>30),1566083941))-i)>>>0;
      i++;if(i>=624){mt[0]=mt[623];i=1;}}
    mt[0]=0x80000000;
  }
  private next() {
    const mt=this.state;
    if(this.index>=624){for(let i=0;i<624;i++){const y=(mt[i]&0x80000000)|(mt[(i+1)%624]&0x7fffffff);mt[i]=mt[(i+397)%624]^(y>>>1)^((y&1)?0x9908b0df:0);}this.index=0;}
    let y=mt[this.index++];y^=y>>>11;y^=(y<<7)&0x9d2c5680;y^=(y<<15)&0xefc60000;y^=y>>>18;return y>>>0;
  }
  value(){return ((this.next()>>>5)*67108864+(this.next()>>>6))/9007199254740992;}
}
export async function particles(id:string):Promise<Particle[]> {
  const digest=new DataView(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id)));
  const high=digest.getUint32(0),low=digest.getUint32(4);
  const rng=new Random(high ? [low,high] : [low]);
  return Array.from({length:120},()=>({x:rng.value()*1080,drift:-120+rng.value()*240,velocity:.7+rng.value()*.6,phase:rng.value(),size:.6+rng.value()*.8,opacity:.5+rng.value()*.5}));
}
export const qualities = {
  low:{label:'Düşük',width:270,height:480,fps:15,particles:40},
  balanced:{label:'Dengeli',width:540,height:960,fps:30,particles:80},
  high:{label:'Yüksek',width:720,height:1280,fps:60,particles:120},
} as const;
export type PreviewQuality=keyof typeof qualities;
export function particleAt(p:Particle,time:number,speed:number,size:number,opacity:number) {
  const life=2000/(30*speed*p.velocity),f=(time/life+p.phase)%1,r=size*p.size/2;
  return {x:p.x+p.drift*f+r,y:1960-2000*f+r,r,alpha:(255-Math.round(255*(1-opacity*p.opacity)))/255};
}
