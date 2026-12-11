import { spawnSync } from 'node:child_process';
import { Console } from 'node:console';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { parse } from 'yaml';
import { validatePinAnnotations } from './action-validation.mjs';

const console = new Console(process.stdout, process.stderr);
const actionSource = await readFile(new URL('../action.yml', import.meta.url), 'utf8');
validatePinAnnotations(actionSource, 'action.yml');
const action = parse(actionSource);
if (action.runs?.using !== 'composite' || !Array.isArray(action.runs.steps))
  throw new Error('action.yml must define a composite action with steps.');
if (!action.inputs?.gate || action.inputs.gate.default !== 'config')
  throw new Error('The action must expose the config/warn/fail gate input.');
if (!action.inputs?.comment || action.inputs.comment.default !== 'false')
  throw new Error('PR comments must remain disabled unless explicitly enabled.');
for (const step of action.runs.steps) {
  if (step.uses && !/@[a-f0-9]{40}(?:\s|$)/i.test(step.uses))
    throw new Error(`Action dependency is not pinned to a full commit SHA: ${step.uses}`);
  if (step.run) {
    if (step.shell !== 'bash') throw new Error('Every run step must declare bash explicitly.');
    const syntax = spawnSync('bash', ['-n'], { input: step.run, encoding: 'utf8' });
    if (syntax.status !== 0)
      throw new Error(`Invalid bash in action step ${step.name}: ${syntax.stderr}`);
  }
}

function validateWorkflowUses(value, file, inheritedShell) {
  if (Array.isArray(value)) {
    for (const item of value) validateWorkflowUses(item, file, inheritedShell);
  } else if (value && typeof value === 'object') {
    const shell = typeof value.shell === 'string' ? value.shell : inheritedShell;
    for (const [key, item] of Object.entries(value)) {
      if (key === 'uses' && typeof item === 'string' && !/@[a-f0-9]{40}(?:\s|$)/i.test(item))
        throw new Error(
          `Workflow dependency in ${file} is not pinned to a full commit SHA: ${item}`,
        );
      if (
        key === 'run' &&
        typeof item === 'string' &&
        (!shell || ['bash', 'sh'].includes(shell.toLowerCase()))
      ) {
        const syntax = spawnSync('bash', ['-n'], { input: item, encoding: 'utf8' });
        if (syntax.status !== 0)
          throw new Error(`Invalid bash in workflow ${file}: ${syntax.stderr}`);
      }
      validateWorkflowUses(item, file, shell);
    }
  }
}

const workflowDirectory = new URL('../.github/workflows/', import.meta.url);
for (const file of await readdir(workflowDirectory)) {
  if (!/\.ya?ml$/i.test(file)) continue;
  const source = await readFile(new URL(file, workflowDirectory), 'utf8');
  validatePinAnnotations(source, path.join('.github', 'workflows', file));
  const workflow = parse(source);
  if (!workflow || typeof workflow !== 'object' || !workflow.jobs)
    throw new Error(`GitHub workflow is malformed: ${file}`);
  validateWorkflowUses(workflow, path.join('.github', 'workflows', file));
}

const installerSource = await readFile(new URL('./install.sh', import.meta.url), 'utf8');
const installerSyntax = spawnSync('bash', ['-n'], { input: installerSource, encoding: 'utf8' });
if (installerSyntax.status !== 0)
  throw new Error(`Invalid bash in scripts/install.sh: ${installerSyntax.stderr}`);

const issueTemplateDirectory = new URL('../.github/ISSUE_TEMPLATE/', import.meta.url);
for (const file of await readdir(issueTemplateDirectory)) {
  if (!/\.ya?ml$/i.test(file)) continue;
  const form = parse(await readFile(new URL(file, issueTemplateDirectory), 'utf8'));
  if (
    !form ||
    typeof form.name !== 'string' ||
    typeof form.description !== 'string' ||
    !Array.isArray(form.body) ||
    form.body.length === 0
  )
    throw new Error(`GitHub issue form is malformed: ${file}`);
  const ids = new Set();
  for (const field of form.body) {
    if (!['markdown', 'input', 'textarea', 'dropdown', 'checkboxes'].includes(field.type))
      throw new Error(`Unsupported field type in GitHub issue form ${file}: ${field.type}`);
    if (!field.attributes || typeof field.attributes !== 'object')
      throw new Error(`Missing field attributes in GitHub issue form ${file}.`);
    if (field.type === 'markdown') {
      if (typeof field.attributes.value !== 'string')
        throw new Error(`Markdown field in GitHub issue form ${file} needs a value.`);
      continue;
    }
    if (typeof field.id !== 'string' || !/^[a-z0-9-]+$/.test(field.id) || ids.has(field.id))
      throw new Error(`Issue form field IDs must be unique kebab-case strings in ${file}.`);
    ids.add(field.id);
    if (typeof field.attributes.label !== 'string' || !field.attributes.label)
      throw new Error(`Issue form fields need a label in ${file}.`);
    if (
      field.type === 'checkboxes' &&
      (!Array.isArray(field.attributes.options) ||
        field.attributes.options.some((option) => typeof option.label !== 'string'))
    )
      throw new Error(`Checkbox fields need labeled options in ${file}.`);
  }
}
console.log(
  'Action metadata, workflow YAML, issue forms, dependency pins, and shell syntax are valid.',
);
