# Public MVP validation plan

The source repository and landing page are public as an early prototype. The public MVP in the
product plan has a separate evidence gate: at least three external teams running Receipt in CI and
five written pricing commitments. Source publication does not meet that gate by itself.

## Evidence already available

- Two independent human reviews covered 200 `diff-regex` cases from one repository. The measured
  false-positive rate was 0.50%, but the sample contained only one positive case.
- A separate structural sample from that same repository had 248 classifiable cases, 12 positives,
  236 negatives, zero observed false positives, and 12 abstentions.
- Additional independently labeled structural samples cover Playwright (63 cases: 4 positives,
  59 negatives) and Angular (29 cases: 5 positives, 24 negatives). Both had zero observed false
  positives, false negatives, and abstentions. These purposive samples add repository coverage but
  have too few positives for broad recall claims; report results separately.
- The landing page includes a reproducible 40-second walkthrough and transcript. It has no
  analytics; structured visitor-understanding sessions have not been run.

## Cross-repository checks

Target three to five independently licensed and reviewed repositories, including the current
Next.js sample. For each additional source, record its canonical URL, pinned commit, license and
policy review, instruction file, applicable rule, case-assembly method, and retention location. A
private Playwright sample has 63 cases and 83 hash-verified source snapshots; a private Angular
sample has 29 cases and 47 hash-verified source snapshots. Two independent reviewers labeled each
sample and agreed on every case, so neither needed adjudication. Their `setupSeconds` are 41.059 and
14.196, respectively. Both are purposive samples with few positives; report them separately from
Next.js and do not infer broad accuracy from their zero observed errors.

For labeled accuracy cases, use the existing independent-labeling protocol: two reviewers label
without sharing answers; a distinct third human adjudicates disagreements. Keep source patches,
review packets, and benchmark outputs outside the public repository unless their licenses and
content have been separately cleared. `setupSeconds` should measure candidate assembly time.

Report results separately by repository, rule type, classifiable count, positives, negatives, abstentions, FPR, FNR, precision, and recall. Do not combine abstentions with passes or market the current sample results as broad validation.

For unfamiliar-operator setup observations, use the [operator setup test kit](operator-setup-test-kit.md).
The recorded fresh-checkout timings below were performed by a familiar operator and are not user
onboarding evidence.

## Landing-page comprehension session

Run a short, moderated, no-analytics session with five prospective users. Ask each participant to
read the public page silently, then ask these questions before explaining the product:

Use the [landing-page test kit](landing-page-test-kit.md) for recruitment constraints, consent
language, a consistent moderator script, and a private note template.

1. What problem does Receipt address?
2. Does it run locally, send source code away, or both? What on the page led you to that answer?
3. Who decides whether an extracted instruction becomes an enforced rule?
4. What do the current prototype and release-status statements mean to you?
5. What would you try next, and what would stop you?

Record only a participant code, broad role category, answers, and confusing copy. Do not record
names, company names, source code, or contact details in the research notes. Ask permission before
recording or quoting anyone. Treat these sessions as qualitative usability observations, not
market-demand evidence. Revise copy when participants misunderstand local processing, human rule
approval, or prototype limitations, then retest the changed claims.

## Problem interviews and pricing

The current discovery target is 10–15 engineering leads or developers outside the owner’s employer,
with pseudonymous notes only. Ask about the last specific incident or review failure, current
workaround, frequency, impact, decision owner, and what would make a tool worth adopting. Avoid
leading with the proposed price points. The existing exploratory thresholds are: at least 8 of 15
recall a recent pain, at least 5 are willing to try a prototype, and at least 3 identify a budget
path.

After discovery, test the pricing hypotheses from `docs/growth-plan.md` against actual budget
owners. Count a pricing commitment only when a team supplies a written amount or range, buyer or
budget path, and condition for purchase. An expression of interest is not a commitment.

## Pilot qualification

A qualifying pilot team must voluntarily run Receipt in its own CI and provide permission to use
minimal, non-sensitive outcome evidence. Keep code local to that team’s CI, leave telemetry off,
use warn mode, and do not promise service levels. Record whether the team reaches a first useful
receipt and repeats CI use. Stop if participation would require unreviewed customer data, hosted
storage, paid activity, or a support commitment that has not been approved.

## Recruitment draft (not sent)

> I’m validating Receipt, an open-source prototype that turns repository instructions into
> human-reviewed deterministic checks. It runs locally or in a team’s CI and produces JSON/SARIF
> evidence. I’m looking for a 20-minute usability conversation about how your team handles
> engineering rules and what you understand from a short demo. No code or company-confidential
> information is needed, and this is not a sales or pricing commitment. Would you be interested?

No external messages have been sent. Obtain the owner’s explicit approval for outreach and follow
each community’s participation rules before using this draft.
