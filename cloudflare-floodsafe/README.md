# FloodSafe station recovery

Deploy from this directory with `npx wrangler deploy`. Verify `/api/floodsafe-dhm-stations?kind=river`, `/api/floodsafe-dhm-stations?kind=rain`, `/api/floodsafe-live-preview?kind=river`, and `/api/floodsafe-station-details?kind=stations` on the workers.dev URL before attaching any production routes. Check station count, timestamps, and upstream verification. Catalogue-only stations must never be represented as live. Do not route unrelated website or notification endpoints to this Worker.
