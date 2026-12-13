# Unfamiliar-operator setup test kit

Use this protocol to collect the unfamiliar-operator setup observations listed in the [MVP
validation plan](mvp-validation-plan.md). It tests the current source-checkout workflow and example,
not the unpublished curl/PowerShell release installers. Do not recruit or contact participants
until the owner approves outreach and the participant channel's rules have been checked.

## Session boundaries

- Run a moderated session with a participant who has not used Receipt and has not helped write its
  setup instructions.
- Use only the public Receipt source and the included `examples/minimal` fixture. Do not use a
  participant's work repository, employer system, private source, credentials, or customer data.
- The participant needs Git, Node.js 22.13 or newer, pnpm 11.25.0, and a working internet connection
  for the source checkout and dependency install. Do not include installing these prerequisites in
  the measured task; record a prerequisite issue separately.
- The clone and package install access the public source and package registry. The local Receipt
  commands do not upload source or call an LLM. Explain these boundaries before the task without
  coaching the participant through the workflow.
- Do not record audio, video, screen, terminal output, source files, telemetry, names, employers,
  or contact details. Ask permission before taking anonymous notes. If permission is declined, do
  not retain their responses.

## Moderator preparation

1. Confirm the participant meets the prerequisites. Record only `ready` or the missing prerequisite;
   do not collect device identifiers or account information.
2. Provide access to the public [operator guide](operator-guide.md), [minimal example](../examples/minimal/README.md),
   and [demo explanation](demo.md). Let the participant navigate these materials without a guided
   tour.
3. Use a temporary, empty directory on the participant's own machine. Have them clone Receipt
   there. The moderator should not ask for a screen recording or access to the participant's files.
4. Prepare the private note form below with a random session code. Keep notes outside the repository
   in an owner-controlled location and do not commit them.

## Task prompt

Read this prompt verbatim, then let the participant work independently. Do not provide a command
sequence or point to a specific paragraph unless they ask for help; if help is requested, record
what they needed before answering.

> Using the public instructions and the included minimal example, get Receipt to write a JSON
> receipt for a deliberate example change that violates one of the example's reviewed rules. Use
> only this disposable example on your computer. You can stop at any time. Please say what you
> expect to happen as you work, if that feels comfortable.

Stop when the participant has a parseable `receipt.json`, gives up, or 30 minutes elapse. Do not
ask them to publish code, open a pull request, change CI, or install an unpublished release. The
example's `rules.lock.yaml` is explicitly pre-reviewed for demonstration; do not imply that
extraction approved it or that a user should copy its rules into a real repository without review.

## Observe without coaching

Record elapsed time and observable events, not a judgment of the participant. In particular note:

- Time to find the source-checkout instructions and identify prerequisites.
- Clone, install, and build durations separately; note whether dependency cache was warm or cold if
  the participant knows. Do not compare machine-specific timings as a performance benchmark.
- Whether the participant finds the example and identifies a safe disposable target.
- Commands or concepts they search for, errors, retries, workarounds, and requests for help.
- Whether they understand that candidates are drafts and rules are manually reviewed before use.
- Whether they reach a JSON receipt, what the result means to them, and whether they can find the
  finding evidence.
- The first point where they stop or say they would not try this on a real repository.

Do not silently fix the environment or complete a step for them. If a facilitator intervention is
needed, note the intervention and count subsequent completion as assisted.

## Debrief questions

Ask after the task, including when the participant stopped early:

1. What did you expect Receipt to do with repository contents during setup and checking?
2. Which parts of the process felt clear, and where did you have to guess?
3. What did you understand the `fail` finding to mean? What evidence did Receipt show?
4. Who do you think approved the rule used in this example? What would you review before using a
   rule in your own repository?
5. What would prevent you from trying the current source-based workflow?

Do not convert this task into a sales, pricing, or pilot conversation. Those require separate
approval and evidence handling.

## Private note form

```text
Session code: O__
Prerequisites: ready / missing (which)
Notes permission: yes / no
Receipt checkout time:
Dependency install time:
Build time:
Warm/cold/unknown dependency cache:
Reached parseable receipt: yes / no
Reached without facilitator help: yes / no
Errors, retries, or workarounds:
Guidance found/missed:
Understanding of rule-review boundary:
Understanding of finding and evidence:
Stopping point or stated barrier:
Moderator intervention:
```

If notes permission is `no`, do not complete the form. Keep any retained notes pseudonymous and
delete accidental identifiers or confidential information instead of copying them elsewhere.

## Interpret results

Summarize how many participants completed the task unassisted, completed it with help, or stopped,
along with recurring points of confusion. Keep setup timings by phase and describe machine/cache
conditions; they are observations from this small sample, not performance or activation claims.
Report failures and misunderstandings as well as successes. If instructions change, repeat the same
task with new participants before claiming the setup experience improved.
