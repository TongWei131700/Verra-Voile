import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';

const specPath = /^openspec\/(?:changes\/(?!archive\/|\.)[^/]+\/)?specs\/(?:(?!\.)[^/]+\/)+spec\.md$/;
const implementationPath = /^(?:src\/|public\/|radar\/|android\/|ios\/|(?:index\.html|vite\.config\.js|capacitor\.config\.ts|package(?:-lock)?\.json|scripts\/prerender\.cjs)$)/;
const docsOrTests = /(?:\.md$|\.(?:test|spec)\.[^/]+$|(?:^|\/)(?:__tests__|tests?|androidTest)\/)/;

// pull_request checks out GitHub's test merge. Its first parent is the target branch.
const paths = execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', 'HEAD^1', 'HEAD', '--'], {
  encoding: 'utf8',
}).split('\0');

if (!paths.some(path => implementationPath.test(path) && !docsOrTests.test(path))) {
  console.log('本次 PR 未改动业务实现。');
} else if (paths.some(path => specPath.test(path) && (path.startsWith('openspec/specs/') || existsSync(path)))) {
  console.log('本次 PR 包含规格变更。');
} else {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const body = (event.pull_request?.body ?? '').replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  const lines = body.split(/\r?\n/).map(line => line.trim());
  const references = lines.map(line => /^OpenSpec[:：]\s*(.+)$/i.exec(line)?.[1]);
  const linkedSpec = references.some(path => path && specPath.test(path) && statSync(path, { throwIfNoEntry: false })?.isFile());
  const reason = lines.some(line => {
    const explanation = /^无行为变化[:：](.*)$/.exec(line)?.[1].trim();
    return explanation && !/^<[^<>]*>$/.test(explanation);
  });

  if (linkedSpec || reason) {
    console.log(linkedSpec ? 'PR 已关联现有规格。' : 'PR 已说明此次改动保持原有行为的原因。');
  } else {
    console.error('业务实现已变更。请提交对应的 spec.md，或在 PR 正文单独填写一行：');
    console.error('  OpenSpec: 后接仓库内已有正式规格或活动变更规格的完整路径');
    console.error('  无行为变化: 后接此次改动保持原有行为的具体原因');
    process.exitCode = 1;
  }
}
