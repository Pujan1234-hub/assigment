# FloodSafe Nepal v1.0.1 earthquake worker

Post-event earthquake reports only; never predicts earthquakes or guarantees early warning.

## Run privately
From repository root, use Python 3.12:
```sh
python -m pip install -r floodsafe-earthquake-server/requirements.txt
cd floodsafe-earthquake-server
python -m unittest -v test_monitor
python monitor.py
```
Or build the separate **server** Docker image from repo root:
```sh
docker build -f floodsafe-earthquake-server/Dockerfile -t floodsafe-quake .
docker run --rm -v floodsafe-quake-state:/data floodsafe-quake
```

Use a single continuously running worker and durable SQLite volume. Do not run multiple uncoordinated replicas. Server must have outbound HTTPS/WSS. Do not deploy on a request-only serverless runtime. No Android APK/AAB build or hosting here.

- USGS summary feed: 60 seconds, respecting provider cache cadence.
- EMSC: WebSocket near-real-time, with 300-second bounded-catalogue reconciliation and reconnect backoff.
- NEMRC: HTML catalogue adapter. No documented polling permission or permitted cadence confirmed. Disabled by default. Enable NEMRC_POLL_ENABLED=1 only after provider authorization; set NEMRC_INTERVAL_SECONDS to an approved interval (minimum 300). Internally inconsistent date/time records are rejected; depth absent from catalogue is reported unavailable.
- All reports require the bundled district polygons. Verify dataset provenance/current official boundary before public production.
- Use durable SQLite, distinct source IDs, and cross-provider matching of time (45 seconds), epicentre (35 km), magnitude (0.7). These are provisional engineering tolerances; validate against real same-event/aftershock catalogues. Ambiguous matches are kept separate.
- Push sending is OFF by default. Use fresh staging state and enable FLOODSAFE_QUAKE_SEND=1 only for an approved test on the isolated topic floodsafe-earthquake-v101-internal. Configure FIREBASE_SERVICE_ACCOUNT via the host's secret manager, never in code or chat. Before switching to a production topic, verify actual test-client subscription, physical notifications, correct geographic filtering, and notification latency. Never send synthetic alerts to the public.
- Android receives FCM data-only messages and independently checks Nepal polygons. USGS fallback shares the same on-device guard.
- Measure publication/receipt-to-notification delay; 10–30 seconds is a target only, not a guarantee. USGS updates once per minute; NEMRC may be slower and does not supply publication timestamps. No location-based foreign-event exception.
