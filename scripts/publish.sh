#!/usr/bin/env bash
# Publishes letteredclub.com to the gh-pages branch.
#   /          the landing page (site/)
#   /app/      the real app, built with app/.env (publishable Supabase URL and key only)
#   /demo/     the mock demo, built WITHOUT .env, unlisted
#   /privacy/ /terms/ /support/   from app/public
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/app"
cp app.json /tmp/app.json.bak
restore() { cp /tmp/app.json.bak "$ROOT/app/app.json"; [ -f /tmp/lettered.env.bak ] && mv /tmp/lettered.env.bak "$ROOT/app/.env" || true; }
trap restore EXIT

setbase() { python3 - "$1" <<'PY'
import json,sys
p='app.json';d=json.load(open(p));d['expo']['experiments']['baseUrl']=sys.argv[1];json.dump(d,open(p,'w'),indent=2);open(p,'a').write('\n')
PY
}

rm -rf /tmp/dist-live /tmp/dist-demo
echo "building /app (live)"
setbase /app
npx expo export -p web --output-dir /tmp/dist-live >/dev/null 2>&1
echo "building /demo (mock, no .env)"
mv .env /tmp/lettered.env.bak
setbase /demo
npx expo export -p web --output-dir /tmp/dist-demo >/dev/null 2>&1
mv /tmp/lettered.env.bak .env

URL="$(grep '^EXPO_PUBLIC_SUPABASE_URL=' "$ROOT/app/.env" | cut -d= -f2)"
[ -n "$URL" ] || { echo "STOP: no EXPO_PUBLIC_SUPABASE_URL in app/.env"; exit 1; }
if grep -rqF "$URL" /tmp/dist-demo; then echo "STOP: the demo build contains the project URL"; exit 1; fi
grep -rqF "$URL" /tmp/dist-live || { echo "STOP: the live build is missing the project URL"; exit 1; }

cd "$ROOT"
git fetch -q origin gh-pages
W=/tmp/ghp; rm -rf "$W"
git worktree add -B gh-pages "$W" origin/gh-pages >/dev/null 2>&1
cd "$W"
git rm -rqf . >/dev/null 2>&1 || true; git clean -fdq
cp -R "$ROOT/site/." .
mkdir app demo
cp -R /tmp/dist-live/. app/
cp -R /tmp/dist-demo/. demo/
for p in privacy terms support; do cp -R "/tmp/dist-live/$p" "$p"; done
cp /tmp/dist-live/site.css site.css
sed -i.bak 's#<head>#<head><meta name="robots" content="noindex">#' demo/index.html && rm demo/index.html.bak
# Unknown paths: deep links into the app or demo land on their front door, anything else on the landing page.
cat > 404.html <<'HTML'
<!doctype html><meta charset="utf-8"><title>lettered</title><meta name="viewport" content="width=device-width,initial-scale=1">
<body style="background:#0C0C0B"><script>
var p=location.pathname;
location.replace(p.indexOf('/demo/')===0?'/demo/':p.indexOf('/app/')===0?'/app/':'/');
</script></body>
HTML
printf 'User-agent: *\nDisallow: /demo/\nDisallow: /app/\n' > robots.txt
printf 'letteredclub.com\n' > CNAME
touch .nojekyll
git add -A
git commit -qm "Publish letteredclub.com

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
git push origin gh-pages 2>&1 | tail -1
cd "$ROOT" && git worktree remove "$W" --force
echo done
