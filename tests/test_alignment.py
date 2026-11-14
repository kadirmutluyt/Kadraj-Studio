from pathlib import Path
import tempfile
import unittest

from engine.alignment import assess, normalized, read_text, validate_text, reference_matches, retry_invalid
from engine.subtitles import validate_cues


def fixture(text, speed=1):
    raw = [dict(word=' '+w, start=i*.4/speed, end=(i*.4+.3)/speed, probability=.9) for i,w in enumerate(text.split())]
    heard = [dict(text=w['word'], start=w['start'], end=w['end']) for w in raw]
    return raw, heard


class AlignmentTests(unittest.TestCase):
    def test_asr_split_suffixes_are_not_missing_words(self):
        raw = [dict(word=' Ronaldo’nun',start=0,end=.5,probability=.9),dict(word=' golü!',start=.5,end=.9,probability=.9)]
        heard = [dict(text='Ronaldo',start=0,end=.3),dict(text="'nun",start=.3,end=.5),dict(text='golü',start=.5,end=.9)]
        result = assess('Ronaldo’nun golü!',raw,heard,2)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['coverage'],1)
        self.assertEqual(result['extraSpeech'],[])
        self.assertEqual(result['words'][0]['text'],'Ronaldo’nun')

    def test_reference_match_does_not_accept_substring_inside_other_word(self):
        self.assertEqual(reference_matches(['da'],[dict(text='idmanda')]),[])
        self.assertEqual(reference_matches(['gol'],[dict(text='golcü')]),[])

    def test_retry_uses_acoustic_result_and_keeps_original_on_failure(self):
        raw,_ = fixture('Futbol biraz da böyle bir şey işte.')
        broken=[dict(w) for w in raw]
        broken[2]['end']=broken[2]['start']
        calls=[]
        def realign(a,b,text):
            calls.append((a,b,text))
            return raw
        fixed,count=retry_invalid(broken,4,realign)
        self.assertEqual(count,1)
        self.assertEqual(fixed,raw)
        self.assertEqual(len(calls),1)
        for replacement in (broken,raw[:-1]):
            unchanged,count=retry_invalid(broken,4,lambda *args:replacement)
            self.assertEqual(unchanged,broken)
            self.assertEqual(count,0)

    def test_turkish_names_punctuation_and_speeds(self):
        text = 'İlkay Gündoğan, Fenerbahçe’ye karşı oynuyor. Iğdır, Beşiktaş ve Çağlar Söyüncü!'
        for speed in (.65, 1, 1.6):
            for count in (2, 3):
                with self.subTest(speed=speed, count=count):
                    raw, heard = fixture(text, speed)
                    result = assess(text, raw, heard, 20, count)
                    self.assertEqual(result['status'], 'ok')
                    self.assertEqual([w['text'] for w in result['words']], text.split())
                    self.assertTrue(all(len(c['text'].split()) <= count for c in result['cues']))
                    validate_cues(result['cues'], 20)
                    self.assertEqual(result['words'][2]['start'], round(.8/speed, 3))

    def test_piece_mapping_preserves_apostrophe_and_diacritics(self):
        raw = [dict(word=t,start=a,end=b,probability=.9) for t,a,b in [(' Beşik',0,.2),('taş',.2,.4),('’ın',.4,.5),(' golü!',.6,.9)]]
        heard = [dict(text='Beşiktaşın',start=0,end=.5),dict(text='golü',start=.6,end=.9)]
        result = assess('Beşiktaş’ın golü!',raw,heard,2)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['words'][0],dict(start=0,end=.5,text='Beşiktaş’ın'))
        self.assertEqual(normalized('İLKAY IĞDIR'), 'ilkayığdır')

    def test_no_timestamp_invention_for_missing_words(self):
        raw, heard = fixture('Arda Güler gol attı.')
        for invalid in (None,float('nan'),float('inf'),-1):
            with self.subTest(invalid=invalid):
                raw[1]['start']=invalid
                result=assess('Arda Güler gol attı.',raw,heard,5)
                self.assertEqual(result['status'],'failed')
                self.assertEqual(result['cues'],[])
                self.assertIsNone(result['alignedWords'][1]['start'])

    def test_zero_overlap_outside_and_omitted_words(self):
        for change in ('zero','overlap','outside','missing'):
            raw, heard = fixture('Arda Güler gol attı.')
            if change=='zero': raw[1]['end']=raw[1]['start']
            if change=='overlap': raw[1]['start']=0
            if change=='outside': raw[-1]['end']=20
            if change=='missing': raw.pop(1)
            result=assess('Arda Güler gol attı.',raw,heard,5)
            self.assertEqual(result['status'],'failed',change)
            self.assertEqual(len(result['alignedWords']),4)
            self.assertEqual(result['words'],[])

    def test_wrong_transcript_and_silence_fail(self):
        raw,_ = fixture('Fenerbahçe çok güzel oynadı.')
        for heard in ([],fixture('Bugün hava yağmurlu olacak.')[1]):
            result=assess('Fenerbahçe çok güzel oynadı.',raw,heard,10)
            self.assertEqual(result['status'],'failed')
            self.assertTrue(any(i['code']=='transcript_mismatch' for i in result['issues']))

    def test_one_skipped_word_needs_review_not_silent_success(self):
        text='Arda Güler bugün çok güzel bir gol attı.'
        raw, heard=fixture(text)
        heard.pop(2)
        result=assess(text,raw,heard,10)
        self.assertEqual(result['status'],'needs_review')
        self.assertIn('unconfirmed_word',result['alignedWords'][2]['issues'])
        self.assertEqual(' '.join(w['text'] for w in result['words']),text)

    def test_repeated_word_wrong_occurrence_is_reported(self):
        raw,heard=fixture('Gol gol gol gol!')
        heard[-1].update(start=8,end=9)
        result=assess('Gol gol gol gol!',raw,heard,10)
        self.assertNotEqual(result['status'],'ok')
        self.assertIn('time_disagreement',result['alignedWords'][-1]['issues'])

    def test_low_probability_short_and_long_durations(self):
        raw,heard=fixture('Arda Güler bugün gol attı.')
        raw[0]['probability']=.01
        raw[1]['end']=raw[1]['start']+.02
        raw[-1]['end']=5
        result=assess('Arda Güler bugün gol attı.',raw,heard,6)
        codes={i['code'] for i in result['issues']}
        self.assertTrue({'low_probability','short_word','long_word'} <= codes)
        self.assertEqual(result['status'],'needs_review')

    def test_invalid_text(self):
        for value in ('','   ','!!!','x\x00','x'*30001,'a '*3001,None):
            with self.assertRaises(ValueError): validate_text(value)

    def test_txt_decoding_is_lossless_and_bounded(self):
        root=Path(__file__).resolve().parent.parent/'test-output'
        root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as folder:
            file=Path(folder)/'seslendirme.txt'
            for encoding in ('utf-8','utf-8-sig','utf-16'):
                file.write_text('Çağlar, İrfan ve Iğdır!',encoding=encoding)
                self.assertEqual(read_text(file)['text'],'Çağlar, İrfan ve Iğdır!')
            file.write_bytes(b'\xffinvalid')
            with self.assertRaises(ValueError): read_text(file)
            file.write_bytes(b'a'*120001)
            with self.assertRaises(ValueError): read_text(file)


if __name__ == '__main__': unittest.main()
