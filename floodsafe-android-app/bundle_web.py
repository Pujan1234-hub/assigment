"""Copy the FloodSafe UI/data into generated APK assets, retaining relative paths."""
import hashlib
import json
from pathlib import Path
import re
import shutil

project = Path(__file__).resolve().parent
repository = project.parent
destination = project / 'app/build/generated/floodsafe-assets'
if destination.exists():
    shutil.rmtree(destination)
destination.mkdir(parents=True)
for name in ('floodsafe-nepal', 'data'):
    shutil.copytree(repository / name, destination / name,
                    ignore=shutil.ignore_patterns('.*', 'node_modules', '*.map'))
for override in (project / 'android-web').iterdir():
    shutil.copy2(override, destination / 'floodsafe-nepal/v25' / override.name)

# Human Status / human-impact reporting has been removed from the Android product.
# Strip the legacy card and loader from the bundled entry point even if an old source
# fragment is accidentally reintroduced later.
entry = destination / 'floodsafe-nepal/v25/index.html'
entry_text = entry.read_text(encoding='utf-8')
entry_text, removed_cards = re.subn(
    r'<section class="card" id="impact">.*?</section>',
    '',
    entry_text,
    count=1,
    flags=re.S,
)
entry_text = re.sub(
    r'<script src="\./impact-live-v1\.js\?v=\d+" defer></script>',
    '',
    entry_text,
)

# Android WebView treats Cache-Control/Pragma as non-simple CORS request headers.
# Install a tiny fetch guard before the official river runtime so those two headers
# are stripped while cache:'no-store' and the timestamp query continue to prevent
# stale data. This keeps the normal web build untouched.
river_marker = '<script src="./trusted-river-runtime-v3.js'
if river_marker not in entry_text:
    raise SystemExit('Missing trusted river runtime marker in packaged v25 entry')
entry_text = entry_text.replace(
    river_marker,
    '<script src="./android-cors-fetch-fix.js?v=1"></script>\n' + river_marker,
    1,
)
entry.write_text(entry_text, encoding='utf-8')

# Do not package obsolete Human Status routes/runtimes/data in the APK.
for relative in (
    'floodsafe-nepal/v25/impact-live-v1.js',
    'floodsafe-nepal/v25/human-bootstrap.js',
    'floodsafe-nepal/v25/human-current-guard.js',
    'floodsafe-nepal/v25/human-final.js',
    'floodsafe-nepal/v25/human-final-v2.js',
    'floodsafe-nepal/v25/people.html',
    'floodsafe-nepal/v24/v24-people-status.js',
    'data/floodsafe-people-status.json',
):
    (destination / relative).unlink(missing_ok=True)

if 'id="impact"' in entry_text or 'impact-live-v1.js' in entry_text:
    raise SystemExit('Human Status UI is still present in packaged v25 entry')

# Keep the existing foreground river alarm, with accurate permission/lifecycle copy.
flood = destination / 'floodsafe-nepal/v25/flood-only.js'
text = flood.read_text()
text = text.replace('🔔 चेतावनी सक्रिय', '🔔 app खुला हुँदा चेतावनी सक्रिय')
text = text.replace('🔔 Warning Alert ON', '🔔 Alerts ON while app is open')
flood.write_text(text)

# Check every local entry-point reference before Gradle can package a broken shell.
for reference in re.findall(r'(?:src|href)="([^"]+)"', entry.read_text()):
    if reference.startswith(('./', '../')):
        target = (entry.parent / reference.split('?')[0]).resolve()
        if not target.is_relative_to(destination) or not target.is_file():
            raise SystemExit(f'Missing local entry resource: {reference}')
# The native NASA activity must have a complete local page even if PJBUILTS
# or GitHub Pages is unavailable. Satellite images still require internet.
nasa = destination / 'floodsafe-nepal/nasa-local'
for filename in ('satellite.html', 'satellite.js', 'satellite.css', 'monitor.css',
                 'android-language.js', 'language-bridge.js', 'nepal-districts.geojson',
                 'nepal-locations.json'):
    if not (nasa / filename).is_file():
        raise SystemExit(f'Missing bundled NASA asset: {filename}')
if len(json.loads((nasa / 'nepal-districts.geojson').read_text())['features']) != 77:
    raise SystemExit('NASA district inventory incomplete')
for reference in re.findall(r'(?:src|href)="([^"]+)"', (nasa / 'satellite.html').read_text()):
    if reference.startswith(('./', '../')):
        target = (nasa / reference.split('?')[0]).resolve()
        if not target.is_relative_to(destination) or not target.is_file():
            raise SystemExit(f'Missing NASA resource: {reference}')
manifest = {}
for path in sorted(destination.rglob('*')):
    if path.is_file():
        manifest[path.relative_to(destination).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
(destination / 'BUNDLE-SHA256.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(f'Bundled {len(manifest)} files ({sum(p.stat().st_size for p in destination.rglob("*") if p.is_file()):,} bytes). Human Status excluded.')
