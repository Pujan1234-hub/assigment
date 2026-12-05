import json, tempfile, unittest
from unittest.mock import patch
from datetime import datetime, timezone
from pathlib import Path
from shapely.geometry import box
from monitor import Event, Store, Monitor, normalize_geo, normalize_nemrc, equivalent, valid, boundary

NOW=1800000000
class MonitorTests(unittest.TestCase):
    def event(self, source="USGS", source_id="us1", at=NOW-5, lat=27.7, lon=85.3, mag=4.8):
        return Event(source,source_id,at,lat,lon,mag,10.0)
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.store=Store(Path(self.tmp.name)/"test.sqlite3")
    def tearDown(self):
        self.store.db.close();self.tmp.cleanup()
    def test_accepted_once_and_restart(self):
        e=self.event()
        eid,new=self.store.ingest(e)
        self.assertTrue(new)
        self.assertEqual((eid,False),self.store.ingest(e))
        self.store.db.close()
        self.store=Store(Path(self.tmp.name)/"test.sqlite3")
        self.assertEqual((eid,False),self.store.ingest(e))
        self.assertEqual(1,len(self.store.pending()))
    def test_cross_source_same_event(self):
        eid,_=self.store.ingest(self.event())
        self.assertEqual((eid,False),self.store.ingest(self.event("EMSC","em1",NOW-10,27.71,85.31,4.9)))
        self.assertEqual((eid,False),self.store.ingest(self.event("NEMRC","np1",NOW-12,27.71,85.30,4.7)))
        self.assertEqual(1,len(self.store.pending()))
    def test_distinct_same_agency_aftershock(self):
        self.store.ingest(self.event())
        _,new=self.store.ingest(self.event("USGS","us2",NOW-20,27.71,85.31,4.8))
        self.assertTrue(new)
        self.assertEqual(2,len(self.store.pending()))
    def test_ambiguous_cross_source_is_not_merged(self):
        self.store.ingest(self.event())
        self.store.ingest(self.event("USGS","us2",NOW-20,27.71,85.31,4.8))
        _,new=self.store.ingest(self.event("EMSC","em1",NOW-10,27.71,85.31,4.8))
        self.assertTrue(new)
    def test_freshness_and_polygon(self):
        polygon=box(80,26,88,30)
        self.assertTrue(valid(self.event(),polygon,NOW))
        self.assertFalse(valid(self.event(lat=25.99),polygon,NOW))
        self.assertFalse(valid(self.event(at=NOW-7201),polygon,NOW))
        self.assertFalse(valid(self.event(at=NOW+1),polygon,NOW))
    def test_real_bundled_nepal_boundary(self):
        polygon=boundary(Path(__file__).parent.parent/"floodsafe-nepal/v24/nepal-districts.geojson")
        self.assertTrue(valid(self.event(lat=27.7172,lon=85.324),polygon,NOW))
        # Coordinates deliberately inside the broad bounding rectangle but outside Nepal.
        self.assertFalse(valid(self.event(lat=29.65,lon=87.1),polygon,NOW))
        self.assertFalse(valid(self.event(lat=26.5,lon=81.0),polygon,NOW))
    def test_usgs_geojson(self):
        event=normalize_geo({"id":"u1","properties":{"type":"earthquake","time":NOW*1000,"mag":5.2,"mmi":4.0},
             "geometry":{"coordinates":[85.3,27.7,12.5]}},"USGS")
        self.assertEqual(12.5,event.depth); self.assertEqual(4.0,event.mmi)
        self.assertEqual(NOW,event.at)
    def test_emsc_geojson(self):
        e=normalize_geo({"properties":{"unid":"e1","time":"2027-01-15T00:00:00Z","lat":27.7,"lon":85.3,"mag":4.5,"depth":10,"flynn_region":"NEPAL"}},"EMSC")
        self.assertEqual("e1",e.source_id);self.assertEqual(10,e.depth)
    def test_nemrc_missing_depth_and_conflicting_time(self):
        html="<table><tr><td>1</td><td>BS: 2083-10-01 AD: 2027-01-15</td><td>Local: 05:45:00 UTC: 00:00:00</td><td>27.7</td><td>85.3</td><td>4.5 ML</td><td>Kathmandu</td></tr><tr><td>2</td><td>AD: 2027-01-15</td><td>Local: 06:00:00 UTC: 18:00:00</td><td>27.7</td><td>85.3</td><td>4.5</td><td>Invalid time</td></tr></table>"
        rows=normalize_nemrc(html)
        self.assertEqual(1,len(rows));self.assertIsNone(rows[0].depth)
    def test_outbox_delivery(self):
        eid,_=self.store.ingest(self.event())
        self.store.delivered(eid)
        self.assertEqual([],self.store.pending())
    def test_staging_rejects_other_topics(self):
        with patch.dict("os.environ",{"FLOODSAFE_QUAKE_TOPIC":"nepal-alerts","FLOODSAFE_QUAKE_SEND":"0"},clear=True):
            with self.assertRaises(ValueError):
                Monitor(self.store,box(80,26,88,30))
    def test_dry_run_without_credential(self):
        with patch.dict("os.environ",{"FLOODSAFE_QUAKE_SEND":"0"},clear=True):
            worker=Monitor(self.store,box(80,26,88,30))
            self.assertFalse(worker.live)
            self.assertFalse(worker.fcm_validated)
            self.assertIsNone(worker.creds)
    def test_sending_requires_credential(self):
        with patch.dict("os.environ",{"FLOODSAFE_QUAKE_SEND":"1"},clear=True):
            with self.assertRaises(ValueError):
                Monitor(self.store,box(80,26,88,30))
if __name__=="__main__":unittest.main()
