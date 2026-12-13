# Receipt Growth Plan

This plan turns product and growth hypotheses into evidence gates. The source repository and landing page are public as an experimental prototype. This does not authorize targeted outreach, collecting signups or personal data, taking payments, or claiming a stable product launch. Resolve applicable requirements before those activities.

## Stage A — Validate the problem and private prototype

Use three to five repositories owned by the operator or otherwise authorized for review. Measure precision, recall, ambiguity, abstentions, setup time, runtime, and failure modes. Do not use employer code, systems, data, customers, or confidential knowledge.

Review candidate extraction from 20 eligible public repositories. At least 70% of reviewed candidates should be judged sensible before treating extraction as useful. Keep candidates separate from the approved lockfile; a human must still select the rule and its deterministic check.

The accuracy gate requires at least 200 classifiable, non-ambiguous cases with independent human labels and a false-positive rate below 10%. Report recall, false negatives, abstentions, rule-level results, setup time, and runtime alongside that gate. Synthetic smoke cases do not count.

## Stage B — External discovery, when permitted

Conduct 10–15 non-leading interviews with engineering leaders, platform engineers, and senior developers outside the operator's employer only when applicable employment and outside-activity requirements permit it. Ask about recent incidents and current workarounds before describing Receipt. Do not solicit confidential material.

The initial validation thresholds are:

- At least 8 of 15 interviewees recognize a recent, concrete problem.
- At least 5 are willing to test a solution.
- At least 3 identify a credible budget path.
- The prototype demonstrates useful checks with an acceptable false-positive rate.

These are decision thresholds, not market facts. Record evidence and counter-evidence, not compliments or hypothetical interest. Keep notes pseudonymous and exclude confidential incidents, source code, and employer information.

## Landing page and prototype test

The current page is a public prototype overview with no analytics. A structured visitor test remains pending; when permitted, test whether visitors understand the problem, local-first behavior, human-approved rule model, and prototype limitations. Use a real, reproducible receipt in the demo; label illustrative interface elements clearly.

Measure qualified interest and requests for a permitted pilot, not page views alone. Do not take payment or promise delivery before the commercial and employment position is resolved. The initial activation hypothesis is that 40% of measured installs produce a first receipt within 24 hours; measure it only where collection is permitted and do not add telemetry by default.

## Stage C — Open-source distribution, after launch clearance

Keep the free CLI and Action useful without an account. Prioritize GitHub documentation, examples, a five-minute quick start, and responsive issue triage. Consider technical communities, Hacker News, Reddit, X, LinkedIn, developer communities, YouTube, and search content only when the launch gate and each community's rules allow participation. Paid advertising stays low priority until conversion and retention have evidence.

The public MVP gate is at least three external teams running Receipt in CI and five written pricing commitments. Prepare a reproducible demo and accurate launch materials before publishing. A launch sequence can use the repository and demo first, then community-specific technical posts, with time reserved to fix onboarding problems and respond to users. Do not optimize for stars; optimize for first useful receipts and repeat CI use.

## Stage D — Cloud and commercial operations

Do not start cloud beta until at least three design partners are willing to pay and there are at least 20 weekly active repositories. Define privacy, retention, incident response, support, backups, recovery ownership, and legal terms before accepting customer data.

Price points ($49 Team, $149 Business, and Enterprise from $499 monthly) are interview hypotheses. Test per-repository, per-contributor, and organization pricing. Do not build billing until customers demonstrate willingness to pay. The $10K MRR goal over 12–24 months is an aspiration conditional on validation, not a forecast.

## Metrics and interpretation

| Metric                              | Meaning         | Initial target or use                                                              |
| ----------------------------------- | --------------- | ---------------------------------------------------------------------------------- |
| Installations                       | Acquisition     | Track as a leading indicator, not success by itself                                |
| First successful receipt            | Activation      | 40% within 24 hours where measurement is permitted                                 |
| Weekly active repositories          | Engagement      | 20 before cloud beta; 60 by week 12 is aspirational                                |
| Pull requests with a Receipt result | North star      | Track per week after launch; repeat CI use is stronger evidence than stars         |
| User-flagged false positives        | Trust           | Fewer than 10 per 100 deterministic findings; review severity and rule context     |
| Free-to-paid conversion             | Monetization    | 2–5% is a planning range, not a guarantee                                          |
| MRR and logo churn                  | Business health | Measure by cohort; under 4% churn is a later target only after a meaningful sample |

No telemetry is enabled by this plan. Any future telemetry requires an explicit product decision, opt-in, a documented disable path, and aggregate counts only; never send source code or repository names. Before a cloud service exists, use only authorized, minimal, manual measurement.

## Kill and pivot criteria

Reconsider the product if the problem is infrequent or already solved, deterministic checks cannot achieve acceptable trust, fewer than three credible pilot candidates emerge, or teams prefer existing controls and will not adopt the Action. Revisit segment, positioning, or scope when evidence contradicts the hypothesis. Treat the market, pricing, and MRR figures above as hypotheses until customer behavior supports them.
