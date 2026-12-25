#!/usr/bin/env bash
# Checks apps/westara/scripts/ignore-build.sh in a throwaway git repo.
# Run from anywhere: bash apps/westara/scripts/ignore-build.test.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo_root="$(cd "$here/../../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
git init -q
git config user.email t@example.com
git config user.name t
mkdir -p apps/westara/scripts
cp "$here/ignore-build.sh" apps/westara/scripts/
echo base > README.md
git add -A && git commit -qm base

fail=0
# expect <build|skip> <path>: commit a change to <path>, run the ignore step.
expect() {
  local want="$1" path="$2" got
  local prev
  prev="$(git rev-parse HEAD)"
  mkdir -p "$(dirname "$path")"
  echo "$RANDOM" >> "$path"
  git add -A && git commit -qm "touch $path"
  if (cd apps/westara && VERCEL_GIT_PREVIOUS_SHA="$prev" sh scripts/ignore-build.sh); then
    got=skip
  else
    got=build
  fi
  if [ "$got" = "$want" ]; then
    echo "ok   $want  $path"
  else
    echo "FAIL want=$want got=$got  $path"
    fail=1
  fi
}

# Shipped or build inputs: must build.
expect build apps/westara/lib/foo.ts
expect build apps/westara/app/page.tsx
expect build apps/westara/messages/de.json
expect build apps/westara/fixtures/demo/types.ts
expect build apps/westara/db/migrations/0152_x.sql
expect build apps/westara/vercel.json
expect build apps/westara/package.json
expect build apps/westara/public/brand/README.md
expect build packages/marketing-shared/src/copy.ts
expect build packages/billing-shared/src/billing-shared.ts
expect build packages/brand-shared/src/index.ts
expect build packages/deployment-shared/src/mode-shared.ts
expect build packages/entitlements-shared/src/plans-shared.ts
expect build docs/ops.md
expect build docs/adr/0004-btc-watch-only.md
expect build docs/brand/README.md
expect build docs/marketing/pricing-strategy-contract.md
expect build apps/marketing-web/public/brand/README.md
expect build tsconfig.scripts.json
expect build pnpm-lock.yaml
expect build package.json
expect build pnpm-workspace.yaml
expect build .npmrc
expect build scripts/vercel-prune-build-cache.sh

# Every @captain/*-shared production dependency must be on the allowlist.
while IFS= read -r pkg; do
  [ -n "$pkg" ] || continue
  if ! awk -v pkg="$pkg" '
    /^[[:space:]]*#/ { next }
    index($0, "packages/" pkg) { found = 1 }
    END { exit found ? 0 : 1 }
  ' "$here/ignore-build.sh"; then
    echo "FAIL westara ignore missing packages/$pkg"
    fail=1
  fi
done < <(python3 -c '
import json
deps = json.load(open("'"$repo_root"'/apps/westara/package.json"))["dependencies"]
for name in sorted(deps):
    if name.startswith("@captain/") and name.endswith("-shared"):
        print(name[len("@captain/"):])
')

# Every baked docs/ markdown path must build. Other docs must not.
while IFS= read -r rel; do
  [ -n "$rel" ] || continue
  case "$rel" in
    docs/*) expect build "$rel" ;;
  esac
done < <(python3 - "$repo_root" <<'PY'
import re, sys
from pathlib import Path
root = Path(sys.argv[1])
ops = (root / "apps/westara/lib/ops/ops-docs-shared.ts").read_text()
for rel in re.findall(r'file:\s*"([^"]+\.md)"', ops):
    print(f"docs/{rel}")
# Brand Lab docs: private repo only (the public export leaves Brand Lab out).
brand_path = root / "apps/westara/lib/captain/brand-lab/brand-lab-docs-paths-shared.ts"
brand = brand_path.read_text() if brand_path.exists() else ""
for rel in re.findall(
    r'tree:\s*"docs"(?:(?!tree:)[\s\S]){0,200}?under:\s*"([^"]+)"',
    brand,
):
    print(f"docs/{rel}")
PY
)

# Every root script the Vercel build runs, plus its relative imports.
# Extensionless imports (./migrate-deploy-summary) resolve to the real file.
for s in generate-in-app-docs.mts migrate-deploy.mts; do
  expect build "scripts/$s"
  deps="$(grep -oE 'from "\./[^"]+"' "$repo_root/scripts/$s" | sed -E 's/from "\.\/(.*)"/\1/' | sort -u)"
  for dep in $deps; do
    spec=""
    if [ -e "$repo_root/scripts/$dep" ]; then
      spec="scripts/$dep"
    else
      for ext in ts mts js mjs; do
        if [ -e "$repo_root/scripts/$dep.$ext" ]; then
          spec="scripts/$dep.$ext"
          break
        fi
      done
    fi
    if [ -z "$spec" ]; then
      echo "FAIL no file for scripts/$dep imported by $s"
      fail=1
      continue
    fi
    expect build "$spec"
  done
done

# Never shipped: must skip.
expect skip apps/westara/e2e/budget.spec.ts
expect skip apps/westara/test/mocks/x.ts
expect skip apps/westara/lib/foo.test.ts
expect skip apps/westara/components/bar.test.tsx
expect skip packages/billing-shared/src/x.test.ts
expect skip apps/westara/AGENTS.md
expect skip apps/westara/playwright.config.ts
expect skip apps/westara/vitest.unit.config.ts
expect skip docs/archive/old.md
expect skip ops/vercel-alerts-relay/api/index.js
expect skip docs/test-data/x.csv
expect skip docs/engineering/note.md
expect skip docs/sql/x.sql
expect skip docs/invariants.md
expect skip docs/quality-gate.md
expect skip docs/monorepo.md
expect skip docs/brand/masters/note.md
expect skip packages/tsconfig.json
expect skip packages/other-shared/src/index.ts
expect skip scripts/seed-demo-dataset.mts
expect skip .github/workflows/ci.yml
expect skip DONE.md
expect skip apps/marketing-web/app/page.tsx

# Docs the in-app Ops / Brand Lab sheets read must never sit in an excluded folder.
doc_catalogs="$repo_root/apps/westara/lib/ops/ops-docs-shared.ts"
brand_catalog="$repo_root/apps/westara/lib/captain/brand-lab/brand-lab-docs-paths-shared.ts"
[ -f "$brand_catalog" ] && doc_catalogs="$doc_catalogs $brand_catalog"
# shellcheck disable=SC2086 # word-split the catalog list on purpose
for f in $(grep -ohE '(file|under): "[^"]+\.md"' $doc_catalogs |
  sed -E 's/.*"(.*)"/\1/'); do
  case "$f" in
  archive/* | engineering/* | sql/* | test-data/*)
    echo "FAIL in-app doc under excluded docs folder: $f"
    fail=1
    ;;
  esac
done

# Staging always builds, including a commit this ignore list would skip.
prev="$(git rev-parse HEAD)"
echo "$RANDOM" >> README.md
git add -A && git commit -qm "readme only"
if (cd apps/westara && VERCEL_GIT_COMMIT_REF=staging VERCEL_GIT_PREVIOUS_SHA="$prev" sh scripts/ignore-build.sh); then
  echo "FAIL staging should build"
  fail=1
else
  echo "ok   build  (staging)"
fi
if (cd apps/westara && VERCEL_GIT_COMMIT_REF=main VERCEL_GIT_PREVIOUS_SHA="$prev" sh scripts/ignore-build.sh); then
  echo "ok   skip   (main, readme only)"
else
  echo "FAIL main readme should skip"
  fail=1
fi

# WESTARA_FORCE_BUILD=1 builds even when nothing watched changed (env-only change).
if (cd apps/westara && WESTARA_FORCE_BUILD=1 VERCEL_GIT_COMMIT_REF=main VERCEL_GIT_PREVIOUS_SHA="$prev" sh scripts/ignore-build.sh); then
  echo "FAIL WESTARA_FORCE_BUILD=1 should build"
  fail=1
else
  echo "ok   build  (WESTARA_FORCE_BUILD=1, readme only)"
fi

# No previous deploy sha (first deploy of a branch): always build.
if (cd apps/westara && VERCEL_GIT_PREVIOUS_SHA="" sh scripts/ignore-build.sh); then
  echo "FAIL empty VERCEL_GIT_PREVIOUS_SHA should build"
  fail=1
else
  echo "ok   build  (no previous sha)"
fi

# A sha this clone cannot fetch: build (do not skip a deploy we cannot diff).
if (cd apps/westara && VERCEL_GIT_PREVIOUS_SHA="deadbeefdeadbeefdeadbeefdeadbeefdeadbeef" sh scripts/ignore-build.sh); then
  echo "FAIL missing VERCEL_GIT_PREVIOUS_SHA should build"
  fail=1
else
  echo "ok   build  (missing previous sha)"
fi

if ! bash "$repo_root/apps/marketing-web/scripts/ignore-build.test.sh"; then
  fail=1
fi

exit "$fail"
