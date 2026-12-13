# Landing-page comprehension test kit

Use this kit for the five moderated landing-page sessions in the [MVP validation
plan](mvp-validation-plan.md). The sessions test whether people understand the page; they do not
measure market demand, product accuracy, or willingness to pay. Do not recruit or contact anyone
until the owner approves outreach and the participant channel's rules have been checked.

## Before each session

- Invite a prospective user who has not helped write the page. A mix of engineering roles is useful;
  do not recruit from the owner's employer.
- Use a private call or in-person session. Do not record audio, video, screen, analytics, or
  identifying information by default.
- Prepare a blank copy of the note template below, labeled only with a session code such as `S1`.
- Open <https://juaandominguez.github.io/receipt/> in a clean browser window at the normal viewport.
- Tell the participant this is a test of the page, not of them. Ask them to think aloud only if that
  feels natural; silence while reading is fine.

## Moderator script (about 12 minutes)

### 1. Opening and consent (1 minute)

> Thanks for helping. I’m testing whether the page explains Receipt clearly. There are no right or
> wrong answers, and you can stop at any time. I’ll take brief notes using a session code, without
> your name, company, or contact details. I won’t record this session. May I take those notes?

If the participant does not agree to notes, do not take notes; you may end the session or continue
without retaining their responses. Ask separately before recording or quoting anyone. Do not
record unless explicit permission is given and a separate storage and retention decision has been
made.

### 2. Silent read (2 minutes)

Share the landing page and let the participant read it without explanation. Do not point out the
video, features, privacy statements, or limitations. Note where they pause or scroll, without
capturing their screen.

### 3. Comprehension questions (6 minutes)

Ask these in order, before explaining the product. Capture the participant's own phrasing as a short
paraphrase, not a verbatim quote unless they separately agree to quotation.

1. What problem do you think Receipt addresses?
2. From what you read, does it run locally, send source code away, or both? What led you to that
   answer?
3. Who decides whether an extracted instruction becomes an enforced rule?
4. What do the current prototype and release-status statements mean to you?
5. What would you try next, and what might stop you?

Use neutral prompts only: “What on the page gave you that impression?”, “What does that phrase mean
to you?”, or “Could you say a little more?” Do not correct, teach, or defend the wording until all
five questions are answered.

### 4. Close (3 minutes)

Ask, “Was anything confusing or surprising?” Thank the participant. Only after the questions, give a
brief explanation if requested. Do not turn this session into a sales, pricing, or pilot discussion;
those require a separate approved research plan.

## Private note template

Store completed notes outside the public repository in an owner-controlled location. Do not commit
them. Keep only a broad role category, such as `developer`, `engineering lead`, or `other`; do not
record employer, team, name, email, exact title, repository, source code, or other identifying or
confidential details.

```text
Session code: S__
Broad role category:
Notes permission given: yes / no

1. Problem understood:
2. Local processing / source handling understood:
   Page evidence they cited:
3. Who approves/enforces rules:
4. Prototype and release status understood:
5. Next action / likely barrier:
Confusing or surprising wording:
Moderator observation (no identifying details):
```

If notes permission is `no`, do not fill in participant responses. Do not infer or reconstruct them
after the session.

## Review after five sessions

Summarize themes by question, counting how many participants independently showed each
understanding or confusion. Preserve uncertainty and contradictory answers; five qualitative
sessions are directional observations, not a representative survey. Pay particular attention to
misunderstandings about local processing, human approval of rules, and prototype limitations.

If any participant misunderstands one of those three claims, inspect the exact wording they cited
and consider a targeted copy change. Record the proposed change and rationale without participant
identifiers. Re-run the same questions with new participants after changing a material claim. Do not
claim improved comprehension until the retest evidence supports it. Keep raw notes private and
retain only the minimum needed for the decision.
