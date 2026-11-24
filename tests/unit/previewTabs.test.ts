/**
 * UI 拉齐批 B32 闸：编辑器预览 tab——
 *  ① 台账（mark/isPreview/pin/clear 的立旗转正清旗＋订阅拍 no-op 纪律）；
 *  ② 换档判定（planPreviewSwap：旧≠新才关旧／同 id 原位复用⛔ 自己关自己）；
 *  ③ 接线钉（openSource 预览三件套／编辑即转正／onDidRemovePanel 清旗／tab class 同步两腿／
 *     统一树 activate 预览＋双击转正／三节逐节递预览臂／TabMenu 双击＋保持打开／i18n／css 斜体）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  subscribePreview, currentPreviewId, isPreview, markPreview, pinPreview, clearPreview, planPreviewSwap,
} from '../../src/app/previewTabs';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

beforeEach(() => { clearPreview(); });

describe('B32 ①：预览台账', () => {
  it('立旗/转正/清旗的状态机', () => {
    expect(currentPreviewId()).toBeNull();
    markPreview('src:a.v');
    expect(currentPreviewId()).toBe('src:a.v');
    expect(isPreview('src:a.v')).toBe(true);
    expect(isPreview('src:b.v')).toBe(false);
    pinPreview('src:b.v');                       // 不是当前预览＝no-op
    expect(currentPreviewId()).toBe('src:a.v');
    pinPreview('src:a.v');
    expect(currentPreviewId()).toBeNull();
    markPreview('src:c.v');
    clearPreview('src:x.v');                     // 摘别家旗＝no-op
    expect(currentPreviewId()).toBe('src:c.v');
    clearPreview('src:c.v');
    expect(currentPreviewId()).toBeNull();
  });
  it('订阅拍：变才拍，no-op 不拍（⛔ 空转刷屏）', () => {
    let n = 0;
    const off = subscribePreview(() => { n += 1; });
    markPreview('src:a.v');
    markPreview('src:a.v');                      // 同 id 重复立＝no-op
    expect(n).toBe(1);
    pinPreview('src:b.v');                       // 摘别家＝no-op
    expect(n).toBe(1);
    pinPreview('src:a.v');
    expect(n).toBe(2);
    clearPreview();                              // 已空＝no-op
    expect(n).toBe(2);
    off();
  });
});

describe('B32 ②：换档判定（planPreviewSwap）', () => {
  it('旧在场且≠新＝关旧；无旧/同 id＝不关', () => {
    expect(planPreviewSwap(null, 'src:a.v')).toBeNull();
    expect(planPreviewSwap('src:a.v', 'src:a.v')).toBeNull();   // 同路径再预览＝原位复用
    expect(planPreviewSwap('src:a.v', 'src:b.v')).toBe('src:a.v');
  });
});

describe('B32 ③：接线钉', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  const tree = readFile('src/app/UnifiedTree.tsx');
  const tabmenu = readFile('src/app/TabMenu.tsx');
  const en = readFile('src/i18n/en.ts');
  const css = readFile('src/app/ide.css');

  it('openSource 预览三件套：opts 形／换旧关／立新旗＋正式开转正', () => {
    expect(shell).toContain('opts?: { preview?: boolean }');
    expect(shell).toContain('planPreviewSwap(currentPreviewId(), freshId)');
    expect(shell).toContain('if (opts?.preview) markPreview(freshId);');
    expect(shell).toContain('if (!opts?.preview) pinPreview(existing.id);');
  });
  it('编辑即转正（SourcePanel 脏标记主人内）＋关格清旗', () => {
    expect(shell).toContain('if (dirty) pinPreview(props.api.id);');
    expect(shell).toContain('clearPreview(p.id);');
  });
  it('tab class 同步两腿：台账拍＋布局拍（⛔ 摸 view.tab.element 陈引用）', () => {
    expect(shell).toContain('useEffect(() => subscribePreview(syncPreviewTabCls), [syncPreviewTabCls]);');
    expect(shell).toContain("querySelectorAll('.dv-tab[data-tab-panel-id]')");
    expect(shell).toContain("el.classList.toggle('vv-tab-preview', isPreview(");
    expect(shell).toContain('api.onDidLayoutChange(() => syncPreviewTabCls())');
  });
  it('统一树：activate＝预览开（.djs 单例⛔ 预览）＋行双击转正', () => {
    expect(tree).toContain('else (onPreviewFile ?? onOpenFile)(rel);');
    expect(tree).toContain('onDoubleClick={() => onRowDoubleClick(n)}');
    expect(tree).toContain('if (!isDocRel(rel)) onOpenFile(rel);');
  });
  it('完整性目录在统一开格入口拒入普通编辑器（树／快开／搜索同一颗主人）', () => {
    expect(shell).toContain('const protectedDir = integrityDirHit(path, false);');
    expect(shell).toContain('工具完整性目录，不能当普通文档打开');
    expect(shell.indexOf('const protectedDir = integrityDirHit(path, false);')).toBeLessThan(shell.indexOf('const existing = api.panels.find'));
  });
  it('编译源码节同口径（4-①：三节共用一颗 UnifiedTree——预览臂逐节递，⛔ 只给资源管理器）', () => {
    // 旧形＝legacy 平铺树在壳里手写 `openSource(id.slice(4), …, { preview: true })`；4-① 后三节都是
    //  UnifiedTree 的过滤实例，activate 预览／行双击转正的编排全住树侧（上一格已钉），壳只逐节递臂。
    expect(shell).toContain("fileFilter={isVerilogPath} sectionName={t('编译源码')} sectionId=\"src\"");
    const arms = shell.match(/onPreviewFile=\{\(rel\) => openSource\(rel, undefined, \{ preview: true \}\)\}/g) ?? [];
    expect(arms.length, '三节（资源管理器／编译源码／沙盒文档）各一臂——新加一节忘了递＝那节 activate ⛔ 预览').toBe(3);
  });
  it('IdeShell 递预览分流', () => {
    expect(shell).toContain('onPreviewFile={(rel) => openSource(rel, undefined, { preview: true })}');
  });
  it('TabMenu：双击 tab 转正＋「保持打开」条件项', () => {
    expect(tabmenu).toContain("host.addEventListener('dblclick', onDblClick);");
    expect(tabmenu).toContain("{ id: 'tab-keep-open', label: t('保持打开'), action: () => pinPreview(panel.id) }");
    expect(en).toContain("'保持打开': 'Keep Open',");
  });
  it('斜体样式锚', () => {
    expect(css).toContain('.vv-tab-preview .dv-default-tab { font-style: italic; }');
  });
});
