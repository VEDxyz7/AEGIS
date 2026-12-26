#!/bin/sh
# Shows whether the polish broke anything. It sends nothing to a public network and changes no project code.
#   sh design/check-backend.sh quick   compares the protected files only (seconds)
#   sh design/check-backend.sh         also runs every test and the build (about 25 minutes)
cd "$(dirname "$0")/.." || exit 1
base=HEAD
for tag in technical-done before-polish; do
  if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then base=$tag; fi
done
failed=""
result() { if [ "$1" = 0 ]; then echo "PASS  $2"; else echo "FAIL  $2"; failed=1; fi; }

same() {
  changed=$( { git diff --name-only "$base" -- "$@"; git ls-files -o --exclude-standard -- "$@"; } | sort -u)
  if [ -z "$changed" ]; then result 0 "Protected files are the same as in $base"
  else result 1 "These protected files changed since $base:"; echo "$changed" | sed 's/^/        /'; fi
}
same contracts simulation zcash-test reference \
  web/app/chain.ts web/app/activity.ts web/app/config.ts web/app/family.ts web/app/joint.ts web/app/shops.ts web/app/shopcode.ts \
  web/app/local-cleartext.ts web/app/simulation.json 'web/app/family/*.ts' web/app/family/encryption-files.json \
  web/app/gifts/open.ts web/app/gifts/receipt.ts web/app/gifts/round.ts \
  web/next.config.ts web/scripts web/public/events web/tests/start-local.mjs web/tests/tunnel-server.mjs web/tests/watch.ts

lost=$(git diff --diff-filter=D --name-only "$base" -- contracts/test web/tests)
[ -z "$lost" ]; result $? "No test file was removed"
if git diff "$base" -- web/tests | grep -qE '^\+.*(test|describe)\.(skip|only|fixme)\('; then result 1 "A test is skipped or runs alone"; else result 0 "No test is skipped"; fi

if [ "$1" != quick ]; then
  run() { # folder, command, name
    log="${TMPDIR:-/tmp}/aegis-$(echo "$3" | tr -c 'a-zA-Z\n' '-').log"
    echo "      $3 is running"
    if (cd "$1" && sh -c "$2") >"$log" 2>&1; then result 0 "$3"; else result 1 "$3. The messages are in $log"; tail -n 25 "$log" | sed 's/^/        /'; fi
  }
  run contracts "npm test" "Contract tests"
  run simulation "npm test" "Simulation tests"
  run web "npm test" "Website tests"
  run web "npm run build" "Website build"
fi
echo
if [ -n "$failed" ]; then echo "RESULT: something is broken. Fix it before you stop."; exit 1; fi
echo "RESULT: everything passed."
