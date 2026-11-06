/**
 * UI 拉齐批 B15 闸：设置页搜索过滤＋改动标记——
 *  ① 改动判定（没写＝未改／同值＝未改／异值＝改——布尔/数字/字符串同尺）；
 *  ② 行过滤（key 子串・大小写不敏感・空串全表）；
 *  ③ 接线源码钉（搜索框／N/M 读数／改动杠＋恢复钮走既有 commit 主人／i18n 键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { isModified, filterSpecRows } from '../../src/canvas/settingsSearch';
import { VV_WRITEABLE } from '../../shared/hostConfig';

describe('B15 ①：改动判定', () => {
  it('没写（undefined/null）＝未改（⛔ 拿名册默认冒充用户写的）', () => {
    expect(isModified(undefined, false)).toBe(false);
    expect(isModified(null, 16)).toBe(false);
  });
  it('同值＝未改（写了等于默认不是改动）；异值＝改', () => {
    expect(isModified(false, false)).toBe(false);
    expect(isModified(16, 16)).toBe(false);
    expect(isModified('metro', 'metro')).toBe(false);
    expect(isModified(true, false)).toBe(true);
    expect(isModified(32, 16)).toBe(true);
    expect(isModified('orthogonal', 'metro')).toBe(true);
  });
  it('字符串空串与 def 空串同值＝未改（blankMeansUnset 族）', () => {
    expect(isModified('', '')).toBe(false);
    expect(isModified('top', '')).toBe(true);
  });
});

describe('B15 ②：行过滤', () => {
  const rows = VV_WRITEABLE.map((spec) => ({ spec }));
  it('key 子串・大小写不敏感・空串全表', () => {
    expect(filterSpecRows(rows, '')).toHaveLength(VV_WRITEABLE.length);
    expect(filterSpecRows(rows, '  ')).toHaveLength(VV_WRITEABLE.length);
    expect(filterSpecRows(rows, 'GRID').every((r) => r.spec.key.toLowerCase().includes('grid'))).toBe(true);
    expect(filterSpecRows(rows, 'grid').length).toBeGreaterThan(0);
    expect(filterSpecRows(rows, '不存在的键')).toEqual([]);
  });
});

describe('B15 ③：接线源码钉', () => {
  it('搜索框＋N/M 读数＋空滤诚实脸', () => {
    const sp = readFile('src/canvas/SettingsPanel.tsx');
    expect(sp).toContain('data-testid="settings-search"');
    expect(sp).toContain('data-testid="settings-search-count"');
    expect(sp).toContain('data-testid="settings-search-empty"');
    expect(sp).toContain('const filteredRows = filterSpecRows(rows, query);');
  });
  it('改动杠＋恢复钮走既有 commit 主人（⛔ 另开写链）', () => {
    const sp = readFile('src/canvas/SettingsPanel.tsx');
    expect(sp).toContain('const modified = isModified(v, spec.def);');
    expect(sp).toContain('data-testid={modified ? `set-modified-${k}` : undefined}');
    expect(sp).toContain('data-testid={`set-reset-${k}`}');
    expect(sp).toContain('onClick={() => commit(k, spec.def as string | number | boolean)}');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['搜索设置', '{n}/{m} 颗', '没有匹配「{q}」的设置。', '恢复默认（{def}）']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
