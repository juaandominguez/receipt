import { describe, expect, it } from 'vitest';
import { validatePinAnnotations } from '../scripts/action-validation.mjs';

describe('immutable Action pin annotations', () => {
  it('accepts the same version comment for a pin used in multiple files', () => {
    const source = 'uses: actions/upload-artifact@' + 'a'.repeat(40) + ' # v7.0.2';
    expect(() => validatePinAnnotations(source, '.github/workflows/ci.yml')).not.toThrow();
  });

  it('rejects conflicting version comments for one immutable pin', () => {
    const pin = 'actions/upload-artifact@' + 'a'.repeat(40);
    const source = `uses: ${pin} # v7.0.2\nuses: ${pin} # v4.6.2`;
    expect(() => validatePinAnnotations(source, '.github/workflows/release.yml')).toThrow(
      /Conflicting version comments/,
    );
  });
});
