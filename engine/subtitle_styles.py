import json
import math
import re
from pathlib import Path
from engine.subtitles import ass_text, stamp

DEFAULT=json.loads((Path(__file__).resolve().parent.parent/'presets/subtitle-default.json').read_text(encoding='utf-8'))
RANGES={'fontSize':(16,160),'textOpacity':(0,1),'outlineWidth':(0,12),'shadowOpacity':(0,1),'shadowX':(-30,30),'shadowY':(-30,30),'backgroundOpacity':(0,1),'paddingX':(0,60),'paddingY':(0,60),'lineSpacing':(.8,2.5),'letterSpacing':(0,20),'x':(0,1080),'y':(0,1920),'animationDuration':(.05,2),'animationIntensity':(0,1),'animationSpeed':(.25,4)}
def style(raw=None):
    s={**DEFAULT,**(raw or {})}
    for k,(low,high) in RANGES.items():
        if type(s[k]) not in (int,float) or not math.isfinite(s[k]) or not low<=s[k]<=high:raise ValueError('Geçersiz stil parametresi: '+k)
    for k in ['color','outlineColor','shadowColor','backgroundColor','highlightColor']:
        if not re.fullmatch('#[0-9A-Fa-f]{6}',str(s[k])):raise ValueError('Geçersiz renk: '+k)
    if not isinstance(s['fontFamily'],str) or not 1<=len(s['fontFamily'])<=31 or re.search(r'[{},\\\r\n]',s['fontFamily']):raise ValueError('Geçersiz font ailesi')
    if type(s['bold']) is not bool or type(s['italic']) is not bool or s['align'] not in ['left','center','right'] or s['vertical'] not in ['top','middle','bottom'] or s['animation'] not in ['none','pop','fade','slide','highlight']:raise ValueError('Geçersiz stil')
    from engine.fonts import families
    if s['fontFamily'] not in families():raise ValueError('Windows fontu bulunamadı: '+s['fontFamily'])
    return s

def layout(text,s):
    from engine.fonts import measure
    width,close=measure(s)
    try:
        space=width(' ');lines=[];index=0
        for paragraph in text.split('\n'):
            line=[];size=0
            for word in paragraph.split():
                w=width(word)
                if line and size+space+w>940:lines.append(line);line=[];size=0
                line.append(dict(text=word,index=index,width=w));index+=1;size+=(space if len(line)>1 else 0)+w
            lines.append(line)
        widths=[sum(w['width'] for w in l)+max(0,len(l)-1)*space for l in lines];content=max([0,*widths]);total=content+2*s['paddingX'];height=len(lines)*s['fontSize']*s['lineSpacing']+2*s['paddingY']
        ax={'left':0,'center':.5,'right':1}[s['align']];ay={'top':0,'middle':.5,'bottom':1}[s['vertical']];left=s['x']-total*ax;top=s['y']-height*ay;runs=[]
        for i,line in enumerate(lines):
            x=left+s['paddingX']+(content-widths[i])*ax
            for word in line:runs.append({**word,'x':x,'y':top+s['paddingY']+i*s['fontSize']*s['lineSpacing']});x+=word['width']+space
        return dict(left=left,top=top,width=total,height=height,runs=runs)
    finally:close()

def valid_layout(raw,text,s):
    if raw is None:return layout(text,s)
    if not isinstance(raw,dict) or not isinstance(raw.get('runs'),list) or len(raw['runs'])>500:raise ValueError('Geçersiz yazı yerleşimi')
    for k in ['left','top','width','height']:
        if type(raw.get(k)) not in (int,float) or not math.isfinite(raw[k]) or not -4000<=raw[k]<=4000:raise ValueError('Geçersiz yazı yerleşimi')
    if 'baseline' in raw and (type(raw['baseline']) not in (int,float) or not math.isfinite(raw['baseline']) or not 0<=raw['baseline']<=400):raise ValueError('Geçersiz font tabanı')
    if ' '.join(r.get('text','') for r in raw['runs'])!=' '.join(text.split()):raise ValueError('Yerleşim metinle uyuşmuyor')
    for i,r in enumerate(raw['runs']):
        if r.get('index')!=i:raise ValueError('Geçersiz kelime sırası')
        for k in ['x','y','width']:
            if type(r.get(k)) not in (int,float) or not math.isfinite(r[k]) or not -4000<=r[k]<=4000:raise ValueError('Geçersiz kelime konumu')
    return raw

def color(hex):return '&H'+hex[5:7]+hex[3:5]+hex[1:3]+'&'
def alpha(value):return f'&H{round((1-value)*255):02X}&'
def advanced_ass(cues,base=None):
    header='''[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Text,Arial,56,&H0000D7FF,&H0000D7FF,&H00000000,&HFF000000,-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
'''
    for c in cues:
        s=style({**(base or {}),**(c.get('style') or {})});box=valid_layout(c.get('layout'),c['text'],s);duration=round(min(c['end']-c['start'],s['animationDuration']/s['animationSpeed'])*1000)
        if s['animation']=='highlight':
            if len(c.get('words',[]))!=len(box['runs']):raise ValueError('Word Highlight için her kelimenin zamanı gerekir.')
            cursor=c['start']
            for i,w in enumerate(c['words']):
                a,b=w.get('start'),w.get('end')
                if type(a) not in (int,float) or type(b) not in (int,float) or not math.isfinite(a) or not math.isfinite(b) or a<cursor-.001 or b<=a or b>c['end']+.001:
                    raise ValueError(f'Word Highlight: {c["start"]:.2f} sn bloğunda {i+1}. kelimenin zamanını düzeltin.')
                cursor=b
        def motion(x,y):
            if s['animation']=='slide':return f'\\move({x:.2f},{y+s["animationIntensity"]*200:.2f},{x:.2f},{y:.2f},0,{duration})'
            if s['animation']=='pop':
                q=1-s['animationIntensity'];return f'\\move({s["x"]+(x-s["x"])*q:.2f},{s["y"]+(y-s["y"])*q:.2f},{x:.2f},{y:.2f},0,{duration})\\fscx{q*100:.2f}\\fscy{q*100:.2f}\\t(0,{duration},\\fscx100\\fscy100)'
            return f'\\pos({x:.2f},{y:.2f})'+(f'\\fad({duration},0)' if s['animation']=='fade' else '')
        def event(layer,tags,text):
            nonlocal header
            header+=f'Dialogue: {layer},{stamp(c["start"],True)},{stamp(c["end"],True)},Text,,0,0,0,,{{\\an7{tags}}}{text}\n'
        if s['backgroundOpacity']:event(0,motion(box['left'],box['top'])+f'\\bord0\\shad0\\1c{color(s["backgroundColor"])}\\1a{alpha(s["backgroundOpacity"])}\\p1',f'm 0 0 l {box["width"]:.2f} 0 {box["width"]:.2f} {box["height"]:.2f} 0 {box["height"]:.2f}')
        from engine.fonts import ass_metrics
        metrics=ass_metrics(s['fontFamily'],s['bold'],s['italic'])
        ass_size=s['fontSize']*metrics['scale']
        font=f'\\fn{s["fontFamily"]}\\fs{ass_size:.4f}\\b{1 if s["bold"] else 0}\\i{1 if s["italic"] else 0}\\fsp{s["letterSpacing"]}\\shad0'
        for run in box['runs']:
            text=ass_text(run['text']);x,y=run['x'],run['y']
            if 'baseline' in box:y+=box['baseline']-s['fontSize']*metrics['ascent']
            if s['shadowOpacity']:event(1,motion(x+s['shadowX'],y+s['shadowY'])+font+f'\\bord0\\1c{color(s["shadowColor"])}\\1a{alpha(s["shadowOpacity"])}',text)
            tags=motion(x,y)+font+f'\\bord{s["outlineWidth"]}\\3c{color(s["outlineColor"])}\\3a{alpha(s["textOpacity"])}\\1c{color(s["color"])}\\1a{alpha(s["textOpacity"])}'
            if s['animation']=='highlight':
                w=c['words'][run['index']];a=max(0,round((w['start']-c['start'])*1000));b=max(a+1,round((w['end']-c['start'])*1000));tags+=f'\\t({a},{a+1},\\1c{color(s["highlightColor"])})\\t({b},{b+1},\\1c{color(s["color"])})'
            if s['textOpacity']:event(2,tags,text)
    return header
