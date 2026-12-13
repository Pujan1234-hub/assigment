# Station catalog review (not emergency dispatch)

Inputs: arrays from BIPAD river-stations and flood-station endpoints. Requires an exact provider namespace and numeric provider ID match, unique IDs and active catalog entry, plus corrected gauge coordinates within 500 m. The 500 m limit is a conservative review heuristic, NOT the user's 2 km targeting rule. Actual provider identifiers and coordinate format need verification from live records; if namespaces or formats differ the module deliberately returns no match. Output is review-only, never written to affected-segments.json. No actual affected reach has been approved. No live poll, Dell installation, or public push was changed.

Source references: https://www.undrr.org/resource/case-study/impact-based-early-warning-module-nepals-bipad-portal ; https://servir.icimod.org/application-tools/streamflow-prediction-tool-nepal/ ; https://www.hydrology.gov.np/ . These describe impact/forecast tools, not a verified nationwide station-to-affected-reach registry. Seek authoritative event-specific geometry and qualified review before dispatch. For official flood risk, never assume the 2 km rule is an inundation boundary.

Test: node floodsafe-targeted-alerts/catalog-review.test.mjs
