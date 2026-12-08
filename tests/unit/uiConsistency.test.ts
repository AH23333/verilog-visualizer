/**
 * R452／#221（W4）：UI 一致性七条——审查四票的收尾票（尺先行，先红后绿）。
 *  中① 沙盒删除＝先确认后动手：handleDeleteFiles 三颗调用点（门定义/多选/单文件）共用一道
 *      askFsConfirm 闸（旧形点完即删＝比 IDE 的 openDeleteConfirm 少一道闸，旧注释「与 IDE 一致」
 *      的宣称已假）。标题复用 ExplorerOps 的删除确认键位；正文新键「此操作无法撤销。」。
 *  中② 标题栏 Alt+F／Alt+V 开「文件/查看」菜单——标题钮文案 (F)/(V) 括注的兑现腿
 *      （menuAccessKey 纯函数＋window keydown 接线；键位表无纯 Alt+f/v 冲突）。
 *  中③ 新建文件缺省名按节分流：src 节＝new_file.v（过 isVerilogPath——.txt 会被该节的文件
 *      过滤器滤走＝建完看不见的病）；资源管理器节＝new_file.txt 照旧。
 *  低① 沙盒文件夹菜单「新建文件.../新建文件夹...」省略号对齐编译模式口径（无省略号）；
 *      「导入文件...」无孪生不动。
 *  低② openLinkMenu 网络名 onCommit 的 catch ⛔ 静默吞——toast 出声（新键「网络名没设置上」）。
 *  低③ ExplorerOps 死分支整删：三节全统一树后 R369 两节菜单（menuItems/countUnder）与
 *      `kind === 'u' ?` 的 src/doc 死路全成了死码；rels/truncated props 随清单口径死路一并退役。
 *  低④ doc 节「新建」分流「新建文档」（bridgeNewDoc——createFile ⛔ .djs，R369 分工照旧；
 *      newDoc 恒落工程根＝R369 在案局限）。
 * en.ts 侧：三增（新建文档／网络名没设置上／此操作无法撤销。）两删（新建文件...／新建文件夹...
 * 的孤儿键）＋颗文件口径两孤儿键随低③ 删——i18n 完备闸（缺项/孤儿双向）自动兜底。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopInvoke: vi.fn(() => Promise.resolve(null)),
  isDesktopShell: vi.fn(() => false),
  bridgeStatus: vi.fn(() => Promise.resolve({ projectRoot: '' })),
  bridgeChildrenOf: vi.fn(),
  bridgeCopyPath: vi.fn(),
  bridgeCreateFile: vi.fn(),
  bridgeCreateFolder: vi.fn(),
  bridgeNewDoc: vi.fn(),
  bridgeRenamePath: vi.fn(),
  bridgeDeletePath: vi.fn(),
  bridgeSetDocRole: vi.fn(),
  bridgeMaterializeBindings: vi.fn(),
  bridgeRevealPath: vi.fn(),
}));

import { menuAccessKey } from '../../src/app/TitleBar';
import { newFileDefaultName } from '../../src/app/ExplorerOps';
import { isVerilogPath } from '../../shared/verilogDomain';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `W4 文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
/** 函数体切片（锚→收尾 `\n  };`——⛔ 魔法字数窗口，explorerTree.test.ts pasteBody 同款）；
 *  先抹注释——注释掉判据 ≠ 接上线。 */
const fnBody = (file: string, anchor: string): string => {
  const src = stripComments(read(file));
  const at = src.indexOf(anchor);
  expect(at, `${file} 的锚「${anchor}」没了——本尺的锚要跟着搬`).toBeGreaterThan(-1);
  const end = src.indexOf('\n  };', at);
  expect(end, `${file} 「${anchor}」的收尾锚没了（函数搬进别的缩进层？）——⛔ 退回魔法字数`).toBeGreaterThan(at);
  return src.slice(at, end + 5);
};

describe('中②：menuAccessKey 纯函数（Alt+F／Alt+V——标题钮 (F)/(V) 括注兑现）', () => {
  const mk = (over: Partial<KeyboardEvent>): KeyboardEvent =>
    ({ altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, key: '', ...over }) as KeyboardEvent;
  it('纯 Alt＋f/v → file/view（大小写两形都认——键盘布局/输入法交上来的 key 两形都有）', () => {
    expect(menuAccessKey(mk({ altKey: true, key: 'f' }))).toBe('file');
    expect(menuAccessKey(mk({ altKey: true, key: 'F' }))).toBe('file');
    expect(menuAccessKey(mk({ altKey: true, key: 'v' }))).toBe('view');
    expect(menuAccessKey(mk({ altKey: true, key: 'V' }))).toBe('view');
  });
  it('带 ctrl/meta/shift＝null（⛔ 抢注册表组合键）；不带 Alt＝null；其余键＝null', () => {
    expect(menuAccessKey(mk({ altKey: true, ctrlKey: true, key: 'f' }))).toBeNull();
    expect(menuAccessKey(mk({ altKey: true, metaKey: true, key: 'f' }))).toBeNull();
    expect(menuAccessKey(mk({ altKey: true, shiftKey: true, key: 'f' }))).toBeNull();
    expect(menuAccessKey(mk({ key: 'f' }))).toBeNull();
    expect(menuAccessKey(mk({ altKey: true, key: 'x' }))).toBeNull();
    expect(menuAccessKey(mk({ altKey: true, key: 'F1' }))).toBeNull();
  });
  it('接线：window keydown → menuAccessKey → preventDefault＋setOpen（菜单钮没焦点也要应）', () => {
    const tb = stripComments(read('src/app/TitleBar.tsx'));
    expect(tb, 'menuAccessKey 真调用点（⛔ 只落纯函数没人接＝假修）').toContain('menuAccessKey(e)');
    expect(tb, 'window 级监听（标题钮没焦点也要应——下拉内键盘链管不到按钮外）')
      .toContain("window.addEventListener('keydown', onKey);");
    expect(tb, '命中即让路（⛔ 浏览器/系统默认再抢一口）').toContain('e.preventDefault();');
  });
});

describe('中③：newFileDefaultName（src 节缺省名过域界过滤器——建完看得见）', () => {
  it('src 节＝new_file.v（过 isVerilogPath——旧缺省 new_file.txt 会被 src 节过滤器滤走＝建完看不见）', () => {
    expect(newFileDefaultName('src')).toBe('new_file.v');
    expect(isVerilogPath(newFileDefaultName('src')), '缺省名必须过 src 节的文件过滤器').toBe(true);
  });
  it('资源管理器节（section 缺席）＝new_file.txt 照旧（任意扩展名已放开——白名单让位给宿主拒单）', () => {
    expect(newFileDefaultName(undefined)).toBe('new_file.txt');
    expect(isVerilogPath(newFileDefaultName(undefined)), 'u 节缺省名不进编译域（不冒充源码）').toBe(false);
  });
  it('接线：openNamePrompt 吃 newFileDefaultName(section)（⛔ 手写三元第二权威）＋UnifiedTree 下钻 section', () => {
    const ops = stripComments(read('src/app/ExplorerOps.tsx'));
    expect(ops, '缺省名主人接线（new-file 支的真值源）').toContain('newFileDefaultName(section)');
    const u = stripComments(read('src/app/UnifiedTree.tsx'));
    expect(u, 'section 下钻（sectionId → ExplorerOps 的 section prop——src/doc 之外的节＝缺席）')
      .toContain('section={sectionId === \'src\' || sectionId === \'doc\' ? sectionId : undefined}');
  });
});

describe('中①：沙盒删除＝先确认后动手（askFsConfirm 一道闸——三颗调用点共用）', () => {
  const body = fnBody('src/components/SandboxCanvas.tsx', 'const handleDeleteFiles');
  it('askFsConfirm 先行：sandboxStore.remove 只许出现在确认之后（旧形点完即删）', () => {
    const confirmAt = body.indexOf('askFsConfirm');
    expect(confirmAt, 'handleDeleteFiles 没过确认闸（中①）').toBeGreaterThan(-1);
    const removeAt = body.indexOf('sandboxStore.remove');
    expect(removeAt, 'sandboxStore.remove 不见了？').toBeGreaterThan(-1);
    expect(removeAt, '⛔ 先删后确认＝闸白装').toBeGreaterThan(confirmAt);
  });
  it('标题/正文键位：单选「永久删除 {name}？」・多选「永久删除选中的 {n} 项？」・正文「此操作无法撤销。」', () => {
    expect(body).toContain("t('永久删除选中的 {n} 项？', { n: ids.length })");
    expect(body).toContain("t('永久删除 {name}？'");
    expect(body).toContain("t('此操作无法撤销。')");
  });
  it('取消即返（if (!yes) return——⛔ 取消了也删）', () => {
    expect(body).toContain('if (!yes) return;');
  });
});

describe('低①：新建菜单项省略号口径对齐编译模式（无省略号）', () => {
  const sb = stripComments(read('src/components/SandboxCanvas.tsx'));
  it('文件夹菜单「新建文件/新建文件夹」无省略号（编译模式同款口径）', () => {
    expect(sb.includes("t('新建文件...')"), '「新建文件...」省略号回潮（编译模式无省略号口径）').toBe(false);
    expect(sb.includes("t('新建文件夹...')"), '「新建文件夹...」省略号回潮').toBe(false);
    expect(sb).toContain("t('新建文件')");
    expect(sb).toContain("t('新建文件夹')");
  });
  it('「导入文件...」无孪生不动（在册口径——⛔ 顺手统一成无省略号）', () => {
    expect(sb).toContain("t('导入文件...')");
  });
});

describe('低②：openLinkMenu 网络名 catch 出声（⛔ 静默吞）', () => {
  const body = fnBody('src/components/SandboxCanvas.tsx', 'const openLinkMenu');
  it('onCommit 的 catch 长.toast（新键「网络名没设置上」）', () => {
    expect(body, 'catch 静默吞回潮（设置失败屏幕上一颗声都没有）').toContain("t('网络名没设置上')");
  });
  it('showToast 进 useCallback deps（⛔ 陈旧闭包）', () => {
    expect(body).toContain('[deleteSelection, openMenuAt, showToast]');
  });
});

describe('低③：ExplorerOps 死分支整删（三节全统一树——R369 两节菜单/清单口径死路退役）', () => {
  const ops = stripComments(read('src/app/ExplorerOps.tsx'));
  const u = stripComments(read('src/app/UnifiedTree.tsx'));
  it('menuItems/countUnder 整删（死分支——两节菜单早没人挂）', () => {
    expect(ops.includes('const menuItems'), 'R369 两节菜单（menuItems）回潮——死分支已删').toBe(false);
    expect(ops.includes('countUnder'), 'countUnder（rels 清单口径的数数主人）回潮').toBe(false);
  });
  it('rels/truncated props 随死路退役（唯一消费者是 menuItems/countUnder）', () => {
    expect(ops.includes('rels: string[]'), 'rels prop 回潮').toBe(false);
    expect(ops.includes('truncated: boolean'), 'truncated prop 回潮').toBe(false);
    expect(u.includes('rels={[]}'), 'UnifiedTree 停传 rels（死 prop 回潮）').toBe(false);
  });
    it("kind === 'u' 死路全清（kind 窄化 'u' 后三处 commit 分流/deleteMessage/菜单选择全直取）", () => {
      expect(ops.includes("kind === 'u'"), "kind === 'u' 死路残留（kind 已窄化 'u'——恒真判据是死码）").toBe(false);
  });
});

describe('低④：doc 节「新建」分流「新建文档」（bridgeNewDoc——createFile ⛔ .djs）', () => {
  const ops = stripComments(read('src/app/ExplorerOps.tsx'));
  it('direct 分支按 section 分流（doc 节的节头钮/空白「新建文件」＝new-doc 通道）', () => {
    expect(ops, "direct 'new-file' 的 doc 分流（节头钮那颗——useEffect 接枪处）")
      .toContain("mode: section === 'doc' ? 'new-doc' : 'new-file'");
  });
  it('统一树菜单 doc 节长「新建文档」（label＋new-doc 通道；其余节照旧「新建文件」）', () => {
    expect(ops).toContain("t('新建文档')");
    // R666g（F2）：「恒落工程根」旧局限退役——dir 折进 name（两壳 sanitize 保段），落点随菜单现场。
    expect(ops, 'new-doc 落点随 dir（带目录 name 直通宿主）').toContain('const rel = d.dir ? `${d.dir}/${v}` : v;');
    expect(ops, '枪吃带段名').toContain("run(bridgeNewDoc(rel), focusNewDoc, [d.dir ?? '']);");
  });
  it('资源管理器「新建文件」里敲 .djs 分流 newDoc（createFile 专拒 .djs 的正面入口）', () => {
    expect(ops, 'new-file 的 .djs 分流守卫').toContain("if (d.mode === 'new-file' && /\\.djs$/i.test(rel))");
    expect(ops, '.djs 走 newDoc 桥（补扩展名/重名递增/当场开档）').toContain('run(bridgeNewDoc(rel), focusNewDoc, dirs);');
  });
});

describe('W4 i18n 键位（三增两删＋颗文件口径孤儿键）', () => {
  const en = read('src/i18n/en.ts');
  it('新增键在场（中① 正文／低② 出声／低④ doc 节 label）', () => {
    expect(en).toContain("'此操作无法撤销。':");
    expect(en).toContain("'网络名没设置上':");
    expect(en).toContain("'新建文档':");
  });
  it('孤儿键随修面删（低① 省略号两键＋低③ 颗文件口径两键——i18n 完备闸双向咬着之外点名）', () => {
    expect(en.includes("'新建文件...':"), '「新建文件...」孤儿键该删（使用点已随低① 改口径）').toBe(false);
    expect(en.includes("'新建文件夹...':"), '「新建文件夹...」孤儿键该删').toBe(false);
    expect(en.includes('颗文件一起删掉'), '「颗文件」全量清单口径孤儿键该删（deleteMessage src/doc 尾已摘）').toBe(false);
  });
});
