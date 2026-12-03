import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667aj（c58）：树视图只留一颗头。
 * 旧形＝侧栏顶栏「工程文件」＋树节头「资源管理器」两条标题，刷新/折叠钮也两套。
 * 现形＝explorer/src/doc 不画顶栏，UnifiedTree 节头兼任视图头；折叠全部并入节头。
 */
describe('R667aj 树视图单节头', () => {
  const shell = read('src/app/IdeShell.tsx');
  const tree = read('src/app/UnifiedTree.tsx');

  it('树视图不画侧栏顶栏，搜索/大纲仍保留', () => {
    expect(shell).toContain("const treeSideView = sideView === 'explorer' || sideView === 'src' || sideView === 'doc';");
    expect(shell).toContain('{!treeSideView && (');
    expect(shell).toContain("{sideView === 'outline' ? t('大纲') : t('搜索')}");
    expect(shell, '旧工程文件顶栏名回流').not.toContain("t('工程文件')}</span>");
  });

  it('折叠全部并入树节头，三档同接', () => {
    expect(tree).toContain('onCollapseAll?: () => void;');
    expect(tree).toContain('data-workbench-collapse-all');
    expect(shell.match(/onCollapseAll=\{collapseTree\}/g)?.length).toBe(3);
    expect(shell).toContain('const collapseTree = () => {');
    expect(shell).toContain('setTreeEpoch((e) => e + 1);');
  });

  it('顶栏旧动作钮退役', () => {
    expect(shell).not.toContain('data-workbench-refresh title={t(\'刷新清单\')}');
    expect(shell).not.toContain('const curSecKey = sideView');
    expect(shell).not.toContain('const allOpen = !!secOpen');
  });
});
