"""Bounded speech-only fallback. No full-video buffers or extra model passes."""
from engine.partial_alignment import key, similarity

def estimate_gaps(words,heard,duration,speech_spans):
    added=[];diagnostics=[];i=0
    # Snapshot anchors: estimated output must never bootstrap further estimates.
    anchors={j for j,w in enumerate(words) if w['start'] is not None and not w.get('estimated')}
    while i<len(words):
        if words[i]['start'] is not None:i+=1;continue
        lo=i
        while i<len(words) and words[i]['start'] is None:i+=1
        hi=i;n=hi-lo;reason=None
        left=lo-1 if lo else None;right=hi if hi<len(words) else None
        if n>16 or (left is not None and left not in anchors) or (right is not None and right not in anchors) or (left is None and right is None):
            diagnostics.append(dict(startIndex=lo,count=n,reason='missing_reliable_context'));continue
        # At edges require two consecutive reliable context words.
        if (left is None and right+1 not in anchors) or (right is None and left-1 not in anchors):
            diagnostics.append(dict(startIndex=lo,count=n,reason='edge_context'));continue
        a=words[left]['end'] if left is not None else max(0,words[right]['start']-min(4,n*.55+.3))
        b=words[right]['start'] if right is not None else min(duration,words[left]['end']+min(4,n*.55+.3))
        expected=[key(w['text']) for w in words[lo:hi]]
        evidence=[w for w in heard if w['start']>=a-.01 and w['end']<=b+.01 and w['end']>a and w['start']<b]
        # Ordered lexical support distinguishes likely narration from known foreign speech.
        cursor=0
        for w in evidence:
            choices=[j for j in range(cursor,n) if similarity(expected[j],key(w['text']))>=.65]
            if not choices:reason='conflicting_speech';break
            cursor=choices[0]+1
        if not .08*n<=b-a<=min(9,n*.8+.6):reason='implausible_duration'
        try:spans=[] if reason else [(max(a,x),min(b,y)) for x,y in speech_spans(a,b) if min(b,y)>max(a,x)]
        except Exception:spans=[];reason='speech_detection_failed'
        # Do not spread a sentence across an interview or a long silent break.
        if not spans:reason=reason or 'no_speech'
        elif any(y-x>.25 for (_,x),(y,_) in zip(spans,spans[1:])):reason='speech_break'
        if not reason:
            start,end=spans[0][0],spans[-1][1]
            lengths=[max(2,len(t)) for t in expected];total=sum(lengths)
            durations=[(end-start)*v/total for v in lengths]
            if any(not .08<=d<=1.2 for d in durations):reason='implausible_word_duration'
            # An isolated unrecognized word without lexical support is too ambiguous.
            if n==1 and not evidence:reason='unsupported_single_word'
        if reason:diagnostics.append(dict(startIndex=lo,count=n,reason=reason));continue
        t=start
        for j,d in zip(range(lo,hi),durations):
            words[j].update(start=round(t,3),end=round(t+d,3),estimated=True,probability=None,issues=['estimated_timing']);t+=d;added.append(j)
        diagnostics.append(dict(startIndex=lo,count=n,reason='speech_bounded_estimate'))
    return added,diagnostics
