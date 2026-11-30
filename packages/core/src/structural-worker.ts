import ts from 'typescript';
import { parentPort, workerData } from 'node:worker_threads';

interface StructuralFile {
  file: string;
  content: string;
}

interface StructuralWorkerData {
  mode: 'forbidden-import' | 'forbidden-call';
  files: StructuralFile[];
  targets: string[];
}

interface Evidence {
  file: string;
  line: number;
  text: string;
}

interface StructuralResult {
  matches: number;
  evidence: Evidence[];
  invalid: Evidence[];
}

const MAX_EVIDENCE = 20;
const data = workerData as StructuralWorkerData;
const targets = new Set(data.targets);
const result: StructuralResult = { matches: 0, evidence: [], invalid: [] };

function scriptKind(file: string): ts.ScriptKind | undefined {
  if (/\.tsx$/iu.test(file)) return ts.ScriptKind.TSX;
  if (/\.jsx$/iu.test(file)) return ts.ScriptKind.JSX;
  if (/\.(?:mjs|cjs|js)$/iu.test(file)) return ts.ScriptKind.JS;
  if (/\.(?:mts|cts|ts)$/iu.test(file)) return ts.ScriptKind.TS;
  return undefined;
}

function staticCallee(expression: ts.Expression): string | null {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) {
    const base = staticCallee(expression.expression);
    return base ? `${base}.${expression.name.text}` : null;
  }
  if (ts.isParenthesizedExpression(expression)) return staticCallee(expression.expression);
  return null;
}

function record(source: ts.SourceFile, node: ts.Node, isMatch: boolean): void {
  if (!isMatch) return;
  const position = node.getStart(source);
  const line = source.getLineAndCharacterOfPosition(position).line;
  const evidence = {
    file: source.fileName,
    line: line + 1,
    text: sourceLine(source, position).slice(0, 500),
  };
  result.matches += 1;
  if (result.evidence.length < MAX_EVIDENCE) result.evidence.push(evidence);
}

function sourceLine(source: ts.SourceFile, position: number): string {
  const start = source.getLineStarts()[source.getLineAndCharacterOfPosition(position).line] ?? 0;
  const next = source.getLineStarts()[source.getLineAndCharacterOfPosition(position).line + 1];
  return source.text.slice(start, next === undefined ? undefined : next).replace(/[\r\n]+$/u, '');
}

for (const item of data.files) {
  const kind = scriptKind(item.file);
  if (kind === undefined) {
    result.invalid.push({ file: item.file, line: 1, text: 'Unsupported source file type.' });
    continue;
  }
  const source = ts.createSourceFile(item.file, item.content, ts.ScriptTarget.Latest, true, kind);
  // The parser exposes this array at runtime, although TypeScript omits it from SourceFile's public type.
  const parseDiagnostics =
    (source as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ??
    [];
  if (parseDiagnostics.length) {
    const diagnostic = parseDiagnostics[0];
    const position = diagnostic?.start ?? 0;
    result.invalid.push({
      file: item.file,
      line: source.getLineAndCharacterOfPosition(position).line + 1,
      text: 'Source has syntax errors and could not be checked.',
    });
    continue;
  }

  const visit = (node: ts.Node): void => {
    if (data.mode === 'forbidden-import') {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteralLike(node.moduleSpecifier)
      ) {
        record(source, node.moduleSpecifier, targets.has(node.moduleSpecifier.text));
      } else if (
        ts.isImportEqualsDeclaration(node) &&
        ts.isExternalModuleReference(node.moduleReference)
      ) {
        const expression = node.moduleReference.expression;
        if (expression && ts.isStringLiteralLike(expression))
          record(source, expression, targets.has(expression.text));
      } else if (ts.isCallExpression(node)) {
        const callee = staticCallee(node.expression);
        const argument = node.arguments[0];
        if (
          (node.expression.kind === ts.SyntaxKind.ImportKeyword || callee === 'require') &&
          argument &&
          ts.isStringLiteralLike(argument)
        )
          record(source, argument, targets.has(argument.text));
      }
    } else if (ts.isCallExpression(node)) {
      const callee = staticCallee(node.expression);
      if (callee && targets.has(callee)) record(source, node.expression, true);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

parentPort?.postMessage(result);
parentPort?.close();
