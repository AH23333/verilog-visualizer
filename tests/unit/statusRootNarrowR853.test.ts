import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R853：状态栏窄宽先保工程目录名', () => {
  const shell = read('src/app/IdeShell.tsx');
  const css = read('src/app/ide.css');

  it('前缀与目录名拆节点，全路径仍留在 title', () => {
    expect(shell).toContain('className="ide-status-root" title={status?.projectRoot ?? undefined}');
    expect(shell).toContain('<span className="ide-status-root-prefix">{t(\'工程目录：\')}</span>');
    expect(shell).toContain('<span className="ide-status-root-full">{projectRootLabel}</span>');
    expect(shell).toContain('<span className="ide-status-root-base">{projectRootBase}</span>');
    expect(shell).toContain('{status?.projectRoot');
  });

  it('≤480 只留目录基名；≤420 收清单合计，问题计数与通知铃不动', () => {
    expect(css).toContain('@media (max-width: 480px) {');
    expect(css).toContain('.ide-status-root-prefix { display: none; }');
    expect(css).toContain('.ide-status-root-full { display: none; }');
    expect(css).toContain('.ide-status-root-base { display: inline; }');
    expect(css).toContain('@media (max-width: 420px) {');
    expect(css).toContain('.ide-status-right [data-workbench-status-counts] {');
    expect(css).toContain('clip: rect(0, 0, 0, 0);');
    expect(css).not.toContain('@media (max-width: 420px) { .ide-status-right [data-workbench-status-counts] { display: none; } }');
    expect(css).toContain('.ide-status-left .ide-status-root-full,');
  });
});
