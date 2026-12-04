/**
 * B81 闸：无障碍与全键盘可达——区域名/树名/焦点环/对话框捕获/按钮可读名。
 * 既有 a11ySurface.test.ts（批次③）已钉：QuickInput 归还＋组合框、TitleBar 菜单键盘链、
 * 活动栏四路 aria-expanded、BottomPanel tablist 三件套、notice aria-live、SearchView 三开关。
 * 本族补缺口（逐项核出的）：landmark 区域名（屏幕阅读器念面板名）、树容器 aria-label、
 * 树行焦点环、对话框焦点捕获、全仓按钮可读名审计（读数＝违规颗数）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('B81 ①：landmark 区域名（屏幕阅读器念出面板名）', () => {
  const shell = stripComments(read('src/app/IdeShell.tsx'));
  it('活动栏 nav／侧栏 aside／状态栏 footer／编辑器 main／底面板 section 全带名', () => {
    expect(shell).toContain(`data-workbench-activitybar aria-label={t('活动栏')}`);
    expect(shell).toContain(`data-workbench-sidebar aria-label={t('侧栏')}`);
    expect(shell).toContain(`data-workbench-statusbar aria-label={t('状态栏')}`);
    expect(shell).toContain(`data-workbench-editor ref={editorDropRef} role="main" aria-label={t('编辑器')}`);
    expect(shell).toContain(`data-workbench-panel-area aria-label={t('底部面板')}`);
  });
  it('标题栏 role=banner＋名', () => {
    const tb = stripComments(read('src/app/TitleBar.tsx'));
    expect(tb).toContain(`role="banner" aria-label={t('标题栏')}`);
  });
  it('树容器 aria-label（arborist role=tree 自带 tabIndex=0＋全键盘导航——缺的是名）', () => {
    const ut = stripComments(read('src/app/UnifiedTree.tsx'));
    expect(ut).toContain(`aria-label={t('资源管理器')}>`);
  });
  it('en 键在册（F3 闸抓漏登记）', () => {
    const en = read('src/i18n/en.ts');
    for (const k of ['活动栏', '状态栏', '标题栏']) expect(en).toContain(`'${k}':`);
  });
});

describe('B81 ②：焦点环可见（键盘走到哪看得见）', () => {
  it('树行 :focus 描边（真身＝role=treeitem 外壳行——arborist 程序聚焦落在外壳，.ide-node 是孩子）', () => {
    const css = read('src/app/ide.css');
    expect(css).toContain('[data-workbench-section="u"] [role="treeitem"]:focus { outline: 1px solid var(--ide-accent); outline-offset: -1px; }');
  });
  it('按钮全局 :focus-visible 既有（index.css——读数复核，⛔ 悄悄回退）', () => {
    const css = read('src/index.css');
    expect(css).toContain('button:focus-visible {');
    expect(css).toContain('outline: 2px solid var(--accent);');
  });
});

describe('B81 ③：对话框焦点捕获＋Esc（quickInput 三视图）', () => {
  const qi = stripComments(read('src/app/quickInput/QuickInputLayer.tsx'));
  it('trapTab 真在岗（Tab 只在弹窗可聚焦元素间循环）＋dialog/alertdialog＋aria-modal', () => {
    expect(qi).toContain('function trapTab(e: RKeyboardEvent, panelRef');
    expect(qi).toContain('role="dialog" aria-modal="true"');
    expect(qi).toContain('role="alertdialog" aria-modal="true"');
  });
  it('Esc 关三视图（input/confirm/pick 各路有主）', () => {
    const esc = qi.match(/e\.key === 'Escape'/g) ?? [];
    expect(esc.length, '三视图各一颗 Escape 处理').toBeGreaterThanOrEqual(3);
  });
});

describe('B81 ④：按钮可读名全仓审计（读数＝违规颗数）', () => {
  /** 判据：button 无 aria-label/title 且体无文字（codicon-only）＝屏幕阅读器念不出。 */
  function* walk(dir: string): Generator<string> {
    for (const e of readdirSync(dir)) {
      const f = join(dir, e);
      if (statSync(f).isDirectory()) { if (e !== 'node_modules') yield* walk(f); }
      else if (e.endsWith('.tsx')) yield f.slice(REPO.length + 1).replace(/\\/g, '/');
    }
  }
  it('壳面与独立画布（src/app+components+canvas）按钮零违规', () => {
    const offenders: string[] = [];
    for (const f of [...walk(join(REPO, 'src', 'app')), ...walk(join(REPO, 'src', 'components')), ...walk(join(REPO, 'src', 'canvas'))]) {
      const src = read(f);
      const openTags = src.match(/<button\b[^>]*>/g) ?? [];
      let idx = 0;
      for (const tag of openTags) {
        if (/aria-label\s*=|title\s*=/.test(tag)) { idx++; continue; }
        // 体无文字判定：开标签后到 </button> 之间剥掉标签/codicon 类名后，无可见字也无 t() 文案调用
        const from = src.indexOf(tag, idx ? src.indexOf(openTags[idx - 1]) : 0);
        const body = src.slice(from, src.indexOf('</button>', from));
        const textish = body
          .replace(/<[^>]+>/g, ' ')
          .replace(/codicon-[\w-]+/g, ' ')
          .replace(/\{[^}]*\}/g, ' ')
          .trim();
        const hasT = /\bt\s*\(/.test(body);
        idx++;
        if (textish.length === 0 && !hasT) offenders.push(`${f} :: ${tag.slice(0, 80)}`);
      }
    }
    expect(offenders, `codicon-only 且无可读名的按钮（读数 ${offenders.length}）：\n${offenders.join('\n')}`).toEqual([]);
  });
  it('ChatPanel／SettingsPanel 关闭 ✕ 有明确可读名（符号本身不等于“关闭”）', () => {
    for (const [file, testId] of [['src/canvas/ChatPanel.tsx', ''], ['src/canvas/SettingsPanel.tsx', ' data-testid="settings-close"']] as const) {
      const src = stripComments(read(file));
      const close = src.match(new RegExp(`<button\\b[^>]*aria-label=\\{t\\('关闭'\\)\\}[^>]*onClick=\\{onClose\\}${testId}[^>]*>✕<\\/button>`))?.[0];
      expect(close, `${file} 关闭按钮可读名`).toBeDefined();
    }
  });
});

describe('4-③ ⑤：树行键盘开右键菜单（Shift+F10／ContextMenu 键）＋菜单面键盘化', () => {
  it('统一树行 onKeyDown 拦 Shift+F10/ContextMenu＝开同一张 opReq 菜单（坐标取行内中点）', () => {
    // 4-① 后三节同吃 UnifiedTree——钉跟着真身走（旧 IdeShell 两节行渲染族退役）。
    const ut = read('src/app/UnifiedTree.tsx');
    expect(ut, '键判在场（ContextMenu 键＋Shift+F10 两族）').toContain("e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')");
    // 窗宽 R666g（F3 行键族插进本块）后扩到 2000——覆盖整个 onKeyDown 到菜单 setOpReq（判据本体没动）。
    const kb = ut.slice(ut.indexOf('onKeyDown={(e) => {'), ut.indexOf('onKeyDown={(e) => {') + 2000);
    expect(kb, '拦下 ⛔ 冒泡（浏览器自带菜单/树导航 ⛔ 抢——限在本键块内量，⛔ 全仓捞的钝钉）').toContain('e.stopPropagation();');
    expect(kb, 'preventDefault 同拍').toContain('e.preventDefault();');
    expect(kb, '开的是同一张 opReq 菜单（nodeId＝焦点行＋多选集快照）').toContain('setOpReq({ kind: \'u\', nodeId: n.data.id, x: r.left + 24, y: r.top + Math.min(r.height / 2, 12), selection:');
    expect(ut, '注伪行照旧没操作（对「只列出前 n 项」开菜单＝荒谬）').toContain('if (n.data.note) return;');
  });
  it('菜单面（ContextMenu 共享件）：焦点进首项・↑↓/Home/End・关还原（钉在 menuKeys.test.ts，这里钉接线在案）', () => {
    const cm = read('src/components/ContextMenu.tsx');
    expect(cm).toContain("import { nextMenuIndex } from './menuKeys';");
    expect(cm).toContain("document.addEventListener('keydown', onNav);");
  });
});

describe('R582 ⑥：Tab 序⛔ 把窗控钮交给键盘（真窗 p101 `tabwalk` 实证）', () => {
  // 现场：从 AI 面板一路 Tab，链尾走到「最小化 → 最大化 → 关闭」——回车即关程序＝键盘路径上的破坏性动作。
  // 修法＝三颗 `tabIndex={-1}`（鼠标与 Alt+F4／Win 快捷键照常）；⛔ 顺手 aria-hidden（读屏仍要念得出）。
  const tb = stripComments(read('src/app/TitleBar.tsx'));
  for (const hook of ['data-titlebar-minimize', 'data-titlebar-maximize', 'data-titlebar-close'] as const) {
    it(`${hook} 不进 Tab 序且仍有可读名`, () => {
      const tag = tb.match(new RegExp(`<button\\b[^>]*${hook}\\b[^>]*>`))?.[0];
      expect(tag, `TitleBar 缺 ${hook} 那颗开标签`).toBeDefined();
      expect(tag as string, `${hook} ⛔ 再进 Tab 序（要 tabIndex={-1}）`).toContain('tabIndex={-1}');
      expect(tag as string, `${hook} 的 aria-label⛔ 跟着撤（鼠标之外还得念得出）`).toContain('aria-label={t(');
    });
  }
  it('AI 面板发送钮有 data 钩子（真窗读数：20 颗可见钮里曾只有它没有＝台架只能按中文文本认它）', () => {
    const ai = stripComments(read('src/app/AIPanel.tsx'));
    expect(ai, 'ComposerPrimitive.Send 缺 data-workbench-ai-send').toContain('data-workbench-ai-send');
    expect(ai, '停止那颗的钩子⛔ 跟着掉').toContain('data-workbench-ai-stop=""');
  });
});
