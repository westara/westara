#!/bin/sh
# Keep the Vercel build cache under its 1.5 GB limit. Runs after `next build`
# on Vercel only (apps/westara/vercel.json buildCommand), from the repo root.
#
# Vercel caches node_modules (~1 GB on disk, ~0.25 GB uploaded) plus
# <app>/.next/cache. Next 16.3 turns on Turbopack's build cache
# (.next/cache/turbopack/v<next>-<hash>, ~1.4 GB on disk, ~1 GB uploaded).
# After a Next upgrade the old version's folder stays, so the cache doubles and
# Vercel drops all of it ("exceeds limit of 1.50 GB. Invalidating cache").
# This keeps only the current Next version's folder and resets it if it grows
# past TURBOPACK_CACHE_MAX_MB. Never fails the build.
app="${1:-apps/westara}"
dir="$app/.next/cache/turbopack"
# 1600 MB on disk uploads as about 1.23 GB. With node_modules (~0.25 GB)
# that stays under Vercel's 1.50 GB cache limit. A lower cap wipes a full
# cache and the next build compiles cold.
max_mb="${TURBOPACK_CACHE_MAX_MB:-1600}"
log() { echo "[prune-build-cache] $*"; }

if [ ! -d "$dir" ]; then
  log "no Turbopack cache at $dir"
  exit 0
fi
ver="$(cd "$app" && node -p "require('next/package.json').version" 2>/dev/null)"
if [ -z "$ver" ]; then
  log "cannot read Next version; leaving cache as is"
  exit 0
fi

keep=""
for d in $(ls -td "$dir"/*/ 2>/dev/null); do
  d="${d%/}"
  case "$(basename "$d")" in
  "v$ver-"*)
    if [ -z "$keep" ]; then
      keep="$d"
      continue
    fi
    ;;
  esac
  log "removing stale $(basename "$d") ($(du -sm "$d" | cut -f1) MB)"
  rm -rf "$d"
done

size="$(du -sm "$dir" | cut -f1)"
if [ "$size" -gt "$max_mb" ]; then
  log "Turbopack cache ${size} MB > ${max_mb} MB; resetting it"
  rm -rf "$dir"
  size=0
fi
nm="$(du -sm node_modules 2>/dev/null | cut -f1)"
log "Turbopack cache ${size} MB (Next $ver), node_modules ${nm:-?} MB"
exit 0
