"""Compare complete ASR with source in bounded, ordered anchor gaps.

Substitutions are proposals, never reliable anchors. Acoustic recovery runs first;
only continuous, context-supported ASR spans can supply estimated timings.
"""
from difflib import SequenceMatcher
from engine.partial_alignment import key

def proposals(result,heard):
    words=result['alignedWords'];out={};diagnostics=[]
    anchors=[i for i,w in enumerate(words) if w['start'] is not None]
    for left,right in zip([-1]+anchors,anchors+[len(words)]):
        indices=list(range(left+1,right))
        if not indices or len(indices)>12:continue
        a=words[left]['end'] if left>=0 else 0
        b=words[right]['start'] if right<len(words) else (heard[-1]['end'] if heard else a)
        raw=[w for w in heard if w['start']>=a-.001 and w['end']<=b+.001 and w['end']>w['start']]
        if not raw or b-a>8:continue
        # Adjacent reliable context on at least one side; both sides for interiors.
        l=left>=1 and left-1 in anchors;r=right+1<len(words) and right+1 in anchors
        if not ((l and r) or (left==-1 and r) or (right==len(words) and l)):continue
        if any(y['start']-x['end']>.45 for x,y in zip(raw,raw[1:])):continue
        # Merge ASR suffix pieces before sequence comparison.
        merged=[]
        for w in raw:
            if merged and w['text'].strip().startswith(("'",'’')):
                merged[-1]=dict(text=merged[-1]['text']+w['text'],start=merged[-1]['start'],end=w['end'])
            else:merged.append(dict(w))
        source=[key(words[i]['text']) for i in indices];target=[key(w['text']) for w in merged]
        # Compare entire gap, retaining order; reject unrelated interview text.
        score=SequenceMatcher(None,''.join(source),''.join(target),autojunk=False).ratio()
        if score<.38 or not .5<=len(target)/len(source)<=2:continue
        # Dynamic programming permits one ASR token to represent two source words.
        n,m=len(source),len(target);dp={(0,0):(0,[])}
        for i in range(n):
            for j in range(m):
                if (i,j) not in dp:continue
                cost,path=dp[i,j]
                for ns,nt in ((1,1),(1,2),(2,1)):
                    if i+ns>n or j+nt>m:continue
                    sim=SequenceMatcher(None,''.join(source[i:i+ns]),''.join(target[j:j+nt]),autojunk=False).ratio()
                    new=(cost+(1-sim)*max(ns,nt)+.12*(ns+nt-2),path+[(i,j,ns,nt)])
                    if new[0]<dp.get((i+ns,j+nt),(float('inf'),))[0]:dp[i+ns,j+nt]=new
        if (n,m) not in dp:continue
        for i,j,ns,nt in dp[n,m][1]:
            start,end=merged[j]['start'],merged[j+nt-1]['end'];weights=[max(2,len(t)) for t in source[i:i+ns]]
            t=start
            for k,weight in enumerate(weights):
                stop=t+(end-start)*weight/sum(weights)
                if .04<=stop-t<=1.5:out[indices[i+k]]=dict(start=round(t,3),end=round(stop,3))
                t=stop
        diagnostics.append(dict(indices=indices,similarity=round(score,3),asrWords=len(raw)))
    return out,diagnostics
