# Official data integration — 2026-12-13
## Verified source discovery
- DHM IBF portal: https://ibf.dhm.gov.np/about — describes public APIs under /api/v1 for partner integrations. Exact live flood geometry endpoint and payload were not confirmed; do not guess paths or treat municipal forecasts as reach geometry.
- DHM IBF bulletin archive: https://ibf.dhm.gov.np/bulletins — published local impact bulletins; archives are not active emergency events.
- Technical integration contact: https://ibf.dhm.gov.np/contact — ibf-support@dhm.gov.np.
- BIPAD API: https://bipadportal.gov.np/api/ — current Dell review monitor remains the primary operational intake.
- Boundary candidate: Nepal COD-AB v02, administrative geometry sourced from Survey Department of Nepal and UN Resident Coordinator Office, published by OCHA/HDX, reviewed October 2025: https://gmutantt.gmu.edu/catalog/hdx-07db728a-4f0f-4e98-8eb0-8fa9df61f01c . Obtain exact ADM0 geometry, license, version, checksum and geospatial validation before binding. This is not an affected-flood polygon.
- ICIMOD FFPT: https://servir.icimod.org/application-tools/flash-flood-prediction-tool-nepal/ — modeled forecasts across 12,428 segments; not a substitute for DHM-issued affected-reach approval.
## Required integration evidence
Request official API documentation and redistribution conditions; event ID and update/retraction lifecycle; verified issue/validity timestamps; severity; affected reach geometry or authoritative impact polygon with explicit semantics and CRS; station and reach identifier crosswalk; coverage limitations; official cancellation/all-clear fields and test fixtures. For a polygon rather than a river centerline, use its declared hazard scope, never convert it blindly to a 2 km buffer. Do not silently equate DHM provider IDs and stationSeriesId.
## Release gate
No real affected reach was verified by this research. Do not populate approved registry from the above catalog links. Public delivery stays disabled. The browser local-only preview consent cannot be reused for server enrollment. Before release require separate informed consent, secure deletion/revocation, validated country boundary, trusted event-specific geometry approval, complete end-to-end delivery and retraction verification. No generic browser push to all users. No production service changes in this research update.
