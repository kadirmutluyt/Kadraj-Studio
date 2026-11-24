"""Conservative ordered text/ASR matching. No times are synthesized."""
from difflib import SequenceMatcher
import unicodedata
from engine.subtitles import number,group_words

STOP={'bir','bu','ve','ile','icin','ama','de','da','gol','cok','o','mi','mu'}
def key(text):
    text=text.replace('İ','i').replace('I','ı').lower().replace('ı','i')
    return ''.join(c for c in unicodedata.normalize('NFKD',text) if c.isalnum())
def similarity(a,b):
    if a==b:return 1.
    if min(len(a),len(b))<5 or a[0]!=b[0]:return 0.
    return SequenceMatcher(None,a,b,autojunk=False).ratio()

def match_regions(source,heard):
    # Exact anchors include suffix pieces merged by the existing boundary matcher.
    from engine.alignment import reference_matches
    pairs={i:(js,1.) for i,js in reference_matches([key(t) for t in source],[dict(w,text=key(w['text'])) for w in heard])}
    anchors=[(-1,[-1],1.),*[(i,*v) for i,v in sorted(pairs.items())],(len(source),[len(heard)],1.)]
    # Fill only bounded gaps between ordered anchors; never match substrings.
    for (li,ljs,_),(ri,rjs,_) in zip(anchors,anchors[1:]):
        cursor=ljs[-1]+1
        for i in range(li+1,ri):
            candidates=[(similarity(key(source[i]),key(heard[j]['text'])),j) for j in range(cursor,rjs[0])]
            if not candidates:continue
            score,j=max(candidates)
            if score>=.8:pairs[i]=([j],score);cursor=j+1
    ordered=sorted(pairs.items());regions=[];region=[]
    for item in ordered:
        i,(js,score)=item
        if region:
            pi,(pjs,_)=region[-1]
            gap=number(heard[js[0]].get('start'),-1)-number(heard[pjs[-1]].get('end'),-1)
            if i!=pi+1 or js[0]>pjs[-1]+2 or gap>1.2:regions.append(region);region=[]
        region.append(item)
    if region:regions.append(region)
    accepted={}
    for region in regions:
        exact=sum(score==1 for _,(_,score) in region)
        chars=sum(len(key(source[i])) for i,_ in region)
        informative=any(len(key(source[i]))>=4 and key(source[i]) not in STOP for i,_ in region)
        # A lone common word is never evidence that an unrelated script matches.
        if len(region)>=2 and exact>=1 and chars>=8 and informative:accepted.update(region)
    return accepted

def partial_assess(text,recognized,duration,count=3):
    symbols=[dict(index=i,text=t) for i,t in enumerate(text.split()) if not key(t)];source=[t for t in text.split() if key(t)];heard=[dict(w) for w in recognized if key(str(w.get('text','')))];pairs=match_regions(source,heard)
    words=[];issues=[];usable=[];matched=set();cursor=0.;last_index=-2;batches=[];batch=[]
    for i,t in enumerate(source):
        w=dict(index=i,text=t,start=None,end=None,probability=None,issues=[])
        def issue(code,message):
            w['issues'].append(code);issues.append(dict(code=code,message=message,wordIndex=i,severity='warning'))
        if i in pairs:
            js,score=pairs[i];a=number(heard[js[0]].get('start'),-1);b=number(heard[js[-1]].get('end'),-1)
            adjusted=False
            if 0<cursor-a<=.02 and a>=-.02:a=cursor;adjusted=True
            if duration<b<=duration+.02:b=duration;adjusted=True
            a,b=round(a,3),round(b,3)
            if a<cursor or a<0 or b<=a or b>duration:
                issue('invalid_timing','Kelime zamanı geçersiz; bu kelimeye altyazı oluşturulmadı.')
            elif b-a>2.5:
                issue('long_word','Olağandışı uzun kelime aralığı dışarıda bırakıldı.')
            else:
                w.update(start=a,end=b,probability=score);cursor=b;matched.update(js)
                if adjusted:issue('timing_adjusted','20 ms altındaki sınır farkı düzeltildi.')
                if score<1:issue('spelling_variant','Yakın yazımla eşleşti; orijinal yazım korundu.')
                if b-a<.04:issue('short_word','40 ms altındaki kelimeyi dinleyerek kontrol edin.')
        else:issue('unconfirmed_word','Güvenilir bölgesel eşleşme bulunamadı; zaman uydurulmadı.')
        if w['start'] is not None:
            item=dict(start=w['start'],end=w['end'],text=t)
            if i!=last_index+1 and batch:batches.append(batch);batch=[]
            batch.append(item);usable.append(item);last_index=i
        words.append(w)
    if batch:batches.append(batch)
    cues=[]
    for batch in batches:
        for cue in group_words(batch,count):cues.append(dict(cue,id=str(len(cues))))
    extra=[w for j,w in enumerate(heard) if j not in matched]
    if extra:issues.append(dict(code='extra_speech',message='Metin dışındaki konuşmalar atlandı.',wordIndex=None,severity='warning'))
    if not usable:issues.append(dict(code='transcript_mismatch',message='Güvenilir bir konuşma bölgesi eşleştirilemedi. Metni ve sesi kontrol edin.',wordIndex=None,severity='error'))
    return dict(status='failed' if not usable else 'needs_review' if issues else 'ok',sourceText=text,nonSpeechSymbols=symbols,alignedWords=words,words=usable,cues=cues,issues=issues,coverage=round(len(usable)/max(1,len(source)),4),extraSpeech=extra,summary=dict(total=len(source),timed=len(usable),confirmed=len(usable)))
