/**
 * UI 拉齐批 B56 闸：编辑器 tab 基名＋全路径 tooltip（VS Code tab 脸——label 短名、hover 给全路径）——
 *  ① label 基名钉（openSource/split/doc/canvas 四口同口径〔baseOf／等价一行〕；retarget 基名跟走）；
 *  ② tooltip 铺钉（.dv-tab 委托同锚〔B32 腿同一颗〕；src/doc＝params.path、canvas＝params.src、
 *     其余格不铺；dockview 只铺 aria-label⛔ title——自铺照实注）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('B56 ①：label 基名钉', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  it('openSource／doc／canvas 四口 label＝baseOf（⛔ 全路径占 tab 条）', () => {
    expect(shell).toContain("title: baseOf(path), params: { path, ...(line === undefined ? {} : { line }) }");
    expect(shell).toContain("api.addPanel({ id: 'doc', component: 'doc', title: baseOf(name ?? path)");
    expect(shell).toContain("api.addPanel({ id: 'canvas', component: 'canvas', title: baseOf(name ?? t('电路画布'))");
    expect(shell).toContain('existing.api.setTitle(baseOf(name ?? path));');
    expect(shell).toContain("existing.api.setTitle(baseOf(name ?? t('电路画布')));");
  });
  it('SourcePanel 基名缸两口＋split 同口径', () => {
    expect(shell).toContain('useRef<string>(baseOf(path))');
    expect(shell).toContain('baseTitleRef.current = tabBaseFor(props.api.id, baseOf(path));');   // B58：消歧账现读（无账落裸基名）
    const groups = readFile('src/app/editorGroups.ts');
    expect(groups).toContain("title: path.split('/').pop() ?? path");
  });
});

describe('B56 ②：tooltip 铺钉', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  it('B32 腿同一颗铺 title 属性（src/doc＝params.path、canvas＝params.src、无路径格不铺）', () => {
    expect(shell).toContain('el.classList.toggle(\'vv-tab-preview\', isPreview(pid));');
    expect(shell).toContain('if (tip !== null && el.title !== tip) el.title = tip;');
    expect(shell).toContain('const pid = el.dataset.tabPanelId ?? \'\';');
    // 两腿照旧（台账拍＋布局拍——tab 重造后 tooltip 同铺）。
    expect(shell).toContain('useEffect(() => subscribePreview(syncPreviewTabCls), [syncPreviewTabCls]);');
    expect(shell).toContain('api.onDidLayoutChange(() => syncPreviewTabCls())');
  });
});
