# Minimal Receipt Example

This fixture shows a human-approved regex rule and a source-requires-test rule. The demo copies it to a temporary Git repository, commits a clean baseline, adds a deliberate violation, and prints the resulting receipt.

From the Receipt workspace root:

```sh
pnpm build
./scripts/demo.sh
```

The demo writes `receipt.json` and `receipt.sarif` under a new temporary directory and prints that directory path. It does not change this fixture or make network calls.
