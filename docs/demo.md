# Receipt product demo

The landing page video is a 40-second visual walkthrough of the real `pnpm demo` output. It
shows Receipt initializing a temporary repository, discovering `AGENTS.md`, drafting two rule
candidates, validating an example lockfile, checking a deliberate change, and writing JSON and
SARIF receipts. The video is silent; its transcript is on the page.

## What the demo runs

From the Receipt source checkout, run:

```sh
pnpm install --frozen-lockfile
pnpm demo
```

The command builds the workspace, creates a temporary repository with source, test, and instruction
files, then runs `init`, `discover`, and `extract`. It displays two pending candidates so the review
boundary is visible. For a repeatable, non-interactive demo, it then copies the pre-reviewed example
`rules.lock.yaml` fixture, validates it, creates a clean Git baseline, introduces a deliberate TODO
violation, and runs `check`.

The two expected findings are:

- `no-todo-in-source`, with the added line as evidence.
- `source-change-needs-test`, because the modified source has no matching test-file change.

The command writes `receipt.json` and `receipt.sarif` inside the temporary repository and prints
the directory path. It leaves the Receipt checkout and the caller's repository untouched. The
example lockfile stands in for a maintainer decision only inside this demonstration. On a real
repository, a person must review each candidate and manually add confirmed checks to
`rules.lock.yaml`; extraction does not approve or enforce candidates.

## What the demo does not establish

The demo is a product walkthrough, not an accuracy benchmark or evidence of performance on another
team's code. See the [operator guide](operator-guide.md) for using Receipt on a real repository and
[limitations](limitations.md) for the current prototype boundaries.

## Rebuild the video

After `pnpm install --frozen-lockfile`, install the optional media-rendering dependencies in a
Python environment and run the renderer:

```sh
python -m pip install -r scripts/requirements-demo-video.txt
python scripts/render-demo-video.py
```

The renderer executes `pnpm demo` and refuses to generate the video if the expected findings have
changed. It needs DejaVu Sans fonts installed on the system. It writes the MP4 and poster image
under `site/assets/`.
