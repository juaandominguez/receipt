# Performance measurement

The product plan sets two targets: a typical deterministic check under 10 seconds and p95 under 60 seconds for a 500-file diff. The optional local harness measures the complete CLI process against a generated Git repository containing 500 changed files and all eight deterministic check types.

Build the CLI and run:

```sh
pnpm build
node scripts/performance.mjs
```

The harness creates and deletes its fixture under the operating system's temporary directory. It includes Git diff collection, CLI startup, rule evaluation, and receipt writes; it excludes dependency installation and build time. It runs two warmups followed by 15 measured checks and reports Node.js, platform, p50, p95, and maximum runtime. The command exits nonzero when p50 is at least 10 seconds or p95 reaches 60 seconds.

This synthetic load test measures performance only. It does not establish accuracy, customer suitability, or real-world p95 behavior. Record the environment and result when using it; run on the supported Node.js and operating system matrix before treating the target as release evidence.

## Latest local measurement

Run on 2026-11-29 with Node.js 24.22.3 on Linux x64 (AMD Ryzen 7 3700X): 500 changed files, eight deterministic rules, two warmups, and 15 measured checks. The observed p50 was 2.180 seconds; p95 and maximum were 2.302 seconds. Both local timing targets were met. This single synthetic run does not replace the Node.js 22/24 Linux/macOS matrix or customer workload validation.
