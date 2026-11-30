import { z } from 'zod';

export const severitySchema = z.enum(['error', 'warning', 'info']);
export const resultStateSchema = z.enum(['pass', 'fail', 'not-applicable', 'cannot-verify']);

const repositoryPathSchema = z
  .string()
  .min(1)
  .regex(
    /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*\\).+$/,
    'Path must be repository-relative and use forward slashes.',
  );
const repositoryGlobSchema = z
  .string()
  .min(1)
  .max(256)
  .regex(
    /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*\\).+$/,
    'Pattern must match repository-relative paths and use forward slashes.',
  );

const commonRule = {
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  text: z.string().min(1),
  source: z.object({ file: repositoryPathSchema, line: z.number().int().positive() }).strict(),
  severity: severitySchema.default('error'),
  check: z.discriminatedUnion('type', [
    z.object({ type: z.literal('required-path'), path: repositoryPathSchema }).strict(),
    z.object({ type: z.literal('forbidden-path'), path: repositoryPathSchema }).strict(),
    z
      .object({
        type: z.literal('glob'),
        pattern: repositoryGlobSchema,
        mode: z.enum(['require', 'forbid']).default('require'),
      })
      .strict(),
    z
      .object({
        type: z.literal('diff-regex'),
        pattern: z.string().min(1).max(256),
        flags: z.string().default(''),
        paths: z.array(repositoryGlobSchema).default(['**/*']),
      })
      .strict(),
    z
      .object({
        type: z.literal('source-requires-test'),
        source: repositoryGlobSchema,
        tests: repositoryGlobSchema,
      })
      .strict(),
    z
      .object({
        type: z.literal('dependency-allowlist'),
        manifest: repositoryPathSchema.default('package.json'),
        allowed: z.array(z.string()).min(1),
      })
      .strict(),
    z
      .object({
        type: z.literal('dependency-denylist'),
        manifest: repositoryPathSchema.default('package.json'),
        denied: z.array(z.string()).min(1),
      })
      .strict(),
    z
      .object({
        type: z.literal('naming-pattern'),
        paths: z.array(repositoryGlobSchema).min(1),
        pattern: z.string().min(1).max(256),
      })
      .strict(),
    z
      .object({
        type: z.literal('forbidden-import'),
        paths: z.array(repositoryGlobSchema).min(1).max(100),
        modules: z.array(z.string().min(1).max(256)).min(1).max(100),
      })
      .strict(),
    z
      .object({
        type: z.literal('forbidden-call'),
        paths: z.array(repositoryGlobSchema).min(1).max(100),
        callees: z.array(z.string().min(1).max(256)).min(1).max(100),
      })
      .strict(),
  ]),
};
export const ruleSchema = z.object(commonRule).strict();

export const suggestedCheckTypeSchema = z
  .enum([
    'required-path',
    'forbidden-path',
    'glob',
    'diff-regex',
    'source-requires-test',
    'dependency-allowlist',
    'dependency-denylist',
    'naming-pattern',
    'forbidden-import',
    'forbidden-call',
  ])
  .nullable();

export const researchScanSchema = z
  .object({
    schemaVersion: z.literal(1),
    scannerVersion: z.string().min(1),
    source: z
      .object({
        repositoryUrl: z.string().url(),
        revision: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i),
        licenseSpdx: z.string().regex(/^[A-Za-z0-9.+-]{1,64}$/),
        attributionUrl: z.string().url(),
      })
      .strict(),
    instructionFileCount: z.number().int().nonnegative(),
    candidateCount: z.number().int().nonnegative(),
    candidates: z.array(
      z
        .object({
          id: z.string().regex(/^candidate-[0-9]+-[a-f0-9]{12}$/),
          text: z.string().min(1).max(240),
          source: z
            .object({ file: repositoryPathSchema, line: z.number().int().positive() })
            .strict(),
          suggestedCheckType: suggestedCheckTypeSchema,
          review: z.literal('pending'),
        })
        .strict(),
    ),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.candidateCount !== value.candidates.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['candidateCount'],
        message: 'candidateCount must match the candidates array length.',
      });
  });

const agentSchema = z
  .object({
    value: z.string(),
    confidence: z.enum(['confirmed', 'probable', 'unknown']),
    evidence: z.array(z.string()),
  })
  .strict();

export const researchHistorySchema = z
  .object({
    schemaVersion: z.literal(1),
    scannerVersion: z.string().min(1),
    generatedAt: z.string().datetime(),
    page: z.number().int().positive(),
    source: z
      .object({
        repositoryUrl: z.string().url(),
        revision: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i),
        licenseSpdx: z.string().regex(/^[A-Za-z0-9.+-]{1,64}$/),
        attributionUrl: z.string().url(),
      })
      .strict(),
    pullRequestCount: z.number().int().nonnegative(),
    pullRequests: z.array(
      z
        .object({
          number: z.number().int().positive(),
          url: z.string().url(),
          mergedAt: z.string().datetime(),
          baseSha: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i),
          headSha: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i),
          agent: agentSchema,
          files: z.array(
            z
              .object({
                path: repositoryPathSchema,
                status: z.enum(['added', 'removed', 'modified', 'renamed', 'changed']),
                additions: z.number().int().nonnegative(),
                deletions: z.number().int().nonnegative(),
                patch: z.string().max(262_144).nullable(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.pullRequestCount !== value.pullRequests.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pullRequestCount'],
        message: 'pullRequestCount must match the pullRequests array length.',
      });
  });

export const rulesFileSchema = z
  .object({ version: z.literal(1), rules: z.array(ruleSchema) })
  .strict()
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.rules.forEach((rule, index) => {
      if (seen.has(rule.id))
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['rules', index, 'id'],
          message: `Duplicate rule id: ${rule.id}`,
        });
      seen.add(rule.id);
    });
  });

const agentPatternSchema = z
  .object({
    agent: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
    source: z.enum(['bot-login', 'co-author', 'branch', 'label']),
    pattern: z
      .string()
      .min(3)
      .max(128)
      // eslint-disable-next-line no-control-regex
      .regex(/^[^\u0000-\u001f\u007f]+$/u),
  })
  .strict();

export const configSchema = z
  .object({
    version: z.literal(1),
    gate: z.enum(['warn', 'fail']).default('warn'),
    ignoredPaths: z
      .array(repositoryPathSchema)
      .default([
        '.git/**',
        'node_modules/**',
        'dist/**',
        '.receipt/**',
        'receipt.json',
        'receipt.sarif',
        'rules.candidates.yaml',
      ]),
    instructionSources: z.array(repositoryGlobSchema).optional(),
    agentPatterns: z.array(agentPatternSchema).max(50).default([]),
  })
  .strict()
  .superRefine((value, ctx) => {
    const seen = new Map<string, string>();
    value.agentPatterns.forEach((agentPattern, index) => {
      const key = `${agentPattern.source}\0${agentPattern.pattern.toLowerCase()}`;
      const previous = seen.get(key);
      if (previous && previous !== agentPattern.agent)
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['agentPatterns', index, 'pattern'],
          message: `This pattern already maps to agent "${previous}" for source "${agentPattern.source}".`,
        });
      else seen.set(key, agentPattern.agent);
    });
  });

export const findingSchema = z
  .object({
    ruleId: z.string(),
    state: resultStateSchema,
    severity: severitySchema,
    source: z.object({ file: z.string(), line: z.number().int().positive() }).strict(),
    message: z.string(),
    evidence: z.array(
      z
        .object({
          file: z.string(),
          line: z.number().int().positive().optional(),
          text: z.string(),
        })
        .strict(),
    ),
    confidence: z.enum(['deterministic', 'heuristic', 'unknown']),
  })
  .strict();

export const pullRequestSchema = z
  .object({
    number: z.number().int().positive(),
    url: z.string().url(),
    baseSha: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i),
    headSha: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i),
  })
  .strict();

export const receiptSchema = z
  .object({
    schemaVersion: z.literal(1),
    repository: z.string(),
    commit: z.string().nullable(),
    pullRequest: pullRequestSchema.nullable(),
    agent: agentSchema,
    generatedAt: z.string().datetime(),
    findings: z.array(findingSchema),
    counts: z.record(resultStateSchema, z.number().int().nonnegative()),
    gate: z.enum(['warn', 'fail']),
  })
  .strict();

export type Rule = z.infer<typeof ruleSchema>;
export type SuggestedCheckType = z.infer<typeof suggestedCheckTypeSchema>;
export type ResearchScan = z.infer<typeof researchScanSchema>;
export type ResearchHistory = z.infer<typeof researchHistorySchema>;
export type Finding = z.infer<typeof findingSchema>;
export type PullRequest = z.infer<typeof pullRequestSchema>;
export type Receipt = z.infer<typeof receiptSchema>;
export type Agent = z.infer<typeof receiptSchema.shape.agent>;
export type Config = z.infer<typeof configSchema>;
export type AgentPattern = z.infer<typeof agentPatternSchema>;
