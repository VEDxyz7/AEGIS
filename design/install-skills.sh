#!/bin/sh
# Installs the design skills for the coding agents. Run it in the project folder: sh design/install-skills.sh
# The skills stay on this computer. Git does not see them.
cd "$(dirname "$0")/.." || exit 1
export DO_NOT_TRACK=1 CI=1
failed=""
add() {
  if npx -y skills add "$@" -a claude-code codex -y --copy >/tmp/aegis-skills.log 2>&1 </dev/null; then echo "OK      $1"; else echo "FAILED  $1"; failed=1; fi
}
exclude=$(git rev-parse --git-path info/exclude)
for path in .agents/skills/ .claude/skills/ skills-lock.json .playwright-cli/ .impeccable/; do
  grep -qxF "$path" "$exclude" 2>/dev/null || echo "$path" >> "$exclude"
done
add ./design/aegis-motion
add anthropics/skills --skill frontend-design
add greensock/gsap-skills --skill gsap-core gsap-timeline gsap-scrolltrigger gsap-react gsap-performance
add emilkowalski/skills --skill emil-design-eng animation-performance choreograph review-animations
add CloudAI-X/threejs-skills --skill threejs-fundamentals threejs-shaders threejs-performance
add heydamir/unslop --skill unslop
add microsoft/playwright-cli --skill playwright-cli
if npm install -g @playwright/cli@0.1.27 >/tmp/aegis-skills.log 2>&1; then echo "OK      playwright-cli program"; else echo "FAILED  playwright-cli program"; failed=1; fi

# Chrome DevTools opens its own empty Chrome, so it never sees your MetaMask or your sign-ins.
devtools="npx -y chrome-devtools-mcp@1.17.0 --isolated --no-usage-statistics"
context7="npx -y @upstash/context7-mcp@4.9.20"
found=""
if command -v claude >/dev/null 2>&1; then
  found=1
  claude mcp get chrome-devtools >/dev/null 2>&1 || claude mcp add chrome-devtools -- $devtools >/dev/null
  claude mcp get context7 >/dev/null 2>&1 || claude mcp add context7 -- $context7 >/dev/null
  echo "OK      Claude Code: Chrome DevTools and Context7"
fi
if [ -d "$HOME/.codex" ]; then
  found=1
  config="$HOME/.codex/config.toml"
  touch "$config"
  grep -q '^\[mcp_servers\.chrome-devtools\]' "$config" || printf '\n[mcp_servers.chrome-devtools]\ncommand = "npx"\nargs = ["-y", "chrome-devtools-mcp@1.17.0", "--isolated", "--no-usage-statistics"]\n' >> "$config"
  grep -q '^\[mcp_servers\.context7\]' "$config" || printf '\n[mcp_servers.context7]\ncommand = "npx"\nargs = ["-y", "@upstash/context7-mcp@4.9.20"]\n' >> "$config"
  echo "OK      Codex: Chrome DevTools and Context7"
fi
[ -n "$found" ] || echo "NOTE    Neither Claude Code nor Codex was found, so the two browser and docs tools are not connected."
echo
echo "Skills for Claude Code: $(ls .claude/skills 2>/dev/null | wc -l | tr -d ' ')   for Codex: $(ls .agents/skills 2>/dev/null | wc -l | tr -d ' ')   (16 expected each)"
if [ -n "$failed" ]; then echo "Something failed. Run this again, and send the lines above if it keeps failing."; else echo "Done. Close and reopen your agents, so they see the new skills."; fi
