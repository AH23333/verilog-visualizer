/**
 * UI 拉齐批 B14 闸：问题面板增强——
 *  ① 过滤算子（severity 开关／path＋message 子串／大小写不敏感／空串全表）；
 *  ② 分组算子（按文件首现序聚／⛔ 字母序）＋severity 计数（过滤前总数）；
 *  ③ 过滤态 store（查询/开关/折叠写读＋订阅派发＋跨挂载保持＝模块级）；
 *  ④ 接线源码钉（统一行形／过滤件／分组渲染／i18n 键／样式锚）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  filterRows, groupRowsByFile, countBySeverity,
  snapshotProblemsView, subscribeProblemsView, setProblemsQuery,
  toggleProblemsSeverity, toggleProblemsGroup, resetProblemsViewForTest,
  type PanelRow,
} from '../../src/app/problemsView';

const row = (path: string, severity: 'error' | 'warning', message = 'm', line: number | null = 1): PanelRow =>
  ({ path, line, message, severity, source: 'log' });

beforeEach(() => resetProblemsViewForTest());

describe('B14 ①：过滤算子', () => {
  const rows = [
    row('src/a.v', 'error', 'Undefined module foo'),
    row('src/b.v', 'warning', 'implicit wire'),
    row('tb/c.v', 'error', 'Syntax error'),
  ];
  it('severity 开关：关错误剩警告，关警告剩错误，全关＝空', () => {
    expect(filterRows(rows, '', false, true).map((r) => r.path)).toEqual(['src/b.v']);
    expect(filterRows(rows, '', true, false)).toHaveLength(2);
    expect(filterRows(rows, '', false, false)).toEqual([]);
  });
  it('查询串＝path＋message 两域・大小写不敏感・空串全表', () => {
    expect(filterRows(rows, 'TB/', true, true).map((r) => r.path)).toEqual(['tb/c.v']);   // path 域
    expect(filterRows(rows, 'FOO', true, true).map((r) => r.path)).toEqual(['src/a.v']);  // message 域
    expect(filterRows(rows, '  ', true, true)).toHaveLength(3);
    expect(filterRows(rows, '不存在', true, true)).toEqual([]);
  });
});

describe('B14 ②：分组与计数', () => {
  it('按文件首现序聚（⛔ 字母序——用户认问题来的先后）', () => {
    const rows = [row('z.v', 'error'), row('a.v', 'warning'), row('z.v', 'error', 'm2', 2)];
    const groups = groupRowsByFile(rows);
    expect(groups.map((g) => g.path)).toEqual(['z.v', 'a.v']);   // 首现序非字母序
    expect(groups[0].rows).toHaveLength(2);                      // 同文件聚进同组
    expect(groups[0].rows[1].line).toBe(2);                      // 组内保原序
  });
  it('severity 计数＝过滤前总数', () => {
    const counts = countBySeverity([row('a', 'error'), row('a', 'warning'), row('b', 'warning')]);
    expect(counts).toEqual({ errors: 1, warnings: 2 });
  });
});

describe('B14 ③：过滤态 store', () => {
  it('查询/severity/折叠写读＋订阅派发', () => {
    let ticks = 0;
    const off = subscribeProblemsView(() => { ticks += 1; });
    setProblemsQuery('a.v');
    expect(snapshotProblemsView().query).toBe('a.v');
    toggleProblemsSeverity('error');
    expect(snapshotProblemsView().showErrors).toBe(false);
    toggleProblemsSeverity('error');   // 再切回
    expect(snapshotProblemsView().showErrors).toBe(true);
    toggleProblemsGroup('src/a.v');
    expect(snapshotProblemsView().collapsed.has('src/a.v')).toBe(true);
    toggleProblemsGroup('src/a.v');
    expect(snapshotProblemsView().collapsed.size).toBe(0);
    expect(ticks).toBe(5);
    off();
    setProblemsQuery('x');
    expect(ticks).toBe(5);   // 退订后不再派
  });
  it('折叠集换代⛔ 就地改（旧快照不被新 toggle 污染）', () => {
    toggleProblemsGroup('a.v');
    const before = snapshotProblemsView().collapsed;
    toggleProblemsGroup('b.v');
    expect(before.has('b.v')).toBe(false);   // 旧快照冻在旧集
    expect(snapshotProblemsView().collapsed.has('b.v')).toBe(true);
  });
});

describe('B14 ④：接线源码钉', () => {
  it('BottomPanel 统一行形＋过滤件＋分组渲染', () => {
    const bp = readFile('src/app/BottomPanel.tsx');
    expect(bp, '统一行形').toContain('const allRows: PanelRow[] = [');
    expect(bp, '过滤框').toContain('data-workbench-problems-filter-input');
    expect(bp, 'severity 两钮').toContain("onClick={() => toggleProblemsSeverity('error')}");
    expect(bp, 'severity 两钮').toContain("onClick={() => toggleProblemsSeverity('warning')}");
    expect(bp, '组头折叠').toContain('onClick={() => toggleProblemsGroup(g.path)}');
    expect(bp, '组渲染').toContain('data-workbench-panel-group-head');
    expect(bp, '滤光诚实脸').toContain('data-workbench-panel-empty-filtered');
    expect(bp, '行跳法保住').toContain("requestIdeOpen({ kind: 'src', path: r.path, line: r.line })");
  });
  it('i18n 键＋样式锚', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['按文件或消息过滤', '错误：{n}（点击切换显隐）', '警告：{n}（点击切换显隐）', '没有匹配过滤条件的问题。']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
    const css = readFile('src/app/ide.css');
    for (const sel of ['.vv-bp-filter-input', '.vv-bp-filter-sev-on', '.vv-bp-group-head']) {
      expect(css.includes(sel), `样式锚在册：${sel}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
