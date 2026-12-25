import unittest, tempfile, json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import server as s

class Drill(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        old=s.DB
        self.addCleanup(setattr,s,'DB',old)
        s.DB=Path(tmp.name)/'test.db'
        s.init()
        self.item=dict(zone='Tekkali',token='unique-drill-001',block='B',floor='Roof',count=2,need='Rising water')
    def submit(self,**data):return s.mutate('/api/report',{**self.item,**data},False)
    def action(self,cid,v,act,local=True,**fields):
        return s.mutate('/api/action',dict(id=cid,version=v,action=act,**fields),local)
    def test_retry_and_neighbours(self):
        with ThreadPoolExecutor(6) as ex:
            ids=list(ex.map(lambda _:self.submit(),range(18)))
        self.assertEqual(len(set(ids)),1)
        self.assertNotEqual(ids[0],self.submit(token='unique-drill-002'))
        self.assertEqual(len(s.snapshot(True)['cases']),8)
        with self.assertRaises(s.Problem):self.submit(count=8)
    def test_area_only(self):
        del self.item['block']
        self.submit(count=6)
        self.assertEqual(s.snapshot(True)['cases'][0]['block'],'')
        with self.assertRaises(s.Problem): self.submit(count=7,token='unique-drill-007')
    def test_race(self):
        def ack(_):
            try:self.action(1,1,'ack');return 200
            except s.Problem as error:return error.code
        with ThreadPoolExecutor(2) as ex:self.assertEqual(sorted(ex.map(ack,range(2))),[200,409])
    def test_validation(self):
        for data in [dict(count=0),dict(count=55),dict(zone='Unknown'),dict(floor='2'),dict(count=True),dict(token='')]:
            with self.assertRaises(s.Problem):self.submit(**data)
    def test_operator(self):
        with self.assertRaises(s.Problem) as e:self.action(1,1,'ack',False)
        self.assertEqual(e.exception.code,403)
        with self.assertRaises(s.Problem):self.action(1,1,'confirm',outcome='Rescue confirmed')
    def test_handoff_and_reopen(self):
        i=self.submit()
        self.action(i,1,'ack')
        self.action(i,2,'assign',team='Boat 01')
        self.action(i,3,'assign',team='Boat 02')
        self.action(i,4,'accept')
        with self.assertRaises(s.Problem):self.action(i,5,'confirm')
        self.action(i,5,'confirm',outcome='Handover confirmed')
        s.init()
        r=s.snapshot(False)['cases'][0]
        self.assertEqual((r['stage'],r['team'],len(r['events'])),(4,'Boat 02',6))
        self.action(i,6,'reopen')
        self.assertEqual(s.snapshot(True)['cases'][0]['stage'],0)
    def test_archive(self):
        track_file=s.WEB_DIR/'tracks.json' if (s.WEB_DIR/'tracks.json').is_file() else s.ROOT/'data/tracks.json'
        tracks=json.loads(track_file.read_text())
        self.assertEqual(len(tracks),1852)
        self.assertEqual(sum(len(a[-1]) for a in tracks),57755)
        for _,_,_,pts in tracks:
            self.assertEqual(pts,sorted(pts,key=lambda a:a[0]))
            self.assertTrue(all(0<p[1]<120 and 0<p[2]<=40 for p in pts))
if __name__=='__main__':unittest.main()
