/**
 * UI 拉齐批 B77 闸：设置族扩容并全部接到真实行为——
 *  ① 读写纯逻辑（readEditorSettings 型检取型〔出界/坏型/名单外＝undefined〕、setTopLevelJsonValue
 *    保形写〔注释不动/插入⛔ 尾逗号〕、guessIndentation 三派判据、trim 两算子〔CRLF 保尾〕）；
 *  ② 运行档（写档广播＋幂等闸〔同形不重播〕＋订阅退订）＋模型广播臂（updateAllModelOptions 真派到臂）；
 *  ③ 生效接线钉（建格铺档设置优先×7、detectIndentation 无显式才猜、保存修剪先修再取版本号、
 *    自动保存两档〔afterDelay 防抖/onFocusChange 退下那拍〕、装载跟拍、生效广播、设置页行、
 *    zoomBaseFontSize 基准、en 键）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  EDITOR_SETTING_SPECS, readEditorSettings, setTopLevelJsonValue,
  editorSettingsCurrent, setEditorSettingsCurrent, subscribeEditorSettings,
  guessIndentation, trimTrailingWhitespace, trailingWhitespaceLines,
} from '../../src/app/editorSettings';
import { zoomBaseFontSize } from '../../src/app/editorActions';
import { registerSourceEditor, unregisterSourceEditor, updateAllModelOptions } from '../../src/app/workbenchFocus';

describe('B77 ①：读写纯逻辑', () => {
  it('readEditorSettings：按名册取型（出界/坏型/名单外＝undefined 照实缺省）', () => {
    const s = readEditorSettings(`{
      // 用户的注释
      "editor.fontSize": 16,
      "editor.lineHeight": 24,
      "editor.fontFamily": "Cascadia Mono",
      "editor.tabSize": 2,
      "editor.insertSpaces": false,
      "editor.detectIndentation": false,
      "files.autoSave": "afterDelay",
      "files.trimTrailingWhitespace": true,
      "editor.renderWhitespace": true,
      "editor.wordWrap": "on",
      "editor.minimap": false,
      "editor.tabSize.bad": 99,
      "editor.fontSize.bad": "big"
    }`);
    expect(s).toEqual({
      fontSize: 16, lineHeight: 24, fontFamily: 'Cascadia Mono', tabSize: 2,
      insertSpaces: false, detectIndentation: false, autoSave: 'afterDelay',
      trimTrailingWhitespace: true, renderWhitespace: true, wordWrap: 'on', minimap: false,
    });
    expect(readEditorSettings('{"editor.fontSize": 3}'), '出界（<min 6）').toEqual({});
    expect(readEditorSettings('{"files.autoSave": "sometimes"}'), '名单外枚举').toEqual({});
    expect(readEditorSettings('{"editor.minimap": "yes"}'), '布尔坏型').toEqual({});
    expect(readEditorSettings('not json at all'), '坏档＝空档').toEqual({});
  });
  it('setTopLevelJsonValue：替换只动值（注释/换行风格 ⛔ 动），插入 ⛔ 留尾逗号', () => {
    const src = '{\n  // 用户的注释\n  "editor.fontSize": 14,\n  "files.autoSave": "off"\n}';
    expect(setTopLevelJsonValue(src, 'editor.fontSize', 18))
      .toBe('{\n  // 用户的注释\n  "editor.fontSize": 18,\n  "files.autoSave": "off"\n}');
    expect(setTopLevelJsonValue(src, 'files.autoSave', 'afterDelay'))
      .toBe('{\n  // 用户的注释\n  "editor.fontSize": 14,\n  "files.autoSave": "afterDelay"\n}');
    expect(setTopLevelJsonValue(src, 'editor.minimap', false))
      .toBe('{\n  "editor.minimap": false,\n  // 用户的注释\n  "editor.fontSize": 14,\n  "files.autoSave": "off"\n}');
    expect(setTopLevelJsonValue('{}', 'editor.fontSize', 16)).toBe('{\n  "editor.fontSize": 16\n}');
    // 77-1：注释里的同名键⛔ 算命中——真键照改、注释一字不动（旧正则会把注释行改成值）
    const commented = '{\n  // "editor.fontSize": 99,\n  /* "editor.fontSize": 88 */\n  "editor.fontSize": 14\n}';
    expect(setTopLevelJsonValue(commented, 'editor.fontSize', 18))
      .toBe('{\n  // "editor.fontSize": 99,\n  /* "editor.fontSize": 88 */\n  "editor.fontSize": 18\n}');
    // 字符串值里的同名键同样⛔ 算；重复顶层键按 JSON 语义改最后生效那颗
    const duplicated = '{\n  "note": "\\"editor.fontSize\\": 99",\n  "editor.fontSize": 14,\n  "editor.fontSize": 15\n}';
    expect(setTopLevelJsonValue(duplicated, 'editor.fontSize', 18))
      .toBe('{\n  "note": "\\"editor.fontSize\\": 99",\n  "editor.fontSize": 14,\n  "editor.fontSize": 18\n}');
    // 嵌套同名键⛔ 当顶层命中（不在顶层＝插入新键）
    expect(setTopLevelJsonValue('{"editor": {"fontSize": 14}}', 'editor.fontSize', 18))
      .toBe('{\n  "editor.fontSize": 18,"editor": {"fontSize": 14}}');
    // 写读两头对得上（写进去的形状读回来还是那颗）
    expect(readEditorSettings(setTopLevelJsonValue('{}', 'editor.tabSize', 2)).tabSize).toBe(2);
    expect(readEditorSettings(setTopLevelJsonValue('{}', 'editor.wordWrap', 'on')).wordWrap).toBe('on');
  });
  it('guessIndentation：制表符居多＝制表符档；空格居多＝GCD 宽度（只在 2/4/8 挑）；两派相当/样本少＝不动', () => {
    expect(guessIndentation('module a;\n\treg x;\n\treg y;\nendmodule')).toEqual({ tabSize: 4, insertSpaces: false });
    expect(guessIndentation('module a;\n    reg x;\n        reg y;\nendmodule')).toEqual({ tabSize: 4, insertSpaces: true });
    expect(guessIndentation('module a;\n  reg x;\n    reg y;\nendmodule')).toEqual({ tabSize: 2, insertSpaces: true });
    expect(guessIndentation('module a;\nendmodule')).toBeNull();
    expect(guessIndentation('')).toBeNull();
    expect(guessIndentation('module a;\n   reg x;\n     reg y;\nendmodule'), 'GCD 不在 {2,4,8}＝不猜').toBeNull();
  });
  it('trim 两算子：行尾空白修剪＋CRLF 保尾（⛔ 顺手改 EOL）；行号 1 基', () => {
    expect(trimTrailingWhitespace('a  \r\nb\t\r\nc \n')).toBe('a\r\nb\r\nc\n');
    expect(trailingWhitespaceLines('a  \nb\nc \n')).toEqual([1, 3]);
    expect(trailingWhitespaceLines('a\nb\n')).toEqual([]);
  });
});

describe('B77 ②：运行档与广播臂', () => {
  beforeEach(() => setEditorSettingsCurrent({}));
  it('写档广播＋幂等闸（同形不重播＝自家回声/跟拍重读不搅扰）', () => {
    const got: Array<unknown> = [];
    const off = subscribeEditorSettings((s) => got.push(s));
    setEditorSettingsCurrent({ fontSize: 16 });
    setEditorSettingsCurrent({ fontSize: 16 });   // 同形＝幂等闸
    setEditorSettingsCurrent({ fontSize: 18 });
    off();
    setEditorSettingsCurrent({ fontSize: 20 });
    expect(got).toEqual([{ fontSize: 16 }, { fontSize: 18 }]);
    expect(editorSettingsCurrent().fontSize).toBe(20);
  });
  it('updateAllModelOptions：tabSize/insertSpaces 派到臂（臂缺席照实跳过＋回执真颗数）', () => {
    const calls: string[] = [];
    registerSourceEditor('src:a.v', {
      path: () => 'a.v', selection: () => null,
      setTabSize: (n) => calls.push(`ts:${n}`), setInsertSpaces: (b) => calls.push(`is:${b}`),
    });
    registerSourceEditor('src:b.v', { path: () => 'b.v', selection: () => null });   // 无臂颗
    try {
      expect(updateAllModelOptions({ tabSize: 2 })).toBe(1);
      expect(updateAllModelOptions({ insertSpaces: false })).toBe(1);
      expect(calls).toEqual(['ts:2', 'is:false']);
    } finally {
      unregisterSourceEditor('src:a.v'); unregisterSourceEditor('src:b.v');
    }
  });
  it('zoomBaseFontSize：设置在场＝设置基准，缺席＝14（⛔ 两颗基准真源）', () => {
    expect(zoomBaseFontSize()).toBe(14);
    setEditorSettingsCurrent({ fontSize: 18 });
    expect(zoomBaseFontSize()).toBe(18);
    setEditorSettingsCurrent({});
  });
});

describe('B77 ③：生效接线钉', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  it('建格铺档设置优先（视觉族×6＋模型族×2）', () => {
    expect(shell).toContain('fontSize: editorSettingsCurrent().fontSize ?? (BASE_FONT_SIZE + readFontZoom())');
    expect(shell).toContain('minimap: { enabled: editorSettingsCurrent().minimap ?? readMinimapPref() ?? true }');
    expect(shell).toContain('lineHeight: editorSettingsCurrent().lineHeight ?? 19');
    expect(shell).toContain('wordWrap: editorSettingsCurrent().wordWrap ?? \'off\'');
    expect(shell).toContain('editorSettingsCurrent().renderWhitespace ?? readRenderWhitespacePref() ?? false');
    expect(shell).toContain('const tsPref = editorSettingsCurrent().tabSize ?? readTabSizePref();');
    expect(shell).toContain('const isPref = editorSettingsCurrent().insertSpaces ?? readInsertSpacesPref();');
  });
  it('detectIndentation：无显式宽度才猜（设置或记忆在场＝不动用户档）', () => {
    expect(shell).toContain('editorSettingsCurrent().detectIndentation ?? true');
    expect(shell).toContain('guessIndentation(model0.getValue())');
  });
  it('保存修剪：先修（模型编辑）再取正文/版本号（⛔ 编辑器与磁盘两张脸）', () => {
    expect(shell).toContain('trailingWhitespaceLines(model.getValue())');
    expect(shell).toContain('model.pushEditOperations([], lines.map((ln) => {');
    const seg = shell.slice(shell.indexOf('trailingWhitespaceLines(model.getValue())'));
    expect(seg.indexOf('pushEditOperations')).toBeLessThan(seg.indexOf('const content = ed.getValue();'));
  });
  it('自动保存两档：afterDelay 防抖 1s＋onFocusChange 退下那拍＋窗口失焦也存＋存成收计时', () => {
    expect(shell).toContain('syncDirtyTitle(); notifyFocus(); bumpCursor(); scheduleJournalSync(); scheduleAutoSave();');
    expect(shell).toContain("if (editorSettingsCurrent().autoSave !== 'afterDelay') return;");
    expect(shell).toContain('autoSaveTimerRef.current = setTimeout(() => {');
    expect(shell).toContain('}, 1000);');
    expect(shell).toContain("if (editorSettingsCurrent().autoSave === 'afterDelay') void saveDirtyNow();");
    expect(shell).toContain("editorSettingsCurrent().autoSave === 'onFocusChange'");
    expect(shell).toContain('wasActiveRef.current && !active');
    // 窗口失焦那半（VS Code 的 focus change 含 workbench blur——出窗旧形漏存）
    expect(shell, 'blur 监听挂窗').toContain("window.addEventListener('blur', onBlur);");
    expect(shell, 'blur 监听卸载摘').toContain("window.removeEventListener('blur', onBlur);");
    // 失焦只存活动格（多格并存 ⛔ 一键存两份）——钉在 blur 闭包体内量（⛔ 捞全档：
    // Ctrl+S 那颗也有同款 isActive 行〔钝钉课再修〕）。
    const blurBlock = shell.slice(shell.indexOf("window.addEventListener('blur', onBlur);") - 400, shell.indexOf("window.addEventListener('blur', onBlur);"));
    expect(blurBlock).toContain("editorSettingsCurrent().autoSave !== 'onFocusChange'");
    expect(blurBlock).toContain('if (!props.api.isActive) return;');
    expect(shell).toContain('if (autoSaveTimerRef.current) { clearTimeout(autoSaveTimerRef.current); autoSaveTimerRef.current = null; }');
  });
  it('装载跟拍＋生效广播（fsTick 重读＋订阅全格/全模型广播）', () => {
    expect(shell).toContain("bridgeReadAnyText('.vscode/settings.json')");
    expect(shell).toContain('setEditorSettingsCurrent(readEditorSettings(r.content))');
    expect(shell).toContain('const off = onFsTick(load);');
    expect(shell).toContain('subscribeEditorSettings((shape) => {');
    expect(shell).toContain('updateAllEditorOptions(o)');
    expect(shell).toContain('updateAllModelOptions({ tabSize: shape.tabSize })');
    expect(shell).toContain('updateAllModelOptions({ insertSpaces: shape.insertSpaces })');
  });
  it('设置页行：名册派生＋写回保形＋当场广播', () => {
    const sp = readFile('src/canvas/SettingsPanel.tsx');
    expect(sp).toContain('data-testid="eset-section"');
    expect(sp).toContain('EDITOR_SETTING_SPECS.map');
    // R456 随迁：写回从「前端保形拼文本＋writeTextFile」换道 updateConfig（写面闸点前缀拒单的正解，
    // KNOWN_ISSUES「编辑器/窗口两区改不动」剩余前端接线收口）；保形职责移宿主（splice_setting_text）。
    expect(sp).toContain('bridgeUpdateConfig(spec.key, value)');
    expect(sp).toContain('setEditorSettingsCurrent(readEditorSettings(t2))');   // 现读广播腿
    // 名册覆盖父会话点名的 11 颗（一颗不少——名册钉防手列漂移）
    expect(EDITOR_SETTING_SPECS.map((s) => s.key)).toEqual([
      'editor.fontSize', 'editor.lineHeight', 'editor.fontFamily', 'editor.tabSize',
      'editor.insertSpaces', 'editor.detectIndentation', 'files.autoSave',
      'files.trimTrailingWhitespace', 'editor.renderWhitespace', 'editor.wordWrap', 'editor.minimap',
    ]);
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['字号', '行高', '字体', 'Tab 宽度', '用空格缩进', '自动检测缩进', '自动保存', '保存时修剪行尾空白', '显示空白字符', '自动换行', '小地图']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

/**
 * 真机腿 p91／p89／p90 的三把静态反钉。为什么要钉在源码层：这三颗是真机闸、按设计⛔ 进 run-all ⇒
 * 它们**自己坏掉**时全仓没人会红。2026-11-23 现场＝p91 前置那颗页内合成 click 根本不中（arborist
 * 不认合成事件），整闸在 [S1] 之前超时中止、PASS=0/FAIL=0——一格没量到而账面看不出来，二-11 那条
 * 「改不动」因此挂了 15 天。2026-11-23 晚 p89 同一副形状再犯一次（第一发 RC=2 而 [T0] 照报 PASS）。
 */
describe('B77 ④：真机腿的形状反钉（⛔ 让这条腿静默失效或说反话）', () => {
  const p91 = readFile('tests/p91-settings-gate.cjs');
  it('开那份 .v 的前置＝真点＋命中校，⛔ 合成 click 冒充交互长回来', () => {
    expect(p91).toContain(`clickSelector(b, '[data-workbench-section="u"] [data-workbench-u-node="u:settings_top.v"]')`);
    expect(p91, '旧形 `if (el) el.click()` 回来＝点开没中也恒返 true＝整闸静默中止').not.toContain('if (el) el.click()');
    expect(p91, '点不中要响：那颗 [前置] 的 hard 在场').toContain("hard('[前置] 树里那颗 .v 真点得到");
  });
  it('「小地图看不见」那一维＝渲染宽，⛔ 退回「DOM 里有没有 canvas」那把会说谎的尺', () => {
    // 实测（probe-p91-minimap.txt）：关掉小地图是 box/canvas 宽 120→0→120，而节点一直⛔ 不摘。
    expect(p91).toContain('canvasW === 0');
    expect(p91, 'mmNow＝把 DOM 在场当屏上在场（真机实测恒 true），⛔ 再当那把尺').not.toContain('mmNow');
  });
  it('p89／p90 的开档前置＝同一颗主人（⛔ 三处各抄一份鼠标形状・⛔ 查到元素就 click 冒充交互）', () => {
    // R560 现场：p89 原样第一发 RC=2・"编辑器出内容"超时，而那颗 [T0] 照报 PASS＝谎话；第二发 22/0 全绿
    // ⇒ 同一颗腿两种读数而账面分不出来。真机闸⛔ 进 run-all，所以这条谎只能由静态形状作证。
    const p89 = readFile('tests/p89-theme-zoom-gate.cjs');
    const p90 = readFile('tests/p90-mid-dpi-gate.cjs');
    const live = readFile('tests/_liveUi.cjs');
    expect(p89).toContain(`clickSelector(b, '[data-workbench-section="u"] [data-workbench-u-node="u:theme_top.v"]')`);
    expect(p90).toContain(`clickSelector(b, '[data-workbench-section="u"] [data-workbench-u-node="u:dpi_top.v"]')`);
    for (const [name, src] of [['p89', p89], ['p90', p90], ['p91', p91]] as const) {
      expect(src, `${name} 里那颗前置⛔ 吃共用主人`).toContain("require('./_liveUi.cjs')");
      expect(src, `${name} 里另抄一份 CDP 鼠标形状＝主人变第四份抄本`).not.toContain('Input.dispatchMouseEvent');
    }
    expect(live, '主人自己必须真发鼠标事件（⛔ 空壳）').toContain('Input.dispatchMouseEvent');
    expect(live, '主人必须问中心命中者（⛔ 把"元素在"当"点得中"）').toContain('elementFromPoint');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
