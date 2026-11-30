# Extraction usefulness review

## Baseline

On 2026-11-29, Receipt's current extractor was run against the root `AGENTS.md` from 20 repositories selected from the 2026-09-01 Repo Agent Kit adoption snapshot. That snapshot was used only to discover candidate repositories. Each instruction file and root license notice was fetched at the exact commit below; all 20 license notices matched the catalog's MIT or Apache-2.0 metadata. No repository source code was copied. Available root contribution, security, and conduct files were also retained in a private review corpus. No pull requests, issues, or other contributions were submitted to these projects.

The extractor produced 524 candidates across 19 repositories; Ollama produced none. Only 52 candidates received a non-null deterministic check type, while 472 remain unclassified. A candidate is a draft, not an approved rule. This baseline is diagnostic and does not establish usefulness.

| Repository                                                                                                                                                | Pinned revision                            | License    | Candidates |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------- | ---------: |
| [affaan-m/ECC](https://github.com/affaan-m/ECC/blob/ca185ef5f7667078a1e70a763bd3a9c71c48acf0/AGENTS.md)                                                   | `ca185ef5f7667078a1e70a763bd3a9c71c48acf0` | MIT        |         25 |
| [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent/blob/375ce8eee51b9d76714cb6fd1f200c4c9ef83c4a/AGENTS.md)                         | `375ce8eee51b9d76714cb6fd1f200c4c9ef83c4a` | MIT        |        133 |
| [TheAlgorithms/Python](https://github.com/TheAlgorithms/Python/blob/9391f546d6f8c72966ff2d7086c28385909bfa5f/AGENTS.md)                                   | `9391f546d6f8c72966ff2d7086c28385909bfa5f` | MIT        |          7 |
| [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness/blob/4e84901e6471b79ec0338099867ebb4606d12bb5/AGENTS.md)                   | `4e84901e6471b79ec0338099867ebb4606d12bb5` | MIT        |         36 |
| [anomalyco/opencode](https://github.com/anomalyco/opencode/blob/c066339d8035f98e3211e3278cd2e125b95a0bbf/AGENTS.md)                                       | `c066339d8035f98e3211e3278cd2e125b95a0bbf` | MIT        |         43 |
| [ultraworkers/claw-code](https://github.com/ultraworkers/claw-code/blob/08106b0c3771ef5b4a5aa176acccd460e88b7325/AGENTS.md)                               | `08106b0c3771ef5b4a5aa176acccd460e88b7325` | MIT        |          5 |
| [avelino/awesome-go](https://github.com/avelino/awesome-go/blob/6e57eb843f550e35e0021fce50ee470684bea0dc/AGENTS.md)                                       | `6e57eb843f550e35e0021fce50ee470684bea0dc` | MIT        |         10 |
| [ollama/ollama](https://github.com/ollama/ollama/blob/205a0426905d45f5ed0d120f3c671e3573e01b41/AGENTS.md)                                                 | `205a0426905d45f5ed0d120f3c671e3573e01b41` | MIT        |          0 |
| [langflow-ai/langflow](https://github.com/langflow-ai/langflow/blob/9e978f50a3700d079df62ecb2bd5909421093587/AGENTS.md)                                   | `9e978f50a3700d079df62ecb2bd5909421093587` | MIT        |          9 |
| [langchain-ai/langchain](https://github.com/langchain-ai/langchain/blob/cf22b84d752dea2db27949431ed921a2e54ba44c/AGENTS.md)                               | `cf22b84d752dea2db27949431ed921a2e54ba44c` | MIT        |         50 |
| [yangshun/tech-interview-handbook](https://github.com/yangshun/tech-interview-handbook/blob/e1d28e8886c0b6ff3e50da991ce0e895134ddc59/AGENTS.md)           | `e1d28e8886c0b6ff3e50da991ce0e895134ddc59` | MIT        |         13 |
| [vercel/next.js](https://github.com/vercel/next.js/blob/52cd5b96ab440279075f189ddc34e31249684be6/AGENTS.md)                                               | `52cd5b96ab440279075f189ddc34e31249684be6` | MIT        |         71 |
| [microsoft/PowerToys](https://github.com/microsoft/PowerToys/blob/5c351aee5fd67e51d8e2b26c0c18b102a12b8173/AGENTS.md)                                     | `5c351aee5fd67e51d8e2b26c0c18b102a12b8173` | MIT        |         10 |
| [github/spec-kit](https://github.com/github/spec-kit/blob/b5f7708ef081125ad97cb15fbcf6f7ea8e61bcbd/AGENTS.md)                                             | `b5f7708ef081125ad97cb15fbcf6f7ea8e61bcbd` | MIT        |         41 |
| [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw/blob/e1bb9ff8f8931e783c11d104abb8967ac6605c9a/AGENTS.md)                                 | `e1bb9ff8f8931e783c11d104abb8967ac6605c9a` | MIT        |          1 |
| [garrytan/gstack](https://github.com/garrytan/gstack/blob/702a1a9b698080aca72503f5feed9ed8cd552348/AGENTS.md)                                             | `702a1a9b698080aca72503f5feed9ed8cd552348` | MIT        |          2 |
| [ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp/blob/3466812d1f06728effe7c0f3c0671117f461672d/AGENTS.md)                                       | `3466812d1f06728effe7c0f3c0671117f461672d` | MIT        |         25 |
| [react/react-native](https://github.com/react/react-native/blob/082d787a1effbcfd351f5624ab559356323f94d0/AGENTS.md)                                       | `082d787a1effbcfd351f5624ab559356323f94d0` | MIT        |          4 |
| [microsoft/generative-ai-for-beginners](https://github.com/microsoft/generative-ai-for-beginners/blob/645f932514e9f22f688c8feb3e49a7a7f2eb6f1b/AGENTS.md) | `645f932514e9f22f688c8feb3e49a7a7f2eb6f1b` | MIT        |         31 |
| [kubernetes/kubernetes](https://github.com/kubernetes/kubernetes/blob/3f1c283649d540b2e71963966866307df33eac1f/AGENTS.md)                                 | `3f1c283649d540b2e71963966866307df33eac1f` | Apache-2.0 |          8 |

## Human review protocol

The private packet contains up to five candidates per repository, selected by ascending SHA-256 of the candidate ID. It has 87 items because some repositories produced fewer than five candidates and Ollama produced none. The sample deliberately spans repositories; it is exploratory and is not a statistically representative estimate of the 524-candidate population.

For each item, choose one rating:

- `sensible`: a clear, meaningful instruction that could plausibly become a useful, reviewable rule for that repository.
- `not-sensible`: a fragment, vague statement, project-specific trivia, or instruction that is not useful as a candidate rule.
- `borderline`: reasonable disagreement about whether it is useful.

Count only `sensible` in the numerator; count all completed ratings, including `borderline`, in the denominator. The plan's 70% threshold is met only if at least 70% of the 87 items are marked sensible. Record failures by repository and candidate type before changing the extractor, then repeat with a fresh pinned sample to avoid optimizing only for this corpus.

## Result

The project owner completed all 87 ratings on 2026-11-30. There were 62 `sensible`, 8 `borderline`, and 17 `not-sensible` candidates. Counting borderline ratings outside the numerator gives 62/87, or 71.3%, so the 70% threshold is met for this exploratory sample. The result is not a statistically representative estimate of all 524 candidates or a claim about accuracy on code changes.

The owner-only corpus and review packet are stored under `.receipt/extraction-review/2026-09-top100-v2/` and are ignored by Git. `review-packet.csv` is the editable copy; `review-packet.json` contains the same items and source hashes. Keep source text and reviewer notes private unless separately cleared for redistribution. The pinned links above and the checked-in extraction implementation are sufficient to reproduce the baseline. Review repository policies before any use beyond this bounded private evaluation.

This usefulness review is separate from the accuracy benchmark in [benchmark.md](benchmark.md). It does not label code changes, measure false positives or negatives, or satisfy the requirement for 200 independently reviewed accuracy cases.
