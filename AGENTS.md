# The Bake Box — Agent Rules

## Frontend changes
- ALWAYS load and follow the `bake-box-design-system` skill (`.opencode/skills/bake-box-design-system/SKILL.md`) before making any frontend, UI, CSS, modal, or component change in this repo.

## Delegation workflow
- DeepSeek (`opencode/deepseek-v4.1-flash-free`) is the lead model for planning, architecture/debugging, and final integration/review.
- Parallel subagents MUST NEVER edit the same file at the same time. The lead assigns explicit, disjoint file ownership before dispatch. Overlapping work is serialized or kept in the lead.
- Read-only subagents (`scout`, `reviewer`) may run in parallel only on a frozen tree. Never run typecheck/tests/build against files while a worker is editing them.
- `worker-builder` edits only its assigned files. `reviewer` runs after writers finish. DeepSeek performs final integration and verification.
- Every agent `provider/model` ID MUST come from the models already available in the current OpenCode setup and visible in the runtime model catalog. Never guess a model ID or leave a subagent model unset when a specific smaller model is required.
