"""Targeted acoustic recovery inside anchored narration, not full-video forcing."""
import copy
from engine.subtitles import number,group_words

MAX_WINDOWS=64
MAX_WINDOW_SECONDS=12

def recovery_windows(result,recognized,duration):
    words=result['alignedWords'];windows=[];i=0
    while i<len(words):
        if words[i]['start'] is not None:i+=1;continue
        start=i
        while i<len(words) and words[i]['start'] is None:i+=1
        stop=i
        if stop-start>16:continue
        left=start-1 if start else None;right=stop if stop<len(words) else None
        # At least two reliable neighbouring words are needed. Edges stay local.
        lo=max(0,start-2);hi=min(len(words),stop+2)
        anchors=[w for w in words[lo:hi] if w['start'] is not None]
        if len(anchors)<2:continue
        edge_padding=min(3.,.65*(stop-start)+.5)
        a=max(0,anchors[0]['start']-(edge_padding if left is None else .2))
        b=min(duration,anchors[-1]['end']+(edge_padding if right is None else .2))
        if b-a>MAX_WINDOW_SECONDS or b<=a:continue
        gap_a=words[left]['end'] if left is not None else a
        gap_b=words[right]['start'] if right is not None else b
        if not .04<=gap_b-gap_a<=min(9.,.8*(stop-start)+.6):continue
        heard=[w for w in recognized if number(w.get('start'),-1)>=gap_a+.02 and number(w.get('end'),duration+1)<=gap_b-.02]
        # A long interview between anchors is not a candidate narration window.
        if len(heard)>max(2,2*(stop-start)):continue
        # Do not drag a second missing run into the context.
        while lo<start and words[lo]['start'] is None:lo+=1
        while hi>stop and words[hi-1]['start'] is None:hi-=1
        windows.append(dict(lo=lo,hi=hi,missing=list(range(start,stop)),start=a,end=b,gapStart=gap_a,gapEnd=gap_b))
    return windows

def project_pieces(source,raw):
    compact=lambda t:''.join(str(t).split())
    if ''.join(compact(t) for t in source)!=''.join(compact(w.get('word','')) for w in raw):return None
    pieces=[];offset=0
    for w in raw:
        n=len(compact(w.get('word','')))
        if n:pieces.append((offset,offset+n,w));offset+=n
    out=[];offset=0
    for text in source:
        end=offset+len(compact(text));selected=[w for a,b,w in pieces if a<end and b>offset];offset=end
        if not selected:return None
        out.append(dict(text=text,start=number(selected[0].get('start'),-1),end=number(selected[-1].get('end'),-1),probability=min(number(w.get('probability'),-1) for w in selected)))
    return out

def recover(result,recognized,duration,realign,has_speech,count=3,include_estimates=True,speech_spans=None):
    """Callbacks keep model/audio out of pure QA tests. Existing times are immutable."""
    result=copy.deepcopy(result);words=result['alignedWords'];windows=recovery_windows(result,recognized,duration)
    from engine.context_alignment import proposals
    context_candidates,context_diagnostics=proposals(result,recognized)
    recovered=[];estimated=[];attempts=0;failures=[];attempted=set()
    for window in windows[:MAX_WINDOWS]:
        attempted.update(window['missing'])
        lo,hi=window['lo'],window['hi'];text=' '.join(w['text'] for w in words[lo:hi])
        try:
            first=project_pieces([w['text'] for w in words[lo:hi]],realign(window['start'],window['end'],text));attempts+=1
            if not first:continue
            # Perturb only the crop, not the supplied words; check time stability.
            second=project_pieces([w['text'] for w in words[lo:hi]],realign(max(0,window['start']-.16),min(duration,window['end']+.16),text));attempts+=1
            if not second:continue
        except Exception as error: # Local recovery failure must not discard valid ASR anchors.
            failures.append(str(error)[:300]);continue
        stable_anchors=True
        for j,original in enumerate(words[lo:hi]):
            if original['start'] is not None:
                for candidate in (first[j],second[j]):
                    if candidate['end']<=candidate['start'] or abs((candidate['start']+candidate['end']-original['start']-original['end'])/2)>.3:stable_anchors=False
        if not stable_anchors:continue
        cursor=window['gapStart']
        for index in window['missing']:
            a,b=first[index-lo],second[index-lo]
            confidence=min(a['probability'],b['probability'])
            drift=max(abs(a['start']-b['start']),abs(a['end']-b['end']))
            certain=confidence>=.35 and drift<=.12
            if not certain:
                if not include_estimates or confidence<.08 or drift>.2:continue
                # Estimates require reliable anchors on BOTH sides; never extrapolate.
                first_missing,last_missing=window['missing'][0],window['missing'][-1]
                if first_missing==0 or last_missing==len(words)-1:continue
                from engine.partial_alignment import key
                expected={key(words[k]['text']) for k in window['missing']}
                conflicting=[w for w in recognized if w['start']<window['gapEnd'] and w['end']>window['gapStart'] and key(w['text']) not in expected]
                if conflicting:continue
            start,end=round(a['start'],3),round(a['end'],3)
            if not (cursor<=start<end<=window['gapEnd']) or not .04<=end-start<=1.8:continue
            try:
                if not has_speech(start,end):continue
            except Exception as error:
                failures.append(str(error)[:300]);continue
            words[index].update(start=start,end=end,probability=round(min(a['probability'],b['probability']),4),issues=['forced_recovered' if certain else 'estimated_timing'])
            if not certain:words[index]['estimated']=True;estimated.append(index)
            recovered.append(index);cursor=end
    if include_estimates and speech_spans is not None:
        for index,candidate in context_candidates.items():
            if words[index]['start'] is not None:continue
            a,b=candidate['start'],candidate['end']
            prior=next((w['end'] for w in reversed(words[:index]) if w['end'] is not None),0)
            following=next((w['start'] for w in words[index+1:] if w['start'] is not None),duration)
            if a<prior or b>following:continue
            try:
                if not has_speech(a,b):continue
            except Exception:continue
            words[index].update(**candidate,estimated=True,probability=None,issues=['estimated_timing'])
            recovered.append(index);estimated.append(index)
        result['contextDiagnostics']=context_diagnostics
    if include_estimates and speech_spans is not None:
        from engine.speech_estimates import estimate_gaps
        added,diagnostics=estimate_gaps(words,recognized,duration,speech_spans)
        recovered.extend(added);estimated.extend(added)
        result['estimationDiagnostics']=diagnostics
    result['rawTranscript']=recognized
    result['stageCounts']=dict(contextProposals=len(context_candidates),asr=len(recognized),regional=result['summary']['timed'],forced=len(recovered)-len(estimated),estimated=len(estimated),unassigned=sum(w['start'] is None for w in words))
    result['issues']=[i for i in result['issues'] if i['wordIndex'] not in recovered]
    for index in recovered:result['issues'].append(dict(code='estimated_timing' if index in estimated else 'forced_recovered',message='Tahmini zamanlama; dinleyerek kontrol edin.' if index in estimated else 'Orijinal metinle iki yerel akustik hizalamada kurtarıldı; dinleyerek kontrol edin.',wordIndex=index,severity='warning'))
    for index in sorted(attempted-set(recovered)):
        words[index]['issues'].append('forced_uncertain')
        result['issues'].append(dict(code='forced_uncertain',message='Bölgesel akustik hizalama güvenilir zaman üretmedi; kelime incelemede bırakıldı.',wordIndex=index,severity='warning'))
    if failures:result['issues'].append(dict(code='recovery_unavailable',message='Bölgesel hizalama tamamlanamadı; güvenilir mevcut kelimeler korundu. '+failures[0],wordIndex=None,severity='warning'))
    if len(windows)>MAX_WINDOWS:result['issues'].append(dict(code='recovery_limit',message='Hedefli hizalama sınırına ulaşıldı; kalan kelimeler incelemede.',wordIndex=None,severity='warning'))
    usable=[];cues=[];batch=[];previous=-2
    for w in words:
        w['timingStatus']='unassigned' if w['start'] is None else 'estimated' if w.get('estimated') else 'reliable'
        if w['start'] is None:continue
        if (w['index']!=previous+1 or w.get('estimated')) and batch:
            cues.extend(group_words(batch,count));batch=[]
        item=dict(text=w['text'],start=w['start'],end=w['end'])
        if w.get('estimated'):item['estimated']=True
        batch.append(item);usable.append(item);previous=w['index']
        if w.get('estimated'):cues.extend(group_words(batch,count));batch=[]
    if batch:cues.extend(group_words(batch,count))
    for i,c in enumerate(cues):c['id']=str(i)
    result.update(words=usable,cues=cues,coverage=round(len(usable)/max(1,len(words)),4),recovery=dict(windows=len(windows),passes=attempts,recovered=len(recovered)),summary={**result['summary'],'timed':len(usable),'reliable':len(usable)-len(estimated),'estimated':len(estimated),'untimed':len(words)-len(usable)})
    result['status']='failed' if not usable else 'needs_review' if result['issues'] else 'ok'
    return result

def acoustic_recovery(engine,audio,result,recognized,duration,count,emit):
    from contextlib import redirect_stdout
    import sys
    from engine.progress import report
    # Lazy import: no Torch/stable-ts overhead when there is nothing to recover.
    align_words=None
    def realign(start,end,text):
        nonlocal align_words
        if align_words is None:
            import torch
            torch.set_num_threads(2)
            from stable_whisper.alignment import align_words as fn
            align_words=fn
        report(emit,'realigning','Eksik kelimeler orijinal metinle kısa ses aralıklarında hizalanıyor')
        chunk=audio[round(start*16000):round(end*16000)].copy()
        with redirect_stdout(sys.stderr):
            aligned=align_words(engine,chunk,[dict(start=0.,end=len(chunk)/16000,text=text)],language='tr',normalize_text=False,regroup=False,verbose=None,vad=False,suppress_silence=True)
        return [dict(w,start=w['start']+start,end=w['end']+start) for seg in aligned.to_dict()['segments'] for w in seg.get('words',[])]
    def has_speech(start,end):
        import numpy as np
        segment=audio[round(start*16000):round(end*16000)]
        if not len(segment) or float(np.sqrt(np.mean(segment*segment)))<.003:return False
        from faster_whisper.vad import get_speech_timestamps,VadOptions
        # Local packaged VAD. Include context to avoid rejecting short Turkish suffixes.
        a=max(0,start-.3);b=min(duration,end+.3);chunk=audio[round(a*16000):round(b*16000)]
        spans=get_speech_timestamps(chunk,VadOptions(min_speech_duration_ms=40,min_silence_duration_ms=80,speech_pad_ms=0))
        overlap=sum(max(0,min(end,a+s['end']/16000)-max(start,a+s['start']/16000)) for s in spans)
        return overlap>=.5*(end-start)
    def speech_spans(start,end):
        from faster_whisper.vad import get_speech_timestamps,VadOptions
        chunk=audio[round(start*16000):round(end*16000)]
        spans=get_speech_timestamps(chunk,VadOptions(min_speech_duration_ms=80,min_silence_duration_ms=100,speech_pad_ms=0))
        return [(start+s['start']/16000,start+s['end']/16000) for s in spans]
    return recover(result,recognized,duration,realign,has_speech,count,speech_spans=speech_spans)
