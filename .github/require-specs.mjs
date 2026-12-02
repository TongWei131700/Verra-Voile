import { globSync } from 'node:fs';

// OpenSpec accepts an empty inventory. Both projects keep a versioned baseline.
if (globSync('openspec/specs/**/spec.md').length === 0) {
  console.error('openspec/specs/ 中缺少正式规格。');
  process.exitCode = 1;
}
