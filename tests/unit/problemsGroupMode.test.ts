/**
 * UI 拉齐批 B41 闸：问题面板分组模态——
 *  ① groupRowsBySeverity（错误在前／组内序＝滤后原序／空档不产组⛔ 摆空组头）；
 *  ② groupRows 主人口（模态分流——file 同 groupRowsByFile 旧账）＋store 模态（缺省 file／换代⛔ 就地改）；
 *  ③ 接线钉（模态钮 aria/title 两档翻面／severity 组头图标词面分流⛔ 当文件名渲染）＋en 键。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  groupRows, groupRowsBySeverity, snapshotProblemsView, setProblemsGroupMode,
  resetProblemsViewForTest, type PanelRow,
} from '../../src/app/problemsView';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

const rows: PanelRow[] = [
  { path: 'b.v', line: 3, message: 'w1', severity: 'warning', source: 'log' },
  { path: 'a.v', line: 1, message: 'e1', severity: 'error', source: 'log' },
  { path: 'a.v', line: 2, message: 'w2', severity: 'warning', source: 'config' },
  { path: 'b.v', line: 9, message: 'e2', severity: 'error', source: 'log' },
];

beforeEach(() => resetProblemsViewForTest());

describe('B41 ①：groupRowsBySeverity', () => {
  it('错误在前＋组内序＝滤后原序（⛔ 重排）', () => {
    const g = groupRowsBySeverity(rows);
    expect(g.map((x) => x.path)).toEqual(['error', 'warning']);
    expect(g[0].rows.map((r) => r.message)).toEqual(['e1', 'e2']);
    expect(g[1].rows.map((r) => r.message)).toEqual(['w1', 'w2']);
  });
  it('空档不产组（⛔ 摆空组头）', () => {
    expect(groupRowsBySeverity(rows.filter((r) => r.severity === 'error')).map((x) => x.path)).toEqual(['error']);
    expect(groupRowsBySeverity([])).toEqual([]);
  });
});

describe('B41 ②：groupRows 主人口＋store 模态', () => {
  it('file 模态＝按文件首现序（B14 旧账不破）；severity 模态分流', () => {
    expect(groupRows(rows, 'file').map((x) => x.path)).toEqual(['b.v', 'a.v']);
    expect(groupRows(rows, 'severity').map((x) => x.path)).toEqual(['error', 'warning']);
  });
  it('store 缺省 file＋setProblemsGroupMode 换代（⛔ 就地改——订阅拿新引用）', () => {
    const s0 = snapshotProblemsView();
    expect(s0.groupMode).toBe('file');
    setProblemsGroupMode('severity');
    const s1 = snapshotProblemsView();
    expect(s1.groupMode).toBe('severity');
    expect(s1).not.toBe(s0);
    expect(s0.groupMode).toBe('file');   // 旧快照不被追改
  });
});

describe('B41 ③：接线钉', () => {
  const bp = readFile('src/app/BottomPanel.tsx');
  it('分组主人口（⛔ 组件里再写 if）＋模态钮两档翻面', () => {
    expect(bp).toContain('const groups = groupRows(filtered, view.groupMode);');
    expect(bp).toContain('data-workbench-problems-groupmode');
    expect(bp).toContain("setProblemsGroupMode(view.groupMode === 'severity' ? 'file' : 'severity')");
    expect(bp).toContain("aria-pressed={view.groupMode === 'severity'}");
  });
  it('severity 组头＝图标/词面分流（path 键位借放 severity id——⛔ 当文件名渲染）', () => {
    expect(bp).toContain("const sevHead = view.groupMode === 'severity' ? (g.path === 'error' ? 'error' : 'warning') : null;");
    expect(bp).toContain("const groupLabel = sevHead === 'error' ? t('错误') : sevHead === 'warning' ? t('警告') : g.path;");
    expect(bp).toContain('<span className="vv-bp-group-path" title={groupLabel}>{groupLabel}</span>');
  });
  it('en 键在场', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'分组：按严重度（点击切回按文件）':");
    expect(en).toContain("'分组：按文件（点击切到按严重度）':");
  });
});
