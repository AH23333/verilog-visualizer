/**
 * X22（zcode-found 20 号档·读面 junction 逃逸整族）：读面闸的真跑判据＋接线钉。
 * 判据本体（detectLinkEscape 逐级 realpath）与写面同一颗——本档钉读半边那三件事：
 * ①拒单话是「没读」版（escapeWhyRead，⛔ 与写面 escapeWhy 顶包共一句）
 * ②真 junction 上一发咬得动（判据行为整册归 tests/unit/linkEscape.test.ts，此处只钉读面文案）
 * ③toolsDomain.ts 的 20 颗读点接线一颗不少（摘掉任一颗＝安全边界回潮——源码钉；
 *   行为端到端（真根＋真链＋res.readProjectFile 拒）在 tests/unit/extensionHost.test.ts 的 X22 案）
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { detectLinkEscape, escapeWhy, escapeWhyRead } from '../../extension/src/linkEscape';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(REPO, p), 'utf8');

describe('X22 读面链接逃逸闸', () => {
  it('escapeWhyRead：读半边的拒单话（「没读」＋BAD_REQUEST 前缀＋真落点），⛔ 与写面共一句', () => {
    const v = { escaped: true, realTarget: 'C:/outside/notes.txt', at: 'D:/p/cfg' };
    const msg = escapeWhyRead('res.readProjectFile', v);
    expect(msg).toContain('[API_BAD_REQUEST]');
    expect(msg).toContain('res.readProjectFile');
    expect(msg, '读面说「没读」').toContain('没读');
    expect(msg, '⛔ 顶包写面那句「没写」').not.toContain('没写');
    expect(msg).toContain('C:/outside/notes.txt');
    expect(msg).toContain('D:/p/cfg');
    expect(escapeWhy('res.readProjectFile', v), '写面那句照旧「没写」——两半边各说各的').toContain('没写');
  });

  it('真 junction 上一发咬得动（真临时根；内存桩根 realOf 失败自动放行＝既有桩用例零破坏）', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-x22read-'));
    const root = path.join(base, 'root');
    const outside = path.join(base, 'outside');
    fs.mkdirSync(root, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    try { fs.symlinkSync(outside, path.join(root, 'cfg'), 'junction'); }
    catch { return; }   // 环境不给建 junction＝本轮跳过真链案，静态钉仍跑
    const v = detectLinkEscape(root, path.join(root, 'cfg', 'notes.txt'));
    expect(v.escaped, '读面判据与写面同一颗——链接路径字面干净，逐级 realpath 才咬得到').toBe(true);
    expect(escapeWhyRead('res.readProjectFile', v)).toContain('没读');
    expect(detectLinkEscape(root, path.join(root, 'top.v')).escaped, '工程内普通路径照放').toBe(false);
  });

  it('接线钉：toolsDomain 的 20 颗读点一颗不少（摘掉任一颗＝一发即得工程外正文）', () => {
    const src = read('extension/src/toolsDomain.ts');
    expect(src).toContain('const refuseLinkRead = (root: vscode.Uri, rel: string, toolId: string): void =>');
    expect(src).toContain('escapeWhyRead(toolId, esc)');
    const ids = [...src.matchAll(/refuseLinkRead\((?:[^();\n\r]|\([^()]*\))*?'([^']+)'\)/g)].map((m) => m[1]);
    const expectIds = [
      'res.readBindingTables', 'bindings.explain', 'bindings.explain', 'res.parseFile',
      'graph.read', 'graph.cone', 'graph.loops', 'graph.paths', 'graph.drc', 'graph.hierarchy',
      'graph.impact', 'graph.impact', 'graph.timingShape', 'graph.cdc', 'graph.expr',
      'user.runTool', 'project.doctor', 'project.doctor', 'res.readProjectFile', 'compile.closure',
    ];
    expect(ids.length, `接线数变了（预期 20，现 ${ids.length}）——摘刀还是漏刀都当场红: ${ids.join(',')}`).toBe(20);
    expect(ids.sort().join(','), '读点集合变了＝X22 射程漂移（20 号档权威清单为准）').toBe([...expectIds].sort().join(','));
  });
});
