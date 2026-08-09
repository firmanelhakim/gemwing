#!/usr/bin/env bash
# Build and publish the game to a static web host.
#
# Configuration lives in `deploy.env` (gitignored) or the environment — see
# deploy.env.example. Nothing about a particular server is baked in here, so
# this script is publishable and reusable as-is.
#
# Publishes by swapping a staged directory into place rather than copying over
# the live one. Two reasons: stale content-hashed bundles from previous builds
# get removed (a plain `cp` only ever adds, so orphans accumulate forever), and
# the swap is near-atomic, so nobody can load a page whose bundle isn't there
# yet. rsync isn't assumed to be installed.
set -euo pipefail

cd "$(dirname "$0")"

# Environment wins over the file, so CI can supply these as secrets without a
# file present while a local checkout just keeps deploy.env around. Note that
# sourcing does the opposite by default — it overwrites whatever the caller
# exported — so the caller's values are saved and reapplied afterwards.
env_dest="${DEPLOY_DEST:-}"
env_url="${DEPLOY_URL:-}"
env_base="${BASE_PATH:-}"

if [ -f deploy.env ]; then
  # shellcheck disable=SC1091
  set -a; . ./deploy.env; set +a
fi

[ -n "$env_dest" ] && DEPLOY_DEST="$env_dest"
[ -n "$env_url" ] && DEPLOY_URL="$env_url"
[ -n "$env_base" ] && BASE_PATH="$env_base"

: "${DEPLOY_DEST:?set DEPLOY_DEST (see deploy.env.example)}"
: "${DEPLOY_URL:?set DEPLOY_URL (see deploy.env.example)}"
BASE_PATH="${BASE_PATH:-/}"

# DEPLOY_DEST is deleted and replaced wholesale, so a typo here is destructive.
# These two guards cost nothing and rule out the cases that would hurt most:
# a relative path resolving somewhere unexpected, and a path shallow enough to
# be a system directory rather than a site root.
case "$DEPLOY_DEST" in
  /*) ;;
  *) echo "DEPLOY_DEST must be an absolute path, got: $DEPLOY_DEST" >&2; exit 1 ;;
esac
if [ "$(echo "$DEPLOY_DEST" | tr -cd / | wc -c)" -lt 3 ]; then
  echo "DEPLOY_DEST looks too shallow to be a site directory: $DEPLOY_DEST" >&2
  echo "It is deleted and replaced on every deploy. Refusing." >&2
  exit 1
fi

STAGE="${DEPLOY_DEST}.staging"
OLD="${DEPLOY_DEST}.old"

BASE_PATH="$BASE_PATH" npm run build

rm -rf "$STAGE" "$OLD"
# The parent must exist for the staging copy — on a first deploy to a new host
# it often doesn't, and the failure otherwise lands on `cp` with a message that
# points at the staging path rather than at the missing directory.
mkdir -p "$(dirname "$DEPLOY_DEST")"
cp -r dist "$STAGE"

# Normalise permissions. Anything that reached dist/ by way of public/ carries
# whatever mode it had on disk, and a file saved by a browser is often mode 700.
# The web server runs as another user, so such a file deploys successfully and
# then serves 403, which looks like a missing file but isn't one.
chmod -R a+rX "$STAGE"

if [ -d "$DEPLOY_DEST" ]; then
  mv "$DEPLOY_DEST" "$OLD"
fi
mv "$STAGE" "$DEPLOY_DEST"
rm -rf "$OLD"

echo "→ ${DEPLOY_URL}"
curl -s -o /dev/null -w "   status %{http_code}\n" "$DEPLOY_URL"

# Check the link-preview image separately. It is referenced only by an og:image
# meta tag, so nothing on the site links to it and a broken one is invisible
# until someone shares the game and gets a blank card back.
og=$(curl -s "$DEPLOY_URL" | grep -o 'property="og:image" content="[^"]*"' | cut -d'"' -f4)
if [ -n "$og" ]; then
  echo "   og:image ${og}"
  curl -s -o /dev/null -w "   status %{http_code}\n" "$og"
fi
