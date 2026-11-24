import json,unittest
from pathlib import Path
from engine.alignment import assess
from engine.context_alignment import proposals
class ContextTests(unittest.TestCase):
 def test_real_muci_asr_context_preserves_order_and_source(self):
  data=json.loads(Path('tests/fixtures/muci-asr.json').read_text(encoding='utf8'))
  result=assess(data['text'],[],data['heard'],data['duration'])
  candidates,report=proposals(result,data['heard'])
  self.assertEqual(len(result['alignedWords']),62)
  self.assertGreaterEqual(len(candidates),25)
  indices=sorted(candidates)
  self.assertTrue(all(candidates[a]['end']<=candidates[b]['start'] for a,b in zip(indices,indices[1:])))
  self.assertEqual(candidates[0],dict(start=0.,end=.3))
  self.assertEqual(candidates[2],dict(start=.66,end=1.06))
  self.assertEqual(result['sourceText'],data['text']);self.assertTrue(report)
 def test_interview_and_unspoken_gaps_are_not_substitutions(self):
  text='Arda Güler bugün harika bir gol attı'
  heard=[dict(text=t,start=i*.4,end=i*.4+.3) for i,t in enumerate(text.split())]
  for replacement in ('rakibimiz','hakem'):
   heard[2]['text']=replacement
   result=assess(text,[],heard,4)
   candidates,_=proposals(result,heard)
   self.assertNotIn(2,candidates)
