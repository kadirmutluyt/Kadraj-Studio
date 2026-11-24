import copy,unittest
from engine.alignment import assess
from engine.forced_recovery import recover,recovery_windows,project_pieces

TEXT='Arda Güler bugün harika bir gol attı.'
def fixture():
 raw=[dict(word=t,start=i*.4,end=i*.4+.3,probability=.9) for i,t in enumerate(TEXT.split())]
 heard=[dict(text=w['word'],start=w['start'],end=w['end']) for i,w in enumerate(raw) if i!=2]
 return raw,heard,assess(TEXT,[],heard,4)
def runner(raw):
 def align(a,b,text):
  tokens=text.split();start=next(i for i,w in enumerate(raw) if w['word']==tokens[0])
  return copy.deepcopy(raw[start:start+len(tokens)])
 return align
class RecoveryTests(unittest.TestCase):
 def test_original_missing_word_is_recovered_and_existing_times_immutable(self):
  raw,heard,baseline=fixture();original=copy.deepcopy(baseline);calls=[]
  def align(a,b,text):calls.append((a,b,text));return runner(raw)(a,b,text)
  result=recover(baseline,heard,4,align,lambda *a:True)
  self.assertIsNone(baseline['alignedWords'][2]['start']);self.assertEqual(baseline,original)
  self.assertEqual(result['alignedWords'][2]['text'],'bugün');self.assertEqual(result['alignedWords'][2]['start'],.8)
  self.assertEqual(result['recovery']['recovered'],1);self.assertEqual(len(calls),2)
  self.assertTrue(all('bugün' in text and b-a<=12 for a,b,text in calls))
  for old,new in zip(baseline['alignedWords'],result['alignedWords']):
   if old['start'] is not None:self.assertEqual((old['start'],old['end']),(new['start'],new['end']))
 def test_low_probability_zero_duration_silence_and_stability_reject(self):
  for mode in ('probability','zero','silence','unstable','consume_anchor'):
   raw,heard,baseline=fixture();calls=0
   def align(a,b,text):
    nonlocal calls
    calls+=1;out=runner(raw)(a,b,text)
    target=next(w for w in out if w['word']=='bugün')
    if mode=='probability':target['probability']=.1
    if mode=='zero':target['end']=target['start']
    if mode=='unstable' and calls==2:target['end']+=.2
    if mode=='consume_anchor':target['start']=.1
    return out
   result=recover(baseline,heard,4,align,lambda *a:mode!='silence',include_estimates=False)
   self.assertIsNone(result['alignedWords'][2]['start'],mode);self.assertTrue(result['cues'])
   self.assertIn('forced_uncertain',result['alignedWords'][2]['issues'])
 def test_interview_gap_is_not_forced(self):
  raw,heard,baseline=fixture()
  for w in baseline['alignedWords'][3:]:w['start']+=10;w['end']+=10
  self.assertEqual(recovery_windows(baseline,heard,15),[])
  result=recover(baseline,heard,15,lambda *a:self.fail('interview was aligned'),lambda *a:True)
  self.assertIsNone(result['alignedWords'][2]['start'])
 def test_model_failure_or_text_loss_preserves_good_subtitles(self):
  raw,heard,baseline=fixture()
  for callback in (lambda *a:[],lambda *a:(_ for _ in ()).throw(RuntimeError('model unavailable'))):
   result=recover(baseline,heard,4,callback,lambda *a:True)
   self.assertEqual(result['words'],baseline['words']);self.assertEqual(result['status'],'needs_review')
  result=recover(baseline,heard,4,runner(raw),lambda *a:(_ for _ in ()).throw(RuntimeError('VAD unavailable')))
  self.assertEqual(result['words'],baseline['words']);self.assertTrue(any(i['code']=='recovery_unavailable' for i in result['issues']))
 def test_apostrophes_names_and_pieces_preserved(self):
  words=project_pieces(['Ronaldo’nun','golü!'],[dict(word=' Ronaldo',start=0,end=.2,probability=.8),dict(word='’nun',start=.2,end=.4,probability=.7),dict(word=' golü!',start=.4,end=.8,probability=.9)])
  self.assertEqual(words[0]['text'],'Ronaldo’nun');self.assertEqual(words[0]['end'],.4)
  self.assertIsNone(project_pieces(['Vinícius'],[dict(word='Vinicius',start=0,end=1,probability=.9)]))
 def test_no_regions_means_no_model_calls(self):
  baseline=assess(TEXT,[],[],4)
  result=recover(baseline,[],4,lambda *a:self.fail('unrelated audio'),lambda *a:True)
  self.assertEqual(result['status'],'failed');self.assertEqual(result['recovery']['passes'],0)

 def test_estimates_are_anchored_voiced_and_original_words_survive(self):
  for mode in ('valid','silence','interview','no_candidate','unstable'):
   raw,heard,baseline=fixture();raw[2]['probability']=.1;calls=0
   if mode=='interview':heard.append(dict(text='rakibimiz',start=.82,end=1.05))
   def align(a,b,text):
    nonlocal calls
    calls+=1
    if mode=='no_candidate':return []
    out=runner(raw)(a,b,text)
    if mode=='unstable' and calls==2:next(w for w in out if w['word']=='bugün')['end']+=.4
    return out
   result=recover(baseline,heard,4,align,lambda *a:mode!='silence')
   self.assertEqual([w['text'] for w in result['alignedWords']],TEXT.split())
   word=result['alignedWords'][2]
   self.assertEqual(word['timingStatus'],'estimated' if mode=='valid' else 'unassigned')
   self.assertEqual(sum(result['summary'][k] for k in ('reliable','estimated','untimed')),len(TEXT.split()))
   if mode=='valid':
    self.assertEqual((word['start'],word['end']),(.8,1.1))
    self.assertTrue(next(w for w in result['words'] if w['text']=='bugün')['estimated'])
    self.assertTrue(any(c['text']=='bugün' for c in result['cues']))
   for old,new in zip(baseline['alignedWords'],result['alignedWords']):
    if old['start'] is not None:self.assertEqual((old['start'],old['end']),(new['start'],new['end']))
