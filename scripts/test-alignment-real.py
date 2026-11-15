"""Offline integration test with real TTS audio, speed changes and known pauses.

Run make-alignment-samples.ps1 first. Uses an already downloaded base model.
Reports phrase-boundary error; this is not a manually labelled word benchmark.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import wave

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT/'scripts'))
from smoke import worker
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['PYTHONUTF8'] = '1'
OUT = ROOT/'test-output/alignment'


def command(*args):
    subprocess.run(['ffmpeg','-v','error','-y',*map(str,args)],check=True,capture_output=True)


def main():
    phrases=json.loads((OUT/'phrases.json').read_text(encoding='utf-8-sig'))
    transcript=' '.join(phrases)
    # Build PCM with exact known phrase ranges and 0.8 s silent gaps.
    frames=[]
    bounds=[]
    cursor=0
    for i, phrase in enumerate(phrases):
        with wave.open(str(OUT/f'phrase-{i}.wav'),'rb') as src:
            params=src.getparams()
            data=src.readframes(src.getnframes())
            length=src.getnframes()/src.getframerate()
        bounds.append((cursor, cursor+length))
        frames.append(data)
        silence=b'\x00'*round(.8*params.framerate)*params.nchannels*params.sampwidth
        frames.append(silence)
        cursor+=length+.8
    with wave.open(str(OUT/'all.wav'),'wb') as dst:
        dst.setparams(params)
        dst.writeframes(b''.join(frames))
    reports=[]
    for speed in (.75,1,1.35):
        video=OUT/f'speech-{speed}.mp4'
        command('-f','lavfi','-i','color=c=0x154c35:s=640x360:r=25','-i',OUT/'all.wav',
                '-af',f'atempo={speed}','-c:v','libx264','-c:a','aac','-shortest',video)
        print(f'Aligning real Turkish speech at {speed}x',flush=True)
        result=worker(action='align',path=str(video),text=transcript,model='base',count=3)
        (OUT/f'result-{speed}.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        assert result['status']!='failed', result['issues']
        assert result['sourceText']==transcript
        assert [w['text'] for w in result['alignedWords']]==transcript.split()
        start=0
        errors=[]
        for phrase,(a,b) in zip(phrases,bounds):
            phrase_words=[w for w in result['alignedWords'][start:start+len(phrase.split())] if w['start'] is not None]
            start+=len(phrase.split())
            assert len(phrase_words)>=2, (speed,phrase,result['issues'])
            # Every word midpoint must be within its true phrase interval (+0.35 s).
            for w in phrase_words:
                mid=(w['start']+w['end'])/2
                assert a/speed-.35 <= mid <= b/speed+.35, (speed,w,a,b)
            errors.append(round(max(0,a/speed-phrase_words[0]['start'],phrase_words[-1]['end']-b/speed),3))
        reports.append(dict(speed=speed,status=result['status'],coverage=result['coverage'],words=len(result['words']),phraseBoundaryOverrun=errors))
        for kind in ('srt','ass'):
            worker(action='export',path=str(video),output=str(OUT/f'aligned-{speed}.{kind}'),cues=result['cues'],settings={},kind=kind)
        if speed==1:
            worker(action='export',path=str(video),output=str(OUT/'aligned.mp4'),cues=result['cues'],settings={},kind='mp4')
    # The middle spoken phrase is deliberately not in the user's script.
    partial=worker(action='align',path=str(OUT/'speech-1.mp4'),text=phrases[0]+' '+phrases[2],model='base',count=3)
    assert partial['status']=='needs_review' and partial['extraSpeech'] and partial['cues'],partial
    for w in partial['words']:
        mid=(w['start']+w['end'])/2
        assert bounds[0][0]-.35<=mid<=bounds[0][1]+.35 or bounds[2][0]-.35<=mid<=bounds[2][1]+.35,w
    assert any(w['start']>=bounds[2][0]-.35 for w in partial['words'])
    (OUT/'partial-result.json').write_text(json.dumps(partial,ensure_ascii=False),encoding='utf8')
    wrong=worker(action='align',path=str(OUT/'speech-1.mp4'),text='Yarın hava yağmurlu olacak. Bugün pazardan elma ve portakal aldım.',model='base',count=3)
    assert wrong['status']=='failed' and not wrong['cues'],wrong
    skipped=worker(action='align',path=str(OUT/'speech-1.mp4'),text=transcript.replace('topu aldı','muhteşem topu aldı'),model='base',count=2)
    assert skipped['status']!='ok', skipped
    assert any(w['text']=='muhteşem' and w['issues'] and w['start'] is None for w in skipped['alignedWords']),skipped
    command('-f','lavfi','-i','color=s=320x180:d=4','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','4','-c:v','libx264','-c:a','aac',OUT/'silence.mp4')
    silent=worker(action='align',path=str(OUT/'silence.mp4'),text='Arda Güler gol attı.',model='base',count=3)
    assert silent['status']=='failed' and not silent['cues'],silent
    (OUT/'report.json').write_text(json.dumps(dict(speeds=reports,partialSpeech=dict(status=partial['status'],timed=len(partial['words']),extra=len(partial['extraSpeech'])),wrongText=wrong['status'],skippedWord=skipped['status'],silence=silent['status']),ensure_ascii=False,indent=2),encoding='utf-8')
    print('PASS: real offline alignment, names, speeds, pauses, mismatch, omitted word, silence, exports',flush=True)


if __name__=='__main__': main()
