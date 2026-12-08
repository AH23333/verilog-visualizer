/**
 * UI 拉齐批 B15/B46/B64 闸：设置页搜索＋改动标记——
 *  ① 改动判定（没写＝未改／同值＝未改／异值＝改——布尔/数字/字符串同尺）；
 *  ② 模糊行过滤（B64 起：key＋描述两语料子序列模糊〔quickInputService fuzzyScore 同颗——
 *     ⛔ 第二份模糊实现〕，空串全表，⛔ 按分重排＝保名册原序）＋命中高亮区间；
 *  ③ 高亮并段算子（连续命中并段，⛔ 每字符一颗 <mark>）；
 *  ④ 改动过滤两路（@modified 精确词＋onlyModified 开关，同效，叠加 AND）；
 *  ⑤ 描述表名册完备钉＋接线源码钉（搜索框/开关/N-M 读数/改动杠＋恢复钮/i18n 键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { isModified, searchSpecRows, highlightParts, MODIFIED_QUERY } from '../../src/canvas/settingsSearch';
import { SETTINGS_DESC } from '../../src/canvas/SettingsPanel';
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

describe('B64 ②：模糊行过滤（key＋描述两语料，保名册原序）', () => {
  const rows = VV_WRITEABLE.map((spec) => ({ spec }));
  it('空串/全空白＝全表且无高亮', () => {
    const all = searchSpecRows(rows, '');
    expect(all).toHaveLength(VV_WRITEABLE.length);
    expect(all.every((h) => h.keyRanges.length === 0 && h.descRanges.length === 0)).toBe(true);
    expect(searchSpecRows(rows, '  ')).toHaveLength(VV_WRITEABLE.length);
  });
  it('key 模糊命中：GRID＝三颗网格键（名册原序，⛔ 按分重排）', () => {
    expect(searchSpecRows(rows, 'GRID').map((h) => h.row.spec.key)).toEqual([
      'sandbox.gridSize', 'sandbox.showGrid', 'sandbox.snapToGrid',
    ]);
    expect(searchSpecRows(rows, '不存在的键')).toEqual([]);
  });
  it('描述语料也中（describe 取词器注入——纯件不带 i18n 档态）；命中区间照实', () => {
    const fake = [
      { spec: { key: 'a.showGrid', def: true }, v: undefined },
      { spec: { key: 'b.speed', def: 10 }, v: undefined },
    ];
    const describe = (k: string) => ({ 'a.showGrid': '在画布上显示网格', 'b.speed': '仿真速度' } as Record<string, string>)[k] ?? '';
    const out = searchSpecRows(fake, '网格', { describe });
    expect(out.map((h) => h.row.spec.key)).toEqual(['a.showGrid']);
    expect(out[0].keyRanges).toEqual([]);          // 命描述不命 key＝key 不亮
    expect(out[0].descRanges).toEqual([6, 7]);     // 「网格」在「在画布上显示网格」的连续下标
  });
  it('key 与描述都中＝两字段都亮；缺描述的键＝只吃 key 搜（回落空串 ⛔ 炸）', () => {
    const fake = [{ spec: { key: 'grid', def: 16 }, v: undefined }];
    const both = searchSpecRows(fake, 'grid', { describe: () => 'grid size' });
    expect(both[0].keyRanges).toHaveLength(4);
    expect(both[0].descRanges).toHaveLength(4);
    const noDesc = searchSpecRows(fake, 'grid');
    expect(noDesc).toHaveLength(1);
    expect(noDesc[0].descRanges).toEqual([]);
    expect(searchSpecRows(fake, 'xyz')).toEqual([]);
  });
});

describe('B64 ③：高亮并段算子', () => {
  it('空 ranges＝一段不亮；连续并段；断开分段（铺满全串不漏字）', () => {
    expect(highlightParts('grid', [])).toEqual([{ text: 'grid', hit: false }]);
    expect(highlightParts('gridSize', [0, 1, 2, 3])).toEqual([
      { text: 'grid', hit: true }, { text: 'Size', hit: false },
    ]);
    expect(highlightParts('abc', [0, 2])).toEqual([
      { text: 'a', hit: true }, { text: 'b', hit: false }, { text: 'c', hit: true },
    ]);
  });
});

describe('B46/B64 ④：改动过滤两路（@modified 词＋onlyModified 开关）', () => {
  const rows = [
    { spec: { key: 'a', def: 16 }, v: 32 },           // 改了
    { spec: { key: 'b', def: 16 }, v: 16 },           // 写了＝默认（未改）
    { spec: { key: 'c', def: false }, v: undefined }, // 没写（未改）
    { spec: { key: 'modded', def: 'x' }, v: 'y' },    // 改了
  ];
  it('@modified 精确词＝只列改动行（大小写不敏感）且无高亮', () => {
    const out = searchSpecRows(rows, MODIFIED_QUERY);
    expect(out.map((h) => h.row.spec.key)).toEqual(['a', 'modded']);
    expect(out.every((h) => h.keyRanges.length === 0 && h.descRanges.length === 0)).toBe(true);
    expect(searchSpecRows(rows, '@MODIFIED')).toHaveLength(2);
  });
  it('onlyModified 开关＝同效；与查询叠加 AND（改动行里再搜名）', () => {
    expect(searchSpecRows(rows, '', { onlyModified: true }).map((h) => h.row.spec.key)).toEqual(['a', 'modded']);
    expect(searchSpecRows(rows, 'mod', { onlyModified: true }).map((h) => h.row.spec.key)).toEqual(['modded']);
  });
  it('半截词落回模糊搜（⛔ 前缀猜词——"@mod" 不是过滤词）', () => {
    // '@mod' 不是过滤词（精确匹配才作数）→ 落回模糊搜：没哪个 key 含 '@'＝空；
    // 不带 @ 的 'mod' 照常模糊＝中 'modded'（搜索语义没被过滤词路径吃掉）。
    expect(searchSpecRows(rows, '@mod')).toEqual([]);
    expect(searchSpecRows(rows, 'mod').map((h) => h.row.spec.key)).toEqual(['modded']);
    expect(searchSpecRows(rows, '@')).toEqual([]);
  });
});

describe('B15/B64 ⑤：接线源码钉', () => {
  it('搜索框＋N/M 读数＋空滤诚实脸＋模糊搜索线', () => {
    const sp = readFile('src/canvas/SettingsPanel.tsx');
    expect(sp).toContain('data-testid="settings-search"');
    expect(sp).toContain('data-testid="settings-search-count"');
    expect(sp).toContain('data-testid="settings-search-empty"');
    expect(sp).toContain('searchSpecRows(rows, query, { onlyModified');
    // R1041：普通设置页仍是原来那颗；快捷键页复用同一颗顶部搜索框（受控给 KeybindingsView）。
    expect(sp).toContain("placeholder={kbMode ? t('按名称或键位搜索快捷键') : t('搜索设置（模糊匹配，@modified＝只看改动）')}");
    expect(sp).toContain('onChange={(e) => (kbMode ? setKbQuery : setQuery)(e.target.value)}');
  });
  it('R1041：快捷键主人接受受控搜索串，嵌入形摘掉重复搜索框', () => {
    const kb = readFile('src/app/KeybindingsView.tsx');
    expect(kb).toContain('query?: string;');
    expect(kb).toContain('onQueryChange?: (query: string) => void;');
    expect(kb).toContain('hideSearch?: boolean;');
    expect(kb).toContain('const query = props.query !== undefined ? props.query : localQuery;');
    expect(kb).toContain('const setQuery = props.onQueryChange ?? setLocalQuery;');
    expect(kb).toContain('{!props.hideSearch && (');
  });
  it('「只看已修改」开关（aria-pressed 真态）＋高亮 mark＋描述行', () => {
    const sp = readFile('src/canvas/SettingsPanel.tsx');
    expect(sp).toContain('data-testid="settings-modified-toggle"');
    expect(sp).toContain('aria-pressed={onlyModified}');
    expect(sp).toContain('<mark');
    expect(sp).toContain('data-testid={`set-desc-${k}`}');
    expect(sp).toContain('export const SETTINGS_DESC');
  });
  it('改动杠＋恢复钮走既有 commit 主人（⛔ 另开写链）', () => {
    const sp = readFile('src/canvas/SettingsPanel.tsx');
    expect(sp).toContain('const modified = isModified(v, spec.def);');
    expect(sp).toContain('data-testid={modified ? `set-modified-${k}` : undefined}');
    expect(sp).toContain('data-testid={`set-reset-${k}`}');
    expect(sp).toContain('onClick={() => { if (!busy[k]) commit(k, spec.def as string | number | boolean); }}');
  });
  it('描述表名册完备（名册加键忘补描述＝那颗描述搜永远哑；反方向孤儿词也抓）', () => {
    for (const s of VV_WRITEABLE) {
      expect(typeof SETTINGS_DESC[s.key], `缺描述：${s.key}`).toBe('string');
    }
    for (const k of Object.keys(SETTINGS_DESC)) {
      expect(VV_WRITEABLE.some((s) => s.key === k), `描述表孤儿：${k}`).toBe(true);
    }
  });
  it('SHARED_VOCAB 登记描述全表（F3 反向闸的正面半场）', async () => {
    const { SHARED_VOCAB } = await import('../../src/i18n');
    const missing = Object.values(SETTINGS_DESC).filter((d) => !SHARED_VOCAB.has(d));
    expect(missing).toEqual([]);
  });
  it('i18n 键在册（新 placeholder／开关／空滤话／描述样本；B46 旧 placeholder 随批退役）', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of [
      '搜索设置', '{n}/{m} 颗', '当前值里没有匹配「{q}」的设置。', '恢复默认（{def}）',
      '搜索设置（模糊匹配，@modified＝只看改动）', '只看已修改（等同 @modified）', '已修改', '没有已修改的设置。',
      '画布网格大小', '界面语言（auto＝跟随宿主）', '绑定策略（auto＝同名兜底；strict＝未录入不兜底）',
    ]) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
    expect(en.includes("'搜索设置（@modified＝只看改动）':")).toBe(false);
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
