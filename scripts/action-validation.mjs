export function validatePinAnnotations(source, file) {
  const versionsByPin = new Map();
  for (const [index, line] of source.split(/\r?\n/u).entries()) {
    const match = line.match(/^\s*uses:\s*([^#\s]+@[a-f0-9]{40})\s+#\s*(v[\w.-]+)\s*$/iu);
    if (!match) continue;
    const pin = match[1].toLowerCase();
    const version = match[2];
    const previous = versionsByPin.get(pin);
    if (previous && previous.version !== version) {
      throw new Error(
        `Conflicting version comments for ${match[1]}: ${previous.version} in ${previous.file}:${previous.line} and ${version} in ${file}:${index + 1}.`,
      );
    }
    versionsByPin.set(pin, { version, file, line: index + 1 });
  }
}
