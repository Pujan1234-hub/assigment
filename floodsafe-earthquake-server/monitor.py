"""FloodSafe Nepal post-event monitoring. Dry-run by default; never predicts earthquakes."""
import asyncio, hashlib, json, logging, math, os, re, sqlite3, time
from dataclasses import dataclass, asdict
from datetime import datetime, timezone, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
import aiohttp
from bs4 import BeautifulSoup
from shapely.geometry import shape, Point
from shapely import make_valid
from shapely.ops import unary_union

LOG=logging.getLogger("floodsafe-quake")
NPT=ZoneInfo("Asia/Kathmandu")
USGS="https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"
EMSC="https://www.seismicportal.eu/fdsnws/event/1/query"
EMSC_WS="wss://www.seismicportal.eu/standing_order/websocket"
NEMRC="https://www.seismonepal.gov.np/en/earthquakes"
MAX_AGE=7200
# Source matching deliberately excludes same-provider distinct IDs to preserve aftershocks.
@dataclass(frozen=True)
class Event:
    source: str
    source_id: str
    at: int
    lat: float
    lon: float
    mag: float
    depth: float | None=None
    mmi: float | None=None
    place: str=""
    updated: int | None=None

def epoch(value):
    if isinstance(value,(int,float)): return int(value/1000 if value>10**11 else value)
    dt=datetime.fromisoformat(str(value).replace("Z","+00:00"))
    if dt.tzinfo is None: dt=dt.replace(tzinfo=timezone.utc)
    return int(dt.timestamp())

def finite(v):
    try:
        n=float(v)
        return n if math.isfinite(n) else None
    except (TypeError,ValueError): return None

def normalize_geo(feature, source):
    p=feature["properties"]
    if source=="USGS" and p.get("type")!="earthquake": return None
    xy=(feature.get("geometry") or {}).get("coordinates",[])
    lon=finite(p.get("lon",xy[0] if len(xy)>1 else None))
    lat=finite(p.get("lat",xy[1] if len(xy)>1 else None))
    mag=finite(p.get("mag"))
    sid=str(p.get("unid") or feature.get("id") or p.get("source_id") or "").strip()
    if not sid or None in (lat,lon,mag): return None
    depth=finite(p.get("depth",xy[2] if len(xy)>2 else None))
    return Event(source,sid,epoch(p["time"]),lat,lon,mag,depth,
        finite(p.get("mmi")) if source=="USGS" else None,
        str(p.get("place") or p.get("flynn_region") or "")[:160],
        epoch(p["updated"]) if p.get("updated") else None)

def normalize_nemrc(html):
    soup=BeautifulSoup(html,"html.parser")
    out=[]
    for row in soup.select("table tr"):
        cells=[c.get_text(" ",strip=True) for c in row.select("td")]
        if len(cells)<7: continue
        date=re.search(r"AD:\s*(\d{4}-\d{2}-\d{2})",cells[1])
        local=re.search(r"Local:\s*(\d{2}:\d{2}:\d{2})",cells[2])
        utc=re.search(r"UTC:\s*(\d{2}:\d{2}:\d{2})",cells[2])
        if not date or not local: continue
        try:
            dt=datetime.fromisoformat(date.group(1)+"T"+local.group(1)).replace(tzinfo=NPT)
            # Reject internally inconsistent publication records rather than inventing origin times.
            if utc and dt.astimezone(timezone.utc).strftime("%H:%M:%S")!=utc.group(1): continue
            lat,lon=finite(cells[3]),finite(cells[4])
            magnitude=re.search(r"\d+(?:\.\d+)?",cells[5])
            if lat is None or lon is None or not magnitude: continue
            at=int(dt.timestamp())
            sid=hashlib.sha256(f"{at}:{lat}:{lon}".encode()).hexdigest()[:32]
            out.append(Event("NEMRC",sid,at,lat,lon,float(magnitude.group()),place=cells[6][:160]))
        except (ValueError,OverflowError): continue
    return out

def boundary(path):
    data=json.loads(Path(path).read_text())
    features=data["features"]
    if len(features)<50: raise ValueError("Nepal district polygon data missing")
    # Repair self-intersections in the original district geometry before union.
    # Keep polygonal areas only: collapsed line/point artifacts must not qualify
    # as Nepal epicentres. Never substitute a bounding box or buffer outward.
    def polygon_parts(geometry):
        if geometry.geom_type == "Polygon":
            if not geometry.is_empty and geometry.area > 0:
                yield geometry
        elif geometry.geom_type in ("MultiPolygon", "GeometryCollection"):
            for part in geometry.geoms:
                yield from polygon_parts(part)
    polygons=[]
    district_count=0
    for feature in features:
        if not feature.get("geometry"):
            continue
        district=shape(feature["geometry"])
        if not district.is_valid:
            LOG.warning("Repairing invalid district polygon topology")
            district=make_valid(district)
        parts=list(polygon_parts(district))
        if not parts:
            raise ValueError("District boundary has no usable polygon area")
        polygons.extend(parts)
        district_count+=1
    if district_count<50:
        raise ValueError("Insufficient valid Nepal district polygons")
    result=unary_union(polygons)
    if result.is_empty or not result.is_valid or result.geom_type not in ("Polygon","MultiPolygon"):
        raise ValueError("Invalid Nepal polygon union")
    return result

def distance(a,b):
    x=math.radians(a.lat-b.lat); y=math.radians(a.lon-b.lon)
    h=math.sin(x/2)**2+math.cos(math.radians(a.lat))*math.cos(math.radians(b.lat))*math.sin(y/2)**2
    return 6371*2*math.asin(math.sqrt(min(1,max(0,h))))

def equivalent(a,b):
    if a.source==b.source: return a.source_id==b.source_id
    return abs(a.at-b.at)<=45 and distance(a,b)<=35 and abs(a.mag-b.mag)<=0.7

def valid(e,polygon,now):
    return (e is not None and 0<=now-e.at<=MAX_AGE and -90<=e.lat<=90
            and -180<=e.lon<=180 and 0<=e.mag<=10 and polygon.covers(Point(e.lon,e.lat)))

class Store:
    def __init__(self,path):
        self.db=sqlite3.connect(path)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("CREATE TABLE IF NOT EXISTS observations(source TEXT, sid TEXT, event_id TEXT, payload TEXT, at INTEGER, PRIMARY KEY(source,sid))")
        self.db.execute("CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY, payload TEXT, sent INTEGER DEFAULT 0)")
        self.db.commit()
    def ingest(self,e):
        key=self.db.execute("SELECT event_id FROM observations WHERE source=? AND sid=?",(e.source,e.source_id)).fetchone()
        if key: return key[0],False
        matches=self.db.execute("SELECT event_id,payload FROM observations WHERE at BETWEEN ? AND ?",(e.at-45,e.at+45)).fetchall()
        # Never merge two distinct IDs reported by the same agency into one cluster.
        clusters={}
        for eid,raw in matches: clusters.setdefault(eid,[]).append(Event(**json.loads(raw)))
        candidates=[eid for eid,records in clusters.items() if not any(r.source==e.source for r in records)
                    and any(equivalent(e,r) for r in records)]
        fresh=len(candidates)!=1
        eid=hashlib.sha256(f"{e.source}:{e.source_id}".encode()).hexdigest()[:32] if fresh else candidates[0]
        with self.db:
            self.db.execute("INSERT INTO observations VALUES(?,?,?,?,?)",(e.source,e.source_id,eid,json.dumps(asdict(e)),e.at))
            if fresh:self.db.execute("INSERT OR IGNORE INTO outbox(id,payload) VALUES(?,?)",(eid,json.dumps(asdict(e))))
        return eid,fresh
    def pending(self):
        return self.db.execute("SELECT id,payload FROM outbox WHERE sent=0").fetchall()
    def delivered(self,eid):
        with self.db:self.db.execute("UPDATE outbox SET sent=1 WHERE id=?",(eid,))
    def prune(self,now):
        with self.db:
            self.db.execute("DELETE FROM observations WHERE at<?",(now-3*86400,))
            self.db.execute("DELETE FROM outbox WHERE sent=1 AND id NOT IN (SELECT event_id FROM observations)")

class Monitor:
    def __init__(self,store,polygon):
        self.store,self.polygon=store,polygon
        self.live=os.getenv("FLOODSAFE_QUAKE_SEND","0")=="1"
        self.topic=os.getenv("FLOODSAFE_QUAKE_TOPIC","floodsafe-earthquake-v101-internal")
        self.creds=None
        self.fcm_validated=False
        raw=os.getenv("FIREBASE_SERVICE_ACCOUNT","").strip()
        if self.topic!="floodsafe-earthquake-v101-internal":
            raise ValueError("This staging worker is restricted to its internal topic")
        if raw:
            try:
                from google.oauth2 import service_account
                self.creds=service_account.Credentials.from_service_account_info(
                    json.loads(raw),scopes=["https://www.googleapis.com/auth/firebase.messaging"])
                if self.creds.project_id!="floodsafe-nepal":
                    raise ValueError("Wrong Firebase project")
            except Exception:
                self.creds=None
                LOG.error("Firebase credential could not be initialized; details withheld")
        if not self.creds:LOG.warning("FCM credentials unavailable; public and internal delivery disabled")
        if self.live and self.creds is None:
            raise ValueError("Cannot enable sending without a valid staging credential")
        LOG.info("Earthquake worker mode: %s", "INTERNAL TOPIC ONLY" if self.live else "DRY RUN / NO DELIVERY")
    async def validate_fcm(self,session):
        if self.creds is None:return False
        try:
            from google.auth.transport.requests import Request
            if not self.creds.valid:await asyncio.to_thread(self.creds.refresh,Request())
            # validate_only never delivers a message. Old timestamp also fails
            # the Android freshness guard, even if a payload were accidentally replayed.
            data={"kind":"earthquake_v101","event_id":"validation-only","source":"USGS","source_id":"validation-only",
                  "occurred_at":"0","lat":"27.7172","lon":"85.3240","magnitude":"4.5","depth_km":"10",
                  "mmi":"","epicentre":"SYNTHETIC VALIDATION ONLY","catalogue_only":"true"}
            payload={"validate_only":True,"message":{"topic":self.topic,"data":data,"android":{"priority":"high","ttl":"300s"}}}
            url=f"https://fcm.googleapis.com/v1/projects/{self.creds.project_id}/messages:send"
            async with session.post(url,json=payload,headers={"Authorization":"Bearer "+self.creds.token}) as response:
                self.fcm_validated=response.status==200
                LOG.info("FCM validate-only HTTP %s; no notification delivered",response.status)
        except Exception:
            self.fcm_validated=False
            LOG.warning("FCM validation unavailable; no notification delivered")
        return self.fcm_validated
    async def fcm_health(self,session):
        while True:
            await self.validate_fcm(session)
            await asyncio.sleep(300)
    def accept(self,e):
        if valid(e,self.polygon,int(time.time())):
            eid,fresh=self.store.ingest(e)
            if fresh:LOG.info("Accepted %s earthquake %s",e.source,eid)
    async def get(self,session,url,params=None,headers=None,text=False):
        async with session.get(url,params=params,headers=headers) as response:
            if response.status==204:return None
            response.raise_for_status()
            return await response.text() if text else await response.json(content_type=None)
    async def poll(self,session,source,interval):
        delay=interval
        while True:
            try:
                if source=="NEMRC":
                    html=await self.get(session,NEMRC,text=True)
                    for e in normalize_nemrc(html):self.accept(e)
                else:
                    params=None
                    if source=="EMSC":
                        params={"format":"json","starttime":datetime.fromtimestamp(time.time()-MAX_AGE,timezone.utc).strftime("%Y-%m-%dT%H:%M:%S"),
                                "minlatitude":26,"maxlatitude":31,"minlongitude":79,"maxlongitude":89,"limit":1000}
                    result=await self.get(session,USGS if source=="USGS" else EMSC,params)
                    for row in (result or {}).get("features",[]):
                        try:self.accept(normalize_geo(row,source))
                        except (KeyError,TypeError,ValueError,IndexError):continue
                LOG.info("%s catalogue fetch succeeded",source)
                delay=interval
            except Exception:
                LOG.exception("%s source temporarily unavailable",source)
                delay=min(1800,max(interval,delay*2))
            await asyncio.sleep(delay)
    async def websocket(self,session):
        delay=5
        while True:
            try:
                async with session.ws_connect(EMSC_WS,heartbeat=15,receive_timeout=90) as ws:
                    LOG.info("EMSC websocket connected")
                    delay=5
                    async for msg in ws:
                        if msg.type!=aiohttp.WSMsgType.TEXT:continue
                        try:
                            doc=json.loads(msg.data)
                            if doc.get("action") not in ("create","update"):continue
                            self.accept(normalize_geo(doc["data"],"EMSC"))
                        except (KeyError,TypeError,ValueError,IndexError):continue
            except Exception:LOG.exception("EMSC websocket disconnected")
            await asyncio.sleep(delay)
            delay=min(300,delay*2)
    async def dispatch(self,session):
        while True:
            try:
                now=int(time.time());self.store.prune(now)
                for eid,raw in self.store.pending():
                    e=Event(**json.loads(raw))
                    if not valid(e,self.polygon,now):
                        self.store.delivered(eid);continue
                    if not self.live:
                        LOG.info("DRY RUN: would send %s (%s)",eid,e.source)
                        self.store.delivered(eid);continue
                    if not self.fcm_validated:
                        continue
                    from google.auth.transport.requests import Request
                    if not self.creds.valid:await asyncio.to_thread(self.creds.refresh,Request())
                    data={"kind":"earthquake_v101","event_id":eid,"source":e.source,"source_id":e.source_id,
                          "occurred_at":str(e.at*1000),"lat":str(e.lat),"lon":str(e.lon),"magnitude":str(e.mag),
                          "depth_km":"" if e.depth is None else str(e.depth),"mmi":"" if e.mmi is None else str(e.mmi),
                          "epicentre":e.place,"catalogue_only":"true"}
                    payload={"message":{"topic":self.topic,"data":data,"android":{"priority":"high","ttl":"300s"}}}
                    url=f"https://fcm.googleapis.com/v1/projects/{self.creds.project_id}/messages:send"
                    async with session.post(url,json=payload,headers={"Authorization":"Bearer "+self.creds.token}) as response:
                        response.raise_for_status()
                    self.store.delivered(eid)
            except Exception: LOG.exception("Dispatch delayed; persistent outbox retained")
            await asyncio.sleep(2)

async def main():
    logging.basicConfig(level=logging.INFO)
    root=Path(__file__).resolve().parent
    polygon=boundary(os.getenv("FLOODSAFE_NEPAL_BOUNDARY",str(root.parent/"floodsafe-nepal/v24/nepal-districts.geojson")))
    monitor=Monitor(Store(os.getenv("FLOODSAFE_QUAKE_DB","quake-state.sqlite3")),polygon)
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=25),
        headers={"User-Agent":"FloodSafeNepal/1.0.1 (pjbuilts.com; post-event catalogue)"}) as session:
        jobs=[monitor.poll(session,"USGS",60),monitor.poll(session,"EMSC",300),monitor.websocket(session),monitor.dispatch(session),monitor.fcm_health(session)]
        # NEMRC does not publish a documented automation cadence. Enable only
        # when operator has confirmed permission/rate with the provider.
        if os.getenv("NEMRC_POLL_ENABLED","0")=="1":
            jobs.append(monitor.poll(session,"NEMRC",max(300,int(os.getenv("NEMRC_INTERVAL_SECONDS","300")))))
        await asyncio.gather(*jobs)
if __name__=="__main__":asyncio.run(main())
