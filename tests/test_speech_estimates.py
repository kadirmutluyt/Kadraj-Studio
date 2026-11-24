import unittest
from engine.speech_estimates import estimate_gaps
from engine.alignment import assess

TEXT="Ernest Muçi, Liverpool'a transfer olmak için Salah'tan torpil istedi! Arnavutluk Milli Takımı'yla Finlandiya karşısında gol atan Trabzonsporlu Muçi, maçın ardından kariyer hedeflerini anlattı. Bir gün Avrupa'nın en büyük beş liginden birinde oynamak istediğini söyleyen Muçi, Liverpool hayalini de gizlemedi. Hatta işi şakaya vurup, Umarım Salah beni Liverpool'a önerir! dedi. Muçi'nin hedefi büyük, referansı da sağlam! 😂 Peki sizce Muçi, Liverpool seviyesine çıkabilir mi?"
class SpeechEstimatesTests(unittest.TestCase):
 def test_ernest_regression_edges_runs_order_and_symbols(self):
  tokens=[t for t in TEXT.split() if t!='😂'];missing=set(range(3))|set(range(10,18))|set(range(len(tokens)-3,len(tokens)))
  words=[dict(index=i,text=t,start=None if i in missing else i*.3,end=None if i in missing else i*.3+.25) for i,t in enumerate(tokens)]
  before=[dict(w) for w in words]
  added,report=estimate_gaps(words,[],len(tokens)*.3,lambda a,b:[(a,b)])
  self.assertEqual(set(added),missing)
  self.assertEqual([w['text'] for w in words],tokens)
  for a,b in zip(before,words):
   if a['start'] is not None:self.assertEqual(a,b)
  result=assess(TEXT,[],[],30)
  self.assertEqual(result['summary']['total'],len(tokens));self.assertEqual(result['nonSpeechSymbols'][0]['text'],'😂')
  print('Ernest synthetic regression:',len(tokens),'words; recovered',len(added),'diagnostics',report)
 def test_silence_interview_and_isolated_unspoken_word_rejected(self):
  for mode in ('silence','interview','break','single'):
   n=1 if mode=='single' else 3
   words=[dict(text='Arda',start=0,end=.3)]+[dict(text='Muçi',start=None,end=None) for _ in range(n)]+[dict(text='gol',start=1.5,end=1.8)]
   heard=[dict(text='rakibimiz',start=.5,end=.8)] if mode=='interview' else []
   spans=[] if mode=='silence' else [(.3,.5),(1,1.5)] if mode=='break' else [(.3,1.5)]
   added,report=estimate_gaps(words,heard,2,lambda a,b:spans)
   self.assertEqual(added,[],mode);self.assertTrue(report)
