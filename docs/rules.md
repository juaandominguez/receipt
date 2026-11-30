# Writing Receipt Rules

Receipt enforces only rules committed in `rules.lock.yaml`. Candidate extraction never changes the lockfile. It may suggest a check type based on wording, or leave the suggestion empty. Suggestions are heuristic and are not evidence that a rule is enforceable. A reviewer must confirm the source text, choose a deterministic check, set its scope, and own the expected false-positive behavior.

Every rule has a unique ID, a plain-language statement, a repository-relative source file and line, a severity, and one check. The source reference records where the rule came from; it is included in JSON and SARIF output.

## Supported check types

- `required-path`: `check: { type: required-path, path: SECURITY.md }`
- `forbidden-path`: `check: { type: forbidden-path, path: secrets.json }`
- `glob`: `check: { type: glob, pattern: "src/**/*.generated.ts", mode: forbid }`
- `diff-regex`: `check: { type: diff-regex, pattern: TODO, paths: ["src/**"] }`
- `source-requires-test`: `check: { type: source-requires-test, source: "src/**/*.ts", tests: "tests/**/*.test.ts" }`
- `dependency-allowlist`: `check: { type: dependency-allowlist, manifest: package.json, allowed: ["zod", "picomatch"] }`
- `dependency-denylist`: `check: { type: dependency-denylist, manifest: package.json, denied: ["unapproved-package"] }`
- `naming-pattern`: `check: { type: naming-pattern, paths: ["src/**"], pattern: '^[a-z][a-z0-9-]*\\.ts$' }`
- `forbidden-import`: `check: { type: forbidden-import, paths: ["src/**/*.ts"], modules: ["node:child_process"] }`
- `forbidden-call`: `check: { type: forbidden-call, paths: ["src/**/*.ts"], callees: ["eval", "process.exit"] }`

Glob checks operate on changed paths. `required-path` and `forbidden-path` inspect current repository state. Diff regex checks inspect added lines only. Source/test checks need any changed path matching the test glob when a source path changes. Dependency checks inspect `dependencies` and `devDependencies` from a JSON manifest.

Regex expressions are limited to 256 characters. They run in a worker with a 250 ms timeout against at most 10,000 changed lines, 8,192 characters per line, and 8 MiB total input. An invalid expression, timeout, binary file, or limit breach becomes `cannot-verify`.

Structural checks parse the complete contents of changed JavaScript and TypeScript files in a bounded worker. `forbidden-import` compares exact module strings in static imports, TypeScript `import = require()`, re-exports, dynamic `import()`, and literal `require()` calls. `forbidden-call` compares exact identifier or dotted-property call names, such as `eval` or `process.exit`; it does not resolve aliases or computed property names. Scope these checks to source extensions (`.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts`, `.cts`). Syntax errors, unsupported extensions, unreadable files, or safety-limit breaches return `cannot-verify`. Limits are 500 changed source files, 2 MiB per file, 25 MiB total input, a 128 MiB worker heap, and a 10-second worker timeout.

Avoid writing rules that encode subjective style or assumptions about which agent made a change. If no deterministic evidence can support a rule, leave it out of the lockfile until a separately reviewed check type exists.
