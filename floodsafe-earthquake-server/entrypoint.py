"""Initialize the mounted SQLite volume, then run the worker unprivileged."""
import os
import stat
import sys
from pathlib import Path

UID=10001
GID=10001
volume=Path("/data")
db=Path(os.environ.get("FLOODSAFE_QUAKE_DB","/data/quake-state.sqlite3"))
if db.parent != volume or not db.name:
    raise SystemExit("FLOODSAFE_QUAKE_DB must point to a database directly inside /data")
if os.geteuid()==0:
    volume.mkdir(mode=0o700,exist_ok=True)
    # Mounts replace the image directory and its build-time ownership.
    os.chown(volume,UID,GID,follow_symlinks=False)
    os.chmod(volume,0o700)
    for path in (db,Path(str(db)+"-wal"),Path(str(db)+"-shm"),Path(str(db)+"-journal")):
        try:
            st=path.lstat()
        except FileNotFoundError:
            continue
        if not stat.S_ISREG(st.st_mode):
            raise SystemExit("Unexpected database file type: "+path.name)
        os.chown(path,UID,GID,follow_symlinks=False)
        os.chmod(path,0o600)
    os.setgroups([])
    os.setgid(GID)
    os.setuid(UID)
if not os.access(volume,os.W_OK|os.X_OK):
    raise SystemExit("Persistent volume is not writable by worker")
os.umask(0o077)
print("Persistent SQLite volume ready; worker UID="+str(os.geteuid()),flush=True)
os.execv(sys.executable,[sys.executable,"/opt/floodsafe/floodsafe-earthquake-server/monitor.py"])
