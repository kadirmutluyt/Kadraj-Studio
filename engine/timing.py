"""Small boundary repairs only. Invalid blocks are reported, never invented."""
from engine.subtitles import number
TOLERANCE=.02

def audit_cues(cues,duration,sort=True):
    valid=[];issues=[];cursor=0.
    ordered=sorted(enumerate(cues),key=lambda pair:number(pair[1].get('start'),-1)) if sort else enumerate(cues)
    for index,cue in ordered:
        a,b=number(cue.get('start'),-1),number(cue.get('end'),-1)
        text=str(cue.get('text','')).strip();original=(a,b);reason=None
        if -.02<=a<0:a=0.
        if 0<cursor-a<=TOLERANCE:a=cursor
        if duration<b<=duration+TOLERANCE:b=duration
        if not text:reason='Metin boş.'
        elif len(text)>2000:reason='Metin 2000 karakterden uzun.'
        elif a<0 or b<=a or b>duration:reason='Başlangıç/bitiş zamanı geçersiz.'
        elif a<cursor:reason='Önceki geçerli altyazıyla çakışıyor.'
        if reason:issues.append(dict(index=index,cueId=cue.get('id'),severity='warning',code='invalid_timing',message=reason));continue
        if original!=(a,b):issues.append(dict(index=index,cueId=cue.get('id'),severity='info',code='timing_adjusted',message='20 ms altındaki sınır farkı düzeltildi.'))
        valid.append(dict(cue,start=a,end=b,text=text));cursor=b
    return valid,issues

def audit_words(segments,duration):
    candidates=[]
    for seg in segments:
        if not seg.get('words') and str(seg.get('text','')).strip():candidates.append(dict(start=None,end=None,text=seg['text']))
        for w in seg.get('words') or []:
            candidates.append(dict(start=w.get('start'),end=w.get('end'),text=str(w.get('word','')).strip()))
    valid,issues=audit_cues(candidates,duration,sort=False)
    return valid,issues
