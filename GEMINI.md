# Antigravity (Gemini) — Local Execution & OpenCode Delegation Rules

- Also follow `AGENTS.md` and `.opencode/skills/bake-box-design-system/SKILL.md` for all project and frontend design rules.
- **Antigravity handles locally:** codebase inspection, planning, code edits, unit/integration tests, and diffs directly.
- **Delegate to OpenCode via CLI:** whenever a task needs OpenCode's already-connected MCP servers (`cloudflare`, `supabase`, `context7`), OpenCode plugins, or OpenCode-specific workflows (`/plan`, `/ship`, `/wrap`), invoke `opencode run` in the terminal rather than migrating or reconfiguring MCP servers in Antigravity:
  - Example: `opencode run --archived --format json --agent scout "<focused read-only task>"`
  - If `opencode` is not on `PATH`, invoke `C:\Users\abhra\AppData\Local\Programs\ai.opencode.desktop\opencode-cli.exe`.
- **Strict non-overlap:** never let `opencode run` and Antigravity edit the same file at the same time.
- **Read-only by default & safety gate:** treat delegated MCP calls as read-only lookups unless the user explicitly asks for a write, migration, or deploy. Never pass `--auto` for destructive DB changes, git pushes, or production deploys without explicit user approval.
