import defaults from '../../presets/subtitle-default.json' with {type:'json'};
export interface SubtitleStyle {fontFamily:string;fontSize:number;bold:boolean;italic:boolean;color:string;textOpacity:number;outlineColor:string;outlineWidth:number;shadowColor:string;shadowOpacity:number;shadowX:number;shadowY:number;backgroundColor:string;backgroundOpacity:number;paddingX:number;paddingY:number;lineSpacing:number;letterSpacing:number;align:'left'|'center'|'right';vertical:'top'|'middle'|'bottom';x:number;y:number;animation:'none'|'pop'|'fade'|'slide'|'highlight';animationDuration:number;animationIntensity:number;animationSpeed:number;highlightColor:string}
export const yellow=Object.freeze(defaults as SubtitleStyle);
export const builtins=Object.freeze([
  {id:'kadraj-yellow',name:'Kadraj Yellow',style:yellow},
  {id:'clean-white',name:'Clean White',style:{...yellow,color:'#FFFFFF',bold:false,backgroundOpacity:0,outlineWidth:1}},
  {id:'bold-sports',name:'Bold Sports',style:{...yellow,fontFamily:'Arial',fontSize:68,outlineWidth:4,shadowOpacity:.7}},
]);
export const numericFields:Record<string,[string,number,number,number]>={fontSize:['Yazı boyutu',16,160,1],textOpacity:['Yazı opaklığı',0,1,.05],outlineWidth:['Outline kalınlığı',0,12,.5],shadowOpacity:['Gölge yoğunluğu',0,1,.05],shadowX:['Gölge X',-30,30,1],shadowY:['Gölge Y',-30,30,1],backgroundOpacity:['Arka plan opaklığı',0,1,.05],paddingX:['İç boşluk X',0,60,1],paddingY:['İç boşluk Y',0,60,1],lineSpacing:['Satır aralığı',.8,2.5,.05],letterSpacing:['Harf aralığı',0,20,.5],x:['X konumu',0,1080,1],y:['Y konumu',0,1920,1],animationDuration:['Animasyon süresi (sn)',.05,2,.05],animationIntensity:['Animasyon yoğunluğu',0,1,.05],animationSpeed:['Animasyon hızı',.25,4,.25]};
export function validStyle(raw:unknown):SubtitleStyle {
  if(!raw||typeof raw!=='object')throw Error('Geçersiz altyazı stili.');const s={...yellow,...raw} as SubtitleStyle;
  for(const key of ['color','outlineColor','shadowColor','backgroundColor','highlightColor'] as const)if(!/^#[0-9a-f]{6}$/i.test(s[key]))throw Error('Geçersiz renk.');
  for(const [key,[,min,max]] of Object.entries(numericFields)){const n=s[key as keyof SubtitleStyle];if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)throw Error('Geçersiz stil parametresi: '+key);}
  if(typeof s.fontFamily!=='string'||!s.fontFamily||s.fontFamily.length>31||/[{},\\\r\n]/.test(s.fontFamily)||typeof s.bold!=='boolean'||typeof s.italic!=='boolean'||!['left','center','right'].includes(s.align)||!['top','middle','bottom'].includes(s.vertical)||!['none','pop','fade','slide','highlight'].includes(s.animation))throw Error('Geçersiz font/hizalama/animasyon.');
  return s;
}
