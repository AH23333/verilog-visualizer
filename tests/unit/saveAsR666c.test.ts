/**
 * R666c（c3）：另存为（workbench.saveAs）——IDE 基线第二刀（审计在册轻罪「另存为⛔」的反面兑现）。
 *
 * 定罪（第二轮 D 档轻罪）：桌面 File 菜单没有「另存为…」——同族病＝保存只有 Ctrl+S 硬编码一条暗路，
 * 菜单/命令面板不可达；而扩展壳早有人面另存（dispatch.ts showSaveDialog）＝两壳漂移。
 * 格内 R516 注释自己让位：「Ctrl+Shift+S＝另存为位——与注册表对齐 ⛔ 吃」——本批正是来吃这颗位的。
 *
 * 修形（五钉各守一维）：
 *  ① 命令在册（Mod+Shift+S・file 29 紧邻 saveAll・global 单路）——⛔ 学 editor.save 的 local：
 *     那颗的局部监听养着 closeGuard 合成 Ctrl+S，这颗没这依赖，菜单/键/palette 一处真相；
 *  ② 桥腿复用：方法名 saveExportFile（画布导出同一颗在册腿——调用表零新行、写前快照网照罩）＋
 *     5 分钟超时（等用户点框＝vscodeHost 同款口径，⛔ 20 秒默认把框当慢请求掐死）；
 *  ③ 格内臂：取消＝正常下落静默 return（CanvasApp 同一把尺）；根外落点**不洗白**——
 *     存后处理一颗都不许跑（跑了＝下次 Ctrl+S 自认已存跳过＝原档从此存不上，谎比没做更坏）；
 *     根内＝updateParameters retarget（改名同通道）＋存后处理整串；
 *  ④ 台账接线：entry.saveAs 可选臂 + saveAsInFocus（无格 false＝壳侧照实说，B38 纪律——
 *     ⛔ 合成键轮询：原生另存框不在 getActiveRequest 账内，polling 把「还在挑」判成失败）；
 *  ⑤ 修剪一颗主人：B77 行为从 saveDirtyNow 里抽出成 applyTrimTrailingWhitespace，
 *     保存/另存共用（⛔ 抄两份＝改一处漏一处两张脸——本仓登记过的那族病）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel, saveAsInFocus, runActionInFocus } from '../../src/app/workbenchFocus';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('R666c（c3）：workbench.saveAs——另存为命令面五钉', () => {
  it('① 命令在册：Mod+Shift+S・file 组 order 29・global run 走 ctx（⛔ local——无合成键依赖）', () => {
    const d = read('src/app/commands/definitions.ts');
    expect(d, '入册').toContain("id: 'workbench.saveAs'");
    expect(d, '键＝格内让出的另存位').toContain("keybinding: { base: 'Mod+Shift+S' }");
    expect(d, '菜单落 File 组・排在全部保存之前').toContain("menu: { group: 'file', order: 29 }");
    expect(d, '执行经 ctx（菜单/键/palette 单路）').toContain('run: (ctx) => ctx.saveAsActiveEditor?.()');
    expect(d, '这颗没标 scope: local（local＝editor.save 专属）').toMatch(/id: 'workbench\.saveAs',[\s\S]{0,400}?\n  \},/);
    const blk = d.slice(d.indexOf("id: 'workbench.saveAs'"));
    expect(blk.slice(0, 400), 'saveAs 块内⛔ scope 字段').not.toContain('scope:');
  });

  it('② 桥腿复用在册方法名（调用表零漂移）＋框超时 5 分钟＋base64 一颗主人', () => {
    const b = read('src/lib/host/desktop.ts');
    expect(b, '方法名＝画布导出那颗（Rust dispatch "saveExportFile" ⇒ save_export_ui_at）').toContain("rpc<SaveAsReceipt>('saveExportFile'");
    expect(b, '等用户点框＝5 分钟（⇔ vscodeHost.saveExportFile 同口径）').toContain('}, 300000)');
    expect(b, 'base64 主人共用（⛔ 第二份分块手搓）').toContain('bytesToBase64(new TextEncoder().encode(content))');
    expect(read('src/lib/host/vscodeHost.ts'), '那颗被 export').toContain('export const bytesToBase64');
  });

  it('③ 格内臂：取消静默・根外不洗白・根内 retarget＋存后处理整串', () => {
    const s = read('src/app/IdeShell.tsx');
    const arm = s.slice(s.indexOf('const saveAsNow = useCallback'), s.indexOf('}, [flashNote, props.api, props.params]);'));
    expect(arm.length, '臂本体在场').toBeGreaterThan(100);
    expect(arm, '取消＝正常下落（⛔ 报错⛔ 留痕——CanvasApp 同一把尺）').toContain('if (r.cancelled) return;');
    expect(arm, '根外判据吃 export_display_name 那颗主人（盘符/UNC/根绝对）').toContain("const outside = /^[a-zA-Z]:/.test(savedAs) || savedAs.startsWith('/')");
    const outsideBranch = arm.slice(arm.indexOf('if (outside) {'), arm.indexOf('if (savedAs !== from) {'));
    expect(outsideBranch, '根外支⛔ 动 savedVersionIdRef（洗白＝下次 Ctrl+S 跳过＝原档存不上）').not.toContain('savedVersionIdRef');
    expect(outsideBranch, '根外交回执后收兵').toContain('return;');
    expect(arm, '根内 retarget＝改名同通道（updateParameters 换 params.path）').toContain('props.api.updateParameters?.({ ...(props.params as Record<string, unknown>), path: savedAs });');
    expect(arm, '落点没换（原地覆盖）⛔ 空转 retarget').toContain('if (savedAs !== from)');
    expect(arm, '存后处理整串跟 saveDirtyNow 同款（基线/日记/自动保存收/装饰清）').toContain('savedVersionIdRef.current = model.getVersionId();');
    expect(arm, '标题让位给 retarget 那拍 [path] effect（⛔ 格内抢写两颗主人）').toContain('标题由 retarget 那拍 [path] effect 重算');
    expect(arm, '覆盖回执带快照版数（复用画布导出那颗词条）').toContain("t('（覆盖了那份档，旧文留在第 {n} 版）'");
  });

  it('④ 台账接线：entry 可选臂＋saveAsInFocus＋壳侧无格照实说（B38 纪律）', () => {
    const w = read('src/app/workbenchFocus.ts');
    expect(w, 'entry 臂在册').toContain('saveAs?: () => Promise<void>;');
    expect(w, '直呼台账（⛔ 合成键轮询——原生框不在 getActiveRequest 账内）').toContain('export function saveAsInFocus(fallbackPath?: string): boolean');
    const shell = read('src/app/IdeShell.tsx');
    expect(shell, '格注册带上臂').toContain('saveAs: () => saveAsNow(),');
    expect(shell, 'handler 无格＝同一句照实说（⇔ findReplace 那族）').toContain("if (!saveAsInFocus(activeDocPathForFallback())) showNotice(t('没有活动源码编辑器。'), { severity: 'warn' });");
    expect(read('src/app/commands/registry.ts'), 'ctx 声明可选臂').toContain('saveAsActiveEditor?(): void;');
  });

  it('⑦ R666i（c6・画布先占幕）：取格主人＝activeId 命中老账，缺席按活动文档 path 兜底（真核幕验定罪）', () => {
    const w = read('src/app/workbenchFocus.ts').replace(/\r\n/g, '\n');
    expect(w, 'pickFocusEntry 主人本体在场').toContain('function pickFocusEntry(fallbackPath?: string): SourceEditorEntry | undefined');
    expect(w, 'activeId 命中＝老账一字不动（sticky 语义⛔ 改判）').toContain('const byId = activeId ? editors.get(activeId) : undefined;');
    expect(w, '缺席＝按 path 现查台账（⛔ 猜格：查无＝undefined 照旧走 B38 照实说）').toContain('if (ed.path() === fallbackPath) return ed;');
    // 四颗焦点族函数全吃主人——⛔ 留一份 old-style 单点押 activeId（同族病＝改一处漏一处）。
    for (const fn of ['saveAsInFocus', 'runActionInFocus', 'quickOutlineInFocus', 'focusActiveEditor']) {
      const body = w.slice(w.indexOf(`export function ${fn}(`), w.indexOf('\n}', w.indexOf(`export function ${fn}(`)));
      expect(body, `${fn} 吃 pickFocusEntry`).toContain('pickFocusEntry(fallbackPath)');
      expect(body, `${fn}⛔ 再直呼 activeId`).not.toContain('editors.get(activeId)');
    }
    const s = read('src/app/IdeShell.tsx');
    expect(s, 'helper：活动面板是 src 格＝不递（老账自会命中）').toContain("if (!p || p.id.startsWith('src:')) return undefined;");
    expect(s, 'helper 吃画布那颗 params.src（⇔ tab tooltip :2248 同一把两键尺）').toContain("const params = p.params as { path?: string; src?: string | null } | undefined;");
    expect(s, '幕上红的另存场景兜底（画布展示 counter.v・activeId 缺席＝照样摸到 src 格）').toContain('saveAsInFocus(activeDocPathForFallback())');
    expect(s, '同族 undo/fold 面同兜（⛔ 只治 saveAs 留三颗半吊子）').toContain('runActionInFocus(actionId, activeDocPathForFallback())');
    expect(s, 'find/replace 面同兜').toContain('const fb = activeDocPathForFallback();');
    expect(s, 'gotoSymbol 面同兜').toContain('quickOutlineInFocus(activeDocPathForFallback())');
  });

  it('⑤ 修剪一颗主人：微臂化（保存/另存同吃・⛔ 两处抄行为）', () => {
    const s = read('src/app/IdeShell.tsx').replace(/\r\n/g, '\n');
    expect(s, '微臂本体').toContain('function applyTrimTrailingWhitespace(model: NonNullable<ReturnType<MonacoEditorInstance[\'getModel\']>>)');
    const save = s.slice(s.indexOf('const saveDirtyNowBody = useCallback'), s.indexOf('}, [path, flashNote, syncDirtyTitle, readDisk'));
    expect(save, '保存链吃它（先修再取正文/版本号＝涨号口径不变）').toContain('applyTrimTrailingWhitespace(model);\n    const content = ed.getValue();\n    const versionAtSave = model.getVersionId();');
    const arm = s.slice(s.indexOf('const saveAsNow = useCallback'), s.indexOf('}, [flashNote, props.api, props.params]);'));
    expect(arm, '另存臂吃同一颗（修剪先于取正文）').toContain('applyTrimTrailingWhitespace(model);\n    const content = ed.getValue();\n    const from = pathRef.current;');
    // 反钉：格内不许再有第二份内联修剪循环（抄两份＝改一处漏一处）。
    const inline = (s.match(/trailingWhitespaceLines\(model\.getValue\(\)\)/g) ?? []).length;
    expect(inline, 'trailingWhitespaceLines 只许微臂一处消费').toBe(1);
  });

  it('⑥ 词条入册（另存为四串⇔en.ts 对账由 i18n 闸同批守，这里钉中文原句在场）', () => {
    const en = read('src/i18n/en.ts');
    expect(en, '菜单标题').toContain("'另存为…': 'Save As…',");
    expect(en, '成功回执').toContain("'已另存为：{path}'");
    expect(en, '根外回执（不洗白那句）').toContain('this window is still editing the original');
  });
});

describe('R666i ⑧ 行为钉：pickFocusEntry——画布先占幕形对在场文件⛔ 假话', () => {
  const hits: string[] = [];
  afterEach(() => { unregisterSourceEditor('src:c6.v'); unregisterSourceEditor('src:z.v'); setActiveSourcePanel(''); hits.length = 0; });
  const fake = (p: string) => ({ path: () => p, selection: () => null, saveAs: async () => { hits.push(p); }, runAction: (id: string) => { hits.push(id); } });

  it('台账被 panel-undefined 拍清空（幕上复刻形）＝fallbackPath 按 path 现查命中', () => {
    registerSourceEditor('src:c6.v', fake('c6.v'));
    setActiveSourcePanel('');                       // 关 tab 的 e.panel=undefined 那拍清账
    expect(saveAsInFocus(), '⛔ 料＝照旧走 B38 照实说（⛔ 猜格）').toBe(false);
    expect(hits).toEqual([]);
    expect(saveAsInFocus('c6.v'), '画布展示 c6.v＝摸到同 path 的 src 格').toBe(true);
    expect(hits).toEqual(['c6.v']);                 // 真派到臂，不是空转回 true
    expect(runActionInFocus('editor.undo', 'c6.v'), 'undo 族同兜').toBe(true);
    expect(hits).toEqual(['c6.v', 'editor.undo']);
  });

  it('activeId 命中＝老账优先（sticky 语义⛔ 被兜底劫持）', () => {
    registerSourceEditor('src:c6.v', fake('c6.v'));
    registerSourceEditor('src:z.v', fake('z.v'));
    setActiveSourcePanel('src:z.v');                // 焦点在 z（画布抢位没发生）
    expect(saveAsInFocus('c6.v')).toBe(true);
    expect(hits, '兜底料不许翻掉焦点格').toEqual(['z.v']);
  });

  it('兜底查无此 path＝false（文件没在台账＝照实说判据不被水化）', () => {
    registerSourceEditor('src:c6.v', fake('c6.v'));
    setActiveSourcePanel('');
    expect(saveAsInFocus('ghost.v')).toBe(false);
    expect(hits).toEqual([]);
  });
});
