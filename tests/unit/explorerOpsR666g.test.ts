/**
 * R666g／IDE 基线审计第三轮：ExplorerOps 簇四罪的行为与接线钉。
 *  · F1 剪贴板跨根：模块级板是根相对的账——换根不清＝新工程同名 rel 被 cut 粘贴搬真档；
 *  · F2 new-doc 落点：目录行「新建文档」恒落工程根＝菜单语义谎（dir 现在折进 name，两壳 sanitize 保段）；
 *  · F3 行键盘：F2/Delete/Mod+C·X·V 接回同一族动作函数（⛔ 树那头另写一套）；
 *  · F4 快照死账：listSnapshots/restoreSnapshot 两腿的首颗消费者＝「从快照恢复…」（⛔ 网罩住人按不到）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8').replace(/\r\n/g, '\n');

describe('R666g ExplorerOps 簇', () => {
  const ops = () => read('src/app/ExplorerOps.tsx');

  it('① F1：板子有清家（独立账本档），换根序列点名调用（旧形七本账独漏这一本）', () => {
    const board = read('src/app/explorerClipboard.ts');
    expect(board, '清家在本体档').toContain('export function resetExplorerClipboard(): void { explorerClipboard.current = null; }');
    expect(ops(), '薄壳纪律⑨a：ExplorerOps 只吃账本进口').toContain("import { explorerClipboard } from './explorerClipboard';");
    const ide = read('src/app/IdeShell.tsx');
    expect(ide, '进口走账本档（⛔ 直持 ExplorerOps）').toContain("import { resetExplorerClipboard } from './explorerClipboard';");
    const start = ide.indexOf('const applyRootSwap');
    const body = ide.slice(start, ide.indexOf('\n  };', start) + 5);
    expect(body, '换根重置序列里点名清板').toContain('resetExplorerClipboard()');
  });

  it('② F2：new-doc 落点随 dir（name 带目录段・失效链跟着真实落点）', () => {
    const c = ops();
    expect(c, 'dir 折进 name').toContain('const rel = d.dir ? `${d.dir}/${v}` : v;');
    expect(c, '枪吃带段名').toContain('run(bridgeNewDoc(rel), focusNewDoc, [d.dir ?? \'\']);');
    expect(c, '旧「恒落工程根」那句谎退役').not.toContain('bridgeNewDoc(v)');
  });

  it('③ F3：行键盘走 direct 通道回同一族函数（树⛔ 另写动作本体）', () => {
    expect(ops(), '信封 direct 扩形').toContain("direct?: 'new-file' | 'new-folder' | 'rename' | 'delete' | 'copy' | 'cut' | 'paste';");
    expect(ops(), '键盘臂接 runDirect').toContain("else if (req.direct) void runDirect(req.direct, req.nodeId, req.selection ?? (req.nodeId ? [req.nodeId] : []));");
    expect(ops(), '多选⛔改名（与菜单 disabled 同判据）').toContain("if (sel.length > 1) return;");
    const tree = read('src/app/UnifiedTree.tsx');
    expect(tree, 'F2 在册').toContain("e.key === 'F2'");
    expect(tree, 'Delete 在册').toContain("e.key === 'Delete'");
    expect(tree, 'Mod+C/X/V 在册').toContain("(e.key === 'v' || e.key === 'V') ? 'paste'");
    expect(tree, '行动作经同一 direct 通道递枪').toContain('direct: rowOp');
    expect(tree, 'Alt/Shift 组合让位（不劫窗键与 Shift+F10）').toContain('!mod && !e.altKey && !e.shiftKey');
  });

  it('④ F4：快照恢复入口接活（现成两腿的首颗消费者・删除账只记成功颗）', () => {
    const c = ops();
    expect(c, '桥进口在册').toContain("import { getHost, type SnapshotList } from '../lib/host/host';");
    expect(c, '列版枪').toContain('.listSnapshots(clean)');
    expect(c, '退回枪').toContain('.restoreSnapshot(clean, Number(pick.id))');
    expect(c, '"从没留过"与"账不在"两脸分说（R167a 族纪律）').toContain('list.indexPresent ? t(\'这颗文件没留过快照。\') : t(\'这台工程还没留过快照账。\')');
    for (const _ of [1]) {
      const n = (c.match(/id: 'explorer-restore'/g) ?? []).length;
      expect(n, '空白菜单＋行菜单两处入口（名单⛔ 只长一处）').toBe(2);
    }
    expect(c, '删成才记预填账').toContain('lastDeletedRel = tg;');
    expect(c, '多选只记成颗').toContain('else lastDeletedRel = d.targets[i];');
    expect(c, '措辞换正话（旧「没恢复入口」退役）').not.toContain('但当前界面还没有恢复入口');
  });
});
