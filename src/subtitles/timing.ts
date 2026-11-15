import type {SubtitleDocument,EditCue} from './document.ts';
export interface TimingIssue {cueId:string;message:string;repaired:boolean}
export function auditDocument(doc:SubtitleDocument,duration=Infinity) {
 const issues:TimingIssue[]=[],valid:EditCue[]=[],corrected:EditCue[]=[];let cursor=0;
 for(const c of [...doc.cues].sort((a,b)=>a.start-b.start)){
  let {start,end}=c;
  if(start<0&&start>=-.02)start=0;
  if(start<cursor&&cursor-start<=.02)start=cursor;
  if(end>duration&&end-duration<=.02)end=duration;
  const reason=!c.text.trim()?'Metin boş.':!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>duration?'Zaman aralığı geçersiz.':start<cursor?'Önceki geçerli altyazıyla çakışıyor.':undefined;
  if(reason){issues.push({cueId:c.id,message:reason,repaired:false});corrected.push(c);continue;}
  const changed=start!==c.start||end!==c.end;
  const next=changed?{...c,start,end,words:c.words.map(w=>({...w,start:w.start===null?null:Math.max(start,w.start),end:w.end===null?null:Math.min(end,w.end)}))}:c;
  if(changed)issues.push({cueId:c.id,message:'20 ms altındaki sınır farkı düzeltildi.',repaired:true});
  valid.push(next);corrected.push(next);cursor=end;
 }
 return {document:{...doc,cues:corrected},valid,issues};
}
export function assertTiming(doc:SubtitleDocument){
 const audit=auditDocument(doc);
 if(audit.issues.some(i=>!i.repaired))throw Error('Önce işaretli altyazı zamanlarını düzeltin; mevcut düzenlemeler korundu.');
 for(const c of audit.valid){let cursor=c.start;for(const w of c.words){if(w.start===null||w.end===null||w.start<cursor-.001||w.end<=w.start||w.end>c.end+.001)throw Error('Kelime zamanları belirsiz veya çakışıyor; mevcut düzenlemeler korundu.');cursor=w.end;}}
 return audit.document;
}
