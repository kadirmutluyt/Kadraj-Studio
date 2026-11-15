import copy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from engine.subtitle_styles import DEFAULT,advanced_ass,layout,style
from engine.media import export

class StyleTests(unittest.TestCase):
    def test_style_validation_and_layers(self):
        for invalid in [{'color':'red'},{'fontFamily':'missing-font-name'},{'lineSpacing':float('nan')},{'fontFamily':r'Arial\pos(1,1)'}]:
            with self.assertRaises(ValueError):style(invalid)
        c=dict(start=0,end=1,text='İlkay Gündoğan',words=[dict(start=0,end=.5,text='İlkay'),dict(start=.5,end=1,text='Gündoğan')])
        s=style(dict(paddingX=30,paddingY=20,lineSpacing=1.5,letterSpacing=2,italic=True))
        rendered=advanced_ass([c],s)
        self.assertIn('\\p1',rendered);self.assertIn('\\fsp2',rendered);self.assertIn('\\i1',rendered)
        self.assertIn('İlkay',rendered);self.assertIn('Gündoğan',rendered)
        box=layout(c['text'],s);self.assertGreater(box['width'],60);self.assertAlmostEqual(box['height'],56*1.5+40)
        with self.assertRaises(ValueError):advanced_ass([dict(c,words=[])],dict(animation='highlight'))
        for bad in [None,float('nan'),-.5,.7]:
            broken=copy.deepcopy(c);broken['words'][0]['start']=bad
            with self.assertRaises(ValueError):advanced_ass([broken],dict(animation='highlight'))

    def test_real_mp4_animation_and_srt(self):
        folder=Path('test-output/subtitle-render').resolve();folder.mkdir(parents=True,exist_ok=True)
        source=folder/'source.mp4'
        subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=black:s=270x480:r=10:d=1.5','-c:v','libx264','-pix_fmt','yuv420p',str(source)],check=True)
        cue=dict(id='test',start=0,end=1.5,text='Arda Güler gol!',words=[dict(text='Arda',start=0,end=.5),dict(text='Güler',start=.5,end=1),dict(text='gol!',start=1,end=1.5)])
        cases=[]
        for animation in ['none','pop','fade','slide','highlight']:
            s=style(dict(animation=animation,animationDuration=.5,animationIntensity=.6,fontSize=72,paddingX=20,paddingY=12,backgroundOpacity=.3))
            target=folder/(animation+'.mp4');result=export(source,target,[cue],{'subtitleStyle':s},'mp4',lambda *a:None)
            self.assertTrue(result['verified'])
            frames=[]
            for t in [.1,.6,1.1]:
                pixels=subprocess.check_output(['ffmpeg','-v','error','-ss',str(t),'-i',str(target),'-frames:v','1','-vf','scale=270:480','-pix_fmt','rgba','-f','rawvideo','-'])
                (folder/f'{animation}-{t}.rgba').write_bytes(pixels);frames.append(pixels)
                cases.append(dict(name=f'{animation}-{t}',style=s,cue=cue,time=t))
            if animation!='none':self.assertNotEqual(frames[0],frames[1],animation+' did not animate')
            if animation=='fade':self.assertLess(sum(frames[0][0::4]),sum(frames[1][0::4]))
            if animation=='pop':self.assertLess(sum(v>100 for v in frames[0][0::4]),sum(v>100 for v in frames[1][0::4]))
            if animation=='slide':
                def center(data):
                    points=[i//270 for i,(r,g,b) in enumerate(zip(data[0::4],data[1::4],data[2::4])) if r>120 and g>100 and b<100];return sum(points)/len(points)
                self.assertGreater(center(frames[0]),center(frames[1]))
            if animation=='highlight':
                def white(data):return sum(r>180 and g>180 and b>180 for r,g,b in zip(data[0::4],data[1::4],data[2::4]))
                self.assertGreater(white(frames[0]),20);self.assertGreater(white(frames[1]),20)
        export(source,folder/'text.srt',[cue],{},'srt',lambda *a:None)
        self.assertIn(cue['text'],(folder/'text.srt').read_text(encoding='utf-8-sig'))
        custom=style(dict(fontFamily='Times New Roman',italic=True,bold=False,fontSize=64,color='#FFFFFF',outlineColor='#0000FF',outlineWidth=3,shadowColor='#FF0000',shadowOpacity=.8,shadowX=-6,shadowY=8,backgroundColor='#002244',backgroundOpacity=.6,paddingX=30,paddingY=20,letterSpacing=2,lineSpacing=1.5,align='left',vertical='top',x=120,y=300))
        multiline=dict(cue,text='İlkay Gündoğan\nVinícius Júnior')
        output=folder/'custom.mp4';export(source,output,[multiline],{'subtitleStyle':custom},'mp4',lambda *a:None)
        pixels=subprocess.check_output(['ffmpeg','-v','error','-ss','0.6','-i',str(output),'-frames:v','1','-vf','scale=270:480','-pix_fmt','rgba','-f','rawvideo','-'])
        (folder/'custom-0.6.rgba').write_bytes(pixels);cases.append(dict(name='custom-0.6',style=custom,cue=multiline,time=.6))
        for name,animation,spacing in [('spacingnone','none',0),('spacinghighlight','highlight',0),('spacingtracking','highlight',2),('spacingliteral','none',0)]:
            text='Arda   Güler\u00a0Vinícius\u2009Júnior'
            if name=='spacingliteral':text=r'Arda {Güler} \N gol!'
            sc=dict(cue,text=text,words=[dict(text=w,start=i*.35,end=(i+1)*.35) for i,w in enumerate(text.split())])
            ss=style(dict(fontSize=72,animation=animation,letterSpacing=spacing,outlineWidth=0,backgroundOpacity=0,shadowOpacity=0))
            export(source,folder/(name+'.mp4'),[sc],{'subtitleStyle':ss},'mp4',lambda *a:None)
            cases.append(dict(name=name+'-0.6',style=ss,cue=sc,time=.6,checkSpacing=True))
        (folder/'fixtures.json').write_text(json.dumps(cases,ensure_ascii=False),encoding='utf-8')

if __name__=='__main__':unittest.main()
