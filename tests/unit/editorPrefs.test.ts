/**
 * UI 拉齐批 B2b/B2c 闸：语言模式＋缩进宽度——
 *  ① langLabel 映射（未知 id 诚实过手）＋覆盖/缺省记忆（localStorage 假桩：坏档/脏值照实缺席）；
 *  ② 快选流程（quickInput 单例 headless 驱动：选中＝切＋记忆、选回原档＝no-op、Esc＝不动）；
 *  ③ 台账四臂（有臂才动回执真值、无臂照实 false/null）。
 * ⚠ localStorage 假桩每用例一换（⛔ 串档）；模块读档在调用时（⛔ 装载期冻结），换桩即生效。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  langLabel, readLangOverride, writeLangOverride,
  readTabSizePref, writeTabSizePref,
  pickLanguageInteractive, pickTabSizeInteractive,
  pickEolInteractive, pickEncodingInteractive,
} from '../../src/app/editorPrefs';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
  currentFocusLanguage, currentFocusTabSize, setFocusLanguage, setFocusTabSize,
} from '../../src/app/workbenchFocus';
import { getActiveRequest, finishRequest } from '../../src/app/quickInput/quickInputService';

/** localStorage 假桩（Map 背；只实现本族用到的两颗方法）。 */
const makeStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    _map: m,
  };
};
let saved: unknown;
beforeEach(() => { saved = (globalThis as Record<string, unknown>).localStorage; });
afterEach(() => {
  if (saved === undefined) delete (globalThis as Record<string, unknown>).localStorage;
  else (globalThis as Record<string, unknown>).localStorage = saved;
});
const useStorage = () => {
  const s = makeStorage();
  (globalThis as Record<string, unknown>).localStorage = s;
  return s;
};

describe('B2b/B2c ①：显示名与记忆', () => {
  it('langLabel：三名在册＋未知 id 诚实过手（⛔ 编中文名）', () => {
    expect(langLabel('verilog')).toBe('Verilog');
    expect(langLabel('systemverilog')).toBe('SystemVerilog');
    expect(langLabel('plaintext')).toBeTruthy();
    expect(langLabel('brainfuck')).toBe('brainfuck');
  });
  it('语言覆盖：写读回环＋坏档/脏值/缺键照实 null', () => {
    const s = useStorage();
    expect(readLangOverride('a.v')).toBeNull();                       // 缺键
    writeLangOverride('a.v', 'systemverilog');
    expect(readLangOverride('a.v')).toBe('systemverilog');            // 回环
    expect(readLangOverride('b.v')).toBeNull();                       // 别颗文件不受影响
    writeLangOverride('a.v', 'brainfuck');
    expect(readLangOverride('a.v')).toBeNull();                       // 档位外＝脏值照实缺席
    s._map.set('vvh.wb.langOverrides', '{oops');
    expect(readLangOverride('a.v')).toBeNull();                       // 坏 JSON＝照实缺席（⛔ 抛炸）
  });
  it('缩进缺省：1–8 整数才算数，脏值照实 null；写读回环', () => {
    const s = useStorage();
    expect(readTabSizePref()).toBeNull();
    writeTabSizePref(8);
    expect(readTabSizePref()).toBe(8);
    s._map.set('vvh.wb.tabSize', '9');
    expect(readTabSizePref()).toBeNull();
    s._map.set('vvh.wb.tabSize', 'abc');
    expect(readTabSizePref()).toBeNull();
  });
});

describe('B2b/B2c ②：快选流程（quickInput 单例 headless 驱动）', () => {
  it('无源码格＝两颗都快选诚实拒（不发请求）', async () => {
    await pickLanguageInteractive();
    expect(getActiveRequest()).toBeNull();
    await pickTabSizeInteractive();
    expect(getActiveRequest()).toBeNull();
  });

  it('语言快选：选中＝切＋按文件记忆；当前档在 description 标记', async () => {
    useStorage();
    const calls: string[] = [];
    registerSourceEditor('src:l1', {
      path: () => 'top.v', selection: () => null,
      language: () => 'verilog', setLanguage: (l) => { calls.push(l); },
    });
    setActiveSourcePanel('src:l1');
    const p = pickLanguageInteractive();
    const req = getActiveRequest();
    expect(req?.kind).toBe('pick');
    if (req && req.kind === 'pick') {
      const cur = req.o.items.find((i) => i.description);
      expect(cur?.id, '当前档在候选项上标记').toBe('verilog');
      finishRequest(req, { id: 'systemverilog', label: 'SystemVerilog' });
    }
    await p;
    expect(calls).toEqual(['systemverilog']);
    expect(readLangOverride('top.v')).toBe('systemverilog');          // 按文件记住
    unregisterSourceEditor('src:l1');
  });

  it('语言快选：选回原档＝no-op（⛔ 白写覆盖）；Esc＝不动', async () => {
    useStorage();
    const calls: string[] = [];
    registerSourceEditor('src:l2', {
      path: () => 'lib.v', selection: () => null,
      language: () => 'verilog', setLanguage: (l) => { calls.push(l); },
    });
    setActiveSourcePanel('src:l2');
    const p1 = pickLanguageInteractive();
    const r1 = getActiveRequest();
    if (r1) finishRequest(r1, { id: 'verilog', label: 'Verilog' });   // 选回原档
    await p1;
    expect(calls).toEqual([]);
    expect(readLangOverride('lib.v')).toBeNull();
    const p2 = pickLanguageInteractive();
    const r2 = getActiveRequest();
    if (r2) finishRequest(r2, undefined);                             // Esc
    await p2;
    expect(calls).toEqual([]);
    unregisterSourceEditor('src:l2');
  });

  it('缩进快选：选中＝切＋记全局缺省；Esc＝不动', async () => {
    useStorage();
    const calls: number[] = [];
    registerSourceEditor('src:l3', {
      path: () => 'm.v', selection: () => null,
      tabSize: () => 4, setTabSize: (n) => { calls.push(n); },
    });
    setActiveSourcePanel('src:l3');
    const p = pickTabSizeInteractive();
    const req = getActiveRequest();
    expect(req?.kind).toBe('pick');
    if (req) finishRequest(req, { id: '8', label: '8 个空格' });
    await p;
    expect(calls).toEqual([8]);
    expect(readTabSizePref()).toBe(8);
    const p2 = pickTabSizeInteractive();
    const r2 = getActiveRequest();
    if (r2) finishRequest(r2, undefined);
    await p2;
    expect(calls).toEqual([8]);
    unregisterSourceEditor('src:l3');
  });

  // UI-144：确认前活动格被宿主换走，修改必须落在打开快选时那颗，⛔ 改到新活动格。
  it('UI-144：语言/行尾/编码确认前换走活动格，仍只改原目标格', async () => {
    useStorage();
    const a: string[] = [];
    const b: string[] = [];
    registerSourceEditor('src:a', {
      path: () => 'a.v', selection: () => null,
      language: () => 'verilog', setLanguage: (l) => { a.push(`lang:${l}`); },
      eol: () => 'LF', setEol: (e) => { a.push(`eol:${e}`); },
      encoding: () => 'utf-8', setEncoding: (e) => { a.push(`enc:${e}`); },
    });
    registerSourceEditor('src:b', {
      path: () => 'b.v', selection: () => null,
      language: () => 'verilog', setLanguage: (l) => { b.push(`lang:${l}`); },
      eol: () => 'LF', setEol: (e) => { b.push(`eol:${e}`); },
      encoding: () => 'utf-8', setEncoding: (e) => { b.push(`enc:${e}`); },
    });
    // 语言：pick 打开后切到 B，再确认
    setActiveSourcePanel('src:a');
    const pLang = pickLanguageInteractive();
    const rLang = getActiveRequest();
    setActiveSourcePanel('src:b');
    if (rLang) finishRequest(rLang, { id: 'systemverilog', label: 'SystemVerilog' });
    await pLang;
    expect(a).toEqual(['lang:systemverilog']);
    expect(b).toEqual([]);
    expect(readLangOverride('a.v')).toBe('systemverilog');
    expect(readLangOverride('b.v')).toBeNull();
    // 行尾：pick 后切到 B，再确认
    setActiveSourcePanel('src:a');
    const pEol = pickEolInteractive();
    const rEolPick = getActiveRequest();
    if (rEolPick) finishRequest(rEolPick, { id: 'CRLF', label: 'CRLF' });
    await Promise.resolve();
    const rEolConfirm = getActiveRequest();
    setActiveSourcePanel('src:b');
    if (rEolConfirm) finishRequest(rEolConfirm, true);
    await pEol;
    expect(a).toContain('eol:CRLF');
    expect(b.filter((x) => x.startsWith('eol:'))).toEqual([]);
    // 编码：同款
    setActiveSourcePanel('src:a');
    const pEnc = pickEncodingInteractive();
    const rEncPick = getActiveRequest();
    if (rEncPick) finishRequest(rEncPick, { id: 'utf-8-bom', label: 'UTF-8 with BOM' });
    await Promise.resolve();
    const rEncConfirm = getActiveRequest();
    setActiveSourcePanel('src:b');
    if (rEncConfirm) finishRequest(rEncConfirm, true);
    await pEnc;
    expect(a).toContain('enc:utf-8-bom');
    expect(b.filter((x) => x.startsWith('enc:'))).toEqual([]);
    unregisterSourceEditor('src:a');
    unregisterSourceEditor('src:b');
  });
});

describe('B2b/B2c ③：台账四臂', () => {
  it('有臂才动回执真值；无臂照实 false/null（⛔ 无声失败）', () => {
    registerSourceEditor('src:l4', { path: () => 'n.v', selection: () => null });
    setActiveSourcePanel('src:l4');
    expect(currentFocusLanguage()).toBeNull();
    expect(currentFocusTabSize()).toBeNull();
    expect(setFocusLanguage('systemverilog')).toBe(false);
    expect(setFocusTabSize(2)).toBe(false);
    unregisterSourceEditor('src:l4');
  });
});

describe('B2b/B2c ④：壳接线源码钉', () => {
  const read = (p: string): string => readFileSyncJoin(p);
  it('SourcePanel：建格铺记忆＋四臂注册＋改名 retarget 先问覆盖', () => {
    const shell = read('src/app/IdeShell.tsx');
    expect(shell, '建格铺语言覆盖').toContain('monaco.editor.setModelLanguage(model0, langOv)');
    expect(shell, '建格铺缩进缺省').toContain('model0.updateOptions({ tabSize: tsPref })');
    expect(shell, '覆盖读档在 setModelLanguage 之前（先铺后读才读到真值）').toContain('const langOv = readLangOverride(path);');
    expect(shell, 'language 臂现读').toContain('language: () => ed?.getModel()?.getLanguageId() ?? null,');
    expect(shell, 'tabSize 臂现读').toContain('tabSize: () => ed?.getModel()?.getOptions().tabSize ?? null,');
    expect(shell, '改名 retarget 也先问覆盖（⛔ 只认后缀）')
      .toContain('setModelLanguage(model, readLangOverride(path) ?? langOf(path))');
  });
  it('状态栏两颗在右簇＋命令在册', () => {
    const shell = read('src/app/IdeShell.tsx');
    expect(shell).toContain('<StatusTabSize />');
    expect(shell).toContain('<StatusLanguage />');
    const defs = read('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'editor.changeLanguageMode'");
    const sb = read('src/app/StatusBar.tsx');
    expect(sb).toContain('data-workbench-status-language');
    expect(sb).toContain('data-workbench-status-tabsize');
  });
});

// 尾部工具（与 ideShell.test 同款的读文件——⛔ 引测试间依赖）
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function readFileSyncJoin(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
