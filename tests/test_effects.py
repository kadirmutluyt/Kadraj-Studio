import copy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from engine.effects import validate_stack, preset_file, filters, dust_ass
from engine.media import effects_preview, export, probe, ffmpeg, video_filters


def effect(type_, order=0, **params):
    from engine.effects import SCHEMA
    return dict(id=f'{type_}-{order}', type=type_, enabled=True, order=order,
                parameters={**{k:v[2] for k,v in SCHEMA[type_].items()}, **params})


class EffectTests(unittest.TestCase):
    def test_validation_rejects_unsafe_and_invalid_data(self):
        good=effect('vignette')
        for bad in [None, [dict(good,type='movie=evil')], [dict(good,enabled='yes')],
                    [dict(good,parameters={**good['parameters'],'radius':float('nan')})],
                    [dict(good,parameters={**good['parameters'],'intensity':2})], [good,good], [good]*9]:
            with self.assertRaises(ValueError): validate_stack(bad)
        stack=validate_stack([effect('floating_dust',1),good])
        self.assertEqual([e['type'] for e in stack],['vignette','floating_dust'])

    def test_presets_roundtrip_and_version(self):
        root=Path('test-output');root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as d:
            path=Path(d)/'Türkçe preset.json'
            stack=[effect('vignette'),effect('floating_dust',1)]
            preset_file(path,stack)
            self.assertEqual(preset_file(path)['effects'],stack)
            original=path.read_bytes()
            with self.assertRaises(ValueError):preset_file(path,[dict(stack[0],type='invalid')])
            self.assertEqual(path.read_bytes(),original)
            path.write_text(json.dumps(dict(format='kadraj-effect-stack',version=999,effects=[])))
            with self.assertRaises(ValueError):preset_file(path)

    def test_graph_order_disabled_and_determinism(self):
        root=Path('test-output');root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as d:
            stack=[effect('floating_dust'),effect('vignette',1)]
            graph=filters(stack,d,2)
            self.assertTrue(graph[0].startswith('ass='));self.assertTrue('blend=all_mode=multiply' in graph[1])
            self.assertEqual(dust_ass(stack[0],2),dust_ass(stack[0],2))
            self.assertIn('\\move(',dust_ass(stack[0],2))
            for e in stack:e['enabled']=False
            self.assertEqual(filters(stack,d,2),[])

    def test_real_render_pixels_motion_order_preview_and_export(self):
        root=Path('test-output').resolve();root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='effects ü ',dir=root) as d:
            work=Path(d);source=work/'source.mp4'
            subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=gray:s=108x192:r=5:d=0.8','-f','lavfi','-i','sine=duration=0.8','-c:v','libx264','-c:a','aac','-shortest',str(source)],check=True,capture_output=True)
            def render(stack):
                graph=video_filters('pad',stack,work,.8,108,192)
                return subprocess.check_output(['ffmpeg','-v','error','-i',str(source),'-vf',graph,'-an','-pix_fmt','gray','-f','rawvideo','-'],cwd=work)
            base=render([])
            vig=effect('vignette',intensity=.8,radius=.4,softness=.5)
            v=render([vig]); frame=108*192
            self.assertLess(v[0],base[0]-30)
            self.assertLess(abs(v[96*108+54]-base[96*108+54]),5)
            for key,value in [('radius',.9),('softness',1),('intensity',.2)]:
                alternate=copy.deepcopy(vig);alternate['parameters'][key]=value
                self.assertNotEqual(v,render([alternate]))
            dust=effect('floating_dust',density=120,size=20,opacity=1,speed=5)
            particles=render([dust])
            self.assertNotEqual(base,particles)
            self.assertNotEqual(particles[:frame],particles[frame:2*frame])
            for key,value in [('density',0),('speed',.1),('size',1),('opacity',.1)]:
                alternate=copy.deepcopy(dust);alternate['parameters'][key]=value
                self.assertNotEqual(particles,render([alternate]))
            before=[dict(dust,order=0),dict(vig,order=1)]
            after=[dict(vig,order=0),dict(dust,order=1)]
            self.assertNotEqual(render(before),render(after))
            disabled=[dict(e,enabled=False) for e in after]
            self.assertEqual(base,render(disabled))
            events=[]
            notify=lambda *args:events.append(args)
            preview=effects_preview(source,work/'cache',{},after,notify)
            self.assertTrue(preview['verified']);self.assertEqual(probe(preview['preview'])['width'],540)
            result=export(source,work/'output.mp4',[dict(start=0,end=.8,text='İşte gol!')],{},'mp4',notify,after)
            self.assertTrue(result['verified']);self.assertTrue(probe(result['path'])['hasAudio'])
            rgb=subprocess.check_output(['ffmpeg','-v','error','-i',result['path'],'-frames:v','1','-vf','scale=270:480','-pix_fmt','rgb24','-f','rawvideo','-'])
            # Gray source + white dust cannot produce yellow: these pixels prove
            # the caption is rendered on top, not omitted by the effect pipeline.
            self.assertGreater(sum(r>150 and g>110 and b<80 for r,g,b in zip(rgb[0::3],rgb[1::3],rgb[2::3])),20)
            # Compare the same top region (away from subtitles) after resolution normalization.
            def pixels(path):
                return subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-frames:v','1','-vf','scale=108:192,crop=108:96:0:0','-pix_fmt','gray','-f','rawvideo','-'])
            a,b=pixels(preview['preview']),pixels(result['path'])
            self.assertLess(sum(abs(x-y) for x,y in zip(a,b))/len(a),8)
            self.assertTrue(events)


if __name__=='__main__':unittest.main()
