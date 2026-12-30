# Dashboard controls

Before editing, fetch origin/main and check the branch comparison. Start new
PRs from the latest main in a clean worktree. Preserve unrelated working edits.

Use the shadcn/ui primitives configured in components.json and the shared
controls in components/ui, components/forms and components/feedback. Check
the relevant hi-fi board in docs/design/screens before changing a screen.
Reuse the existing control first. For a missing primitive, run
`pnpm exec shadcn add <component>` from web, review the generated code and
dependencies, and adapt it to the dashboard tokens and accessibility rules.
Keep primitive internals in components/ui. Keep feature logic in the caller.

Do not implement parallel controls, import Radix directly in feature code,
or add native controls to feature screens. Do not rewrite an existing shared
control just to make the CLI overwrite it. Preserve pending states, keyboard
navigation, accessible names and theme behavior. Cover new interactions with
Playwright and compare the result to the hi-fi in both themes.

Run `pnpm lint`, `pnpm typecheck`, focused tests and a production build.
The UI test records existing controls by file and kind. Remove allowances
when migrating them. Never increase the baseline to make a feature pass.
Explain any necessary exception and its accessibility implications in the PR.
