import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R667ph：首页嵌套 main 地标治理', () => {
  it('编辑器保持唯一 main，首页改命名 region', () => {
    const shell = read('src/app/IdeShell.tsx');
    const home = read('src/app/Home.tsx');
    expect(shell).toContain('data-workbench-editor ref={editorDropRef} role="main" aria-label={t(\'编辑器\')}');
    expect(home).toContain('className="home" role="region" aria-label={t(\'首页\')}');
    expect(home).not.toContain('className="home" role="main"');
  });
});
