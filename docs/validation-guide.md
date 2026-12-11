# Private validation guide

This guide supports the private validation stage. It is not permission to conduct outside business activity. Before external interviews, pilot recruitment, public materials, or customer outreach, resolve any applicable employment, outside-activity, and intellectual-property requirements. Do not use employer systems, time, code, repositories, data, vendors, customers, or confidential knowledge.

## Personal workflow check

Use three to five repositories that you own or are authorized to inspect. Prefer non-confidential personal or appropriately licensed public repositories. Use personal equipment and accounts. For each repository:

1. Record a small set of explicit engineering instructions.
2. Select only instructions that can be checked with evidence from changed files.
3. Create controlled compliant and violating changes without involving an agent.
4. Review every candidate and approve only rules with a clear deterministic check.
5. Measure false positives, false negatives, ambiguous cases, abstentions, setup time, and runtime.
6. Record where the rule or evidence is underspecified. Do not convert `cannot-verify` into a pass.

Keep benchmark fixtures in a private, access-controlled location until the source, license, and labels are cleared for redistribution. The runner requires two independent pseudonymous reviewer labels for authorized cases and a distinct adjudicator when labels disagree. See [the benchmark protocol](benchmark.md).

### Initial local setup observation

On 2026-11-30, a single fresh-checkout trial took 7.955 seconds from local Git clone through frozen-lockfile install, build, and the demo's first JSON/SARIF receipt. It ran on Linux x86_64 with Node.js 24.22.3 and pnpm 11.25.0 at commit `19748853ef934bbf66a4c8a285f7de6e1e37d583`. The pnpm store was warm, the clone used a local file URL, and the demo used its prepared example repository; the receipt parsed with two `fail` findings. This is a reproducible local baseline only. It excludes a cold dependency download, manual rule authoring, an unfamiliar operator, and other repositories, so it is not customer onboarding or activation evidence. Repeat on a clean machine and across authorized repositories before drawing broader conclusions.

### Cold dependency-cache checkout and demo observation

On 2026-12-11, a fresh local clone of commit `74d9bf8f4d2a5fdd61f7f15ceec0dac65751399b` ran the frozen install, build, and demo on Linux x86_64 with Node.js 24.22.3 and pnpm 11.25.0. pnpm reported 147 packages downloaded and zero reused. Clone/install/build/demo took 0.056/1.749/4.783/0.245 seconds respectively, 6.833 seconds total. The demo produced parseable JSON and SARIF receipts with the two expected deterministic `fail` findings and no `cannot-verify` outcomes. The clone was local and the operator was familiar with the project; this is a cold dependency-cache engineering observation, not an unfamiliar-user or customer activation result. It did not include Node/pnpm installation or manual rule authoring.

## External problem interviews

The product plan targets 10–15 engineering leaders, platform engineers, and senior developers outside the operator's employer. Conduct interviews only after confirming that this activity is permitted. The purpose is to understand recent behavior and existing workarounds, not to pitch Receipt.

### Opening

Explain that you are researching how teams handle coding-agent changes. Say that you are not asking for confidential examples, source code, customer data, or internal documents. Ask permission before taking notes. Do not record audio unless the participant explicitly agrees and the activity is permitted.

### Questions

Ask about a specific recent event before discussing a product idea:

1. Tell me about the most recent time a coding agent changed code in a way that conflicted with your team's engineering conventions.
2. What happened, and how did the change reach review?
3. How was the issue detected? Who spent time on it, and about how much?
4. What would have happened if the issue had not been caught?
5. Which instruction files or engineering standards does the team maintain? How are they enforced today?
6. Which coding agents and CI checks are in use? What existing tools or scripts have you tried for this problem?
7. How often has a similar issue happened recently? Ask for the participant's own estimate and timeframe.
8. What is the current workaround, and what remains difficult about it?
9. Who would decide whether a control runs on every pull request? Who owns a relevant budget?
10. What would prevent the team from running a deterministic checker in CI?
11. What evidence would the team need before trusting a result to block a merge?
12. Which option would the team prefer to pay for, if any: per repository, contributor, or organization? What does the current budget process look like?
13. What would make a test of an existing workflow worthwhile? Is there a concrete next step the participant is willing and permitted to take?
14. May I follow up about this workflow? If so, what contact method and timing are appropriate?

Do not lead with the Receipt name, feature list, or price card. If the participant has described a recurring problem and asks about a solution, show the prototype only if doing so is permitted, clearly label it as a private prototype, and ask what does not fit their workflow. Treat compliments and hypothetical interest as weak evidence.

### Note-taking

Use a pseudonymous interview ID. Record role and approximate team size only when relevant; do not store names, employer names, confidential incident descriptions, source code, or internal documents unless there is a separately approved reason and a clear retention plan. Separate direct observations from interpretation. Capture concrete workarounds, frequency, impact, decision maker, and explicit next steps. Delete notes that contain accidentally shared confidential information and do not transfer them into benchmark fixtures.

## Evidence scorecard

Score each interview on observed evidence, not enthusiasm:

| Signal                | Strong evidence                                                                    | Weak evidence                                        |
| --------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Recent pain           | A specific, recent incident with a recurring pattern or measurable cost            | General agreement that agent reliability matters     |
| Existing workaround   | Manual review or brittle checks with a concrete cost                               | No recent incident or an existing control solves it  |
| Adoption intent       | A named operator volunteers time and an authorized repository for a permitted test | Compliments, stars, or hypothetical interest         |
| Budget path           | A buyer identifies who controls budget and how a purchase would be evaluated       | Only an individual user likes the idea               |
| Technical feasibility | A rule has a clear deterministic signal with low false positives                   | The desired rule is subjective or cannot be verified |

The source plan's initial validation thresholds are at least 8 of 15 interviewees recognizing a recent problem, at least 5 willing to test, at least 3 identifying a credible budget path, and a prototype with useful checks and an acceptable false-positive rate. These are decision thresholds, not market facts. Record how many interviews were completed and the evidence behind each score; do not infer demand from incomplete samples.

## Landing page and prototype test

The landing page is currently a private prototype overview. Test it with external visitors only after confirming the applicable employment, outside-activity, and launch requirements permit that activity. Explain the problem, local-first behavior, human-approved rules, and prototype limitations. Show a reproducible receipt and label illustrative interface elements clearly.

Measure qualified interest and requests for a permitted pilot, not page views alone. Do not take payment or promise delivery before the commercial and employment position is resolved. The source plan's initial activation hypothesis is that 40% of measured installs produce a first receipt within 24 hours; measure it only where permitted, and do not add telemetry by default.

## Decision record

After the personal workflow checks and permitted interviews, record:

- Repositories and source revisions used, with authorization and license basis.
- Number of independent cases, reviewer agreement, adjudications, and excluded ambiguous cases.
- False-positive rate, false-negative rate, abstention rate, setup time, and runtime.
- Interview count by role and team-size segment, without identifying respondents.
- Recent incident frequency, existing workarounds, adoption commitments, and budget path.
- What evidence supports proceeding, what contradicts the hypothesis, and what remains unknown.
- A proceed, change-scope, or stop decision with its rationale.
