# Structural parser for the private prototype

- Status: accepted for the current JavaScript and TypeScript checks
- Date: 2026-12-11
- Scope: `forbidden-import` and `forbidden-call` structural checks in v0.1

## Decision

Use the TypeScript compiler API to parse changed JavaScript and TypeScript files
for the current structural checks. Run parsing in a worker and keep the existing
file-count, source-size, memory, and time limits. Treat syntax errors,
unsupported files, and resource-limit failures as `cannot-verify`.

This records a scoped departure from the product plan's proposed
`web-tree-sitter` parser. It does not choose a parser for future languages or
broader structural rules.

## Why

- The implemented structural rules currently target JavaScript and TypeScript
  syntax, including JSX and TSX. The TypeScript parser accepts those source
  kinds directly.
- The TypeScript package is already a runtime dependency of `@receipt/core`.
- The current rules need syntax-tree nodes and source locations. They do not
  need type checking, symbol resolution, or a parser query language.
- This keeps the current check path within the runtime and dependency set already
  exercised by the Node.js 22/24 CI matrix.

## Trade-offs and limits

- The checks cover JavaScript and TypeScript only; this choice does not satisfy
  a future requirement for Python, Go, Rust, or other languages.
- The checks match exact syntactic module strings and callee names. They do not
  resolve aliases, bindings, or type information, so they must not be described
  as semantic analysis.
- A TypeScript parser upgrade can change parsing behavior. Keep the parser
  version covered by the dependency audit and structural regression suite.
- A multi-language parser adapter may be preferable if validated rules need
  cross-language coverage or if syntax-tree query authoring becomes a product
  requirement.

## Revisit when

Reconsider this choice before adding structural rules for another language,
before claiming language-neutral structural coverage, or if fresh labeled
validation shows the TypeScript parser path cannot meet the required accuracy.
Any replacement must preserve bounded execution, explicit abstention on
unsupported or invalid input, and per-finding source evidence.

## Current implementation

The parser worker is [structural-worker.ts](../../packages/core/src/structural-worker.ts).
The checks and limits are described in [the architecture overview](../../ARCHITECTURE.md)
and [the rule authoring guide](../rules.md).
