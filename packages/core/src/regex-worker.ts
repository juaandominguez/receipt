import { parentPort, workerData } from 'node:worker_threads';

interface RegexWorkerInput {
  pattern: string;
  flags: string;
  lines: string[];
}

try {
  const { pattern, flags, lines } = workerData as RegexWorkerInput;
  const expression = new RegExp(pattern, flags);
  const matches: number[] = [];
  lines.forEach((line, index) => {
    expression.lastIndex = 0;
    if (expression.test(line)) matches.push(index);
  });
  parentPort?.postMessage({ matches });
} catch (error) {
  parentPort?.postMessage({ error: error instanceof Error ? error.message : String(error) });
} finally {
  parentPort?.close();
}
