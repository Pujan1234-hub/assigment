import os, urllib.request, urllib.error, json, base64, io, random, uuid, struct
from PIL import Image
BASE="https://photos.pjbuilts.com"
TOKEN=os.environ["ADMIN_SECRET"]
def api(path, data=None, admin=False):
    h={"User-Agent":"FloodSafeNepal/1.0 CommunityPhotos","Accept":"application/json"}
    if admin: h["Authorization"]="Bearer "+TOKEN
    if data is not None: h["Content-Type"]="application/json"
    req=urllib.request.Request(BASE+path,headers=h,data=None if data is None else json.dumps(data).encode())
    try:
        with urllib.request.urlopen(req,timeout=30) as r:
            return r.status,json.load(r)
    except urllib.error.HTTPError as e:
        print("HTTP",e.code,path,"cf-mitigated",e.headers.get("cf-mitigated","none"),"type",e.headers.get("content-type","none"),flush=True)
        try: print("API error:",json.loads(e.read(4096)).get("error","unknown"),flush=True)
        except Exception: pass
        raise
# Synthetic test only: no real user photo, no publishing to dashboard.
before=api("/api/photos")[1]
marker="CI photo check "+uuid.uuid4().hex[:12]
rng=random.Random(marker)
im=Image.frombytes("RGB",(1920,1080),rng.randbytes(1920*1080*3))
im=im.resize((960,540),Image.Resampling.BILINEAR).resize((1920,1080),Image.Resampling.BICUBIC)
raw=None
for quality in (90,84,76,70,64,55,45):
    buf=io.BytesIO();im.save(buf,format="JPEG",quality=quality)
    candidate=buf.getvalue()
    if len(candidate)<=500*1024-100:
        raw=candidate;break
assert raw is not None
# Simulate an encoder adding an APP2 colour profile; sanitizer must remove it.
meta=b"ICC_PROFILE\x00"+b"synthetic test metadata"
raw=raw[:2]+b"\xff\xe2"+struct.pack(">H",len(meta)+2)+meta+raw[2:]
payload={"photographer":marker,"place":"Synthetic test","district":"Test only","consent":True,"mime":"image/jpeg","image_base64":base64.b64encode(raw).decode()}
id=None
try:
    status,result=api("/api/photos",payload)
    assert status==201 and result["accepted"] is True
    id=result["submission_id"]
    print("UPLOAD_ACCEPTED",len(raw),"bytes; 1920x1080",flush=True)
    rows=api("/api/admin/list",admin=True)[1]["photos"]
    assert any(p["id"]==id and p["photographer"]==marker for p in rows)
    saved=base64.b64decode(api("/api/admin/image?id="+id,admin=True)[1]["image_base64"])
    assert b"synthetic test metadata" not in saved
    with Image.open(io.BytesIO(saved)) as verified:
        verified.load();assert verified.size==(1920,1080)
    assert api("/api/photos")[1]==before,"Unexpected public dashboard change"
    print("PRIVATE_INBOX_AND_IMAGE_OK; public dashboard unchanged",flush=True)
finally:
    if id is not None:
        assert api("/api/admin/action",{"action":"reject","id":id},admin=True)[1]["ok"]
        assert all(p["id"]!=id for p in api("/api/admin/list",admin=True)[1]["photos"])
        print("SYNTHETIC_TEST_REMOVED",flush=True)
