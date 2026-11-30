# Performance measurement

The product plan sets two targets: a typical deterministic check under 10 seconds and p95 under 60 seconds for a 500-file diff. The optional local harness measures the complete CLI process against a generated Git repository containing 500 changed files and all ten deterministic check types.

Build the CLI and run:

```sh
pnpm build
node scripts/performance.mjs
```

The harness creates and deletes its fixture under the operating system's temporary directory. It includes Git diff collection, CLI startup, rule evaluation, receipt writes, and both structural worker checks over 250 changed TypeScript source files; it excludes dependency installation and build time. It runs two warmups followed by 15 measured checks and reports Node.js, platform, p50, p95, and maximum runtime. The command exits nonzero when p50 is at least 10 seconds or p95 reaches 60 seconds.

This synthetic load test measures performance only. It does not establish accuracy, customer suitability, or real-world p95 behavior. Record the environment and result when using it; run on the supported Node.js and operating system matrix before treating the target as release evidence.

## Latest local measurement

Run on 2026-11-30 with 500 changed files, ten deterministic rules, two warmups, and 15 measured checks. The structural rules parse 250 changed TypeScript source files. The machine is Linux x64 with an AMD Ryzen 7 3700X:

| Node.js |     p50 | p95 / max | Targets |
| ------- | ------: | --------: | ------- |
| 22.23.5 | 2.610 s |   2.679 s | Met     |
| 24.22.3 | 2.639 s |   2.940 s | Met     |

The CI matrix now runs this harness on Node.js 22 and 24 on Linux and macOS after the full quality gate. The two local Linux measurements meet the targets; hosted Linux/macOS results and customer workload validation remain separate evidence.
