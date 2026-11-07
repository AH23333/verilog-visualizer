/**
 * P5-7 闸：集成终端前端——
 *  ① termSession 纯逻辑（b64 UTF-8 往返〔中文/控制字符〕／流式解码跨片断字拼回〔⛔ 替代符〕／
 *     term-data/term-exit 事件过滤四件套不齐＝null／lost 背压提示行格式）；
 *  ② TerminalPanel 接线钉（xterm＋FitAddon＋css／复用优先 list→alive[0]⛔ 重造 shell／回放
 *     read(since:0)／onData→b64→write／term-data 信号→read〔seq 台账⛔ 轮询〕／ResizeObserver
 *     →fit→resize〔hidden 跳过⛔ 塞 0×0〕／kill→close＋清台账／门脸 ALLOW_CLOSED→gated＋
 *     settings.json 快捷路〔⛔ 代笔写设置〕）；
 *  ③ BottomPanel/IdeShell 整合钉（第三 tab＋keep-mounted hidden＋visible 下行／toggleTerminal
 *     臂＋命令 Mod+`＋en 键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  b64encodeUtf8, b64decodeUtf8, makeSliceDecoder, b64ToBytes,
  asTermDataPush, asTermExitPush, lostNoteText,
} from '../../src/app/termSession';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('P5-7 ①：termSession 纯逻辑', () => {
  it('b64 UTF-8 往返（中文/emoji/控制字符——⛔ btoa 裸喂炸面）', () => {
    for (const s of ['echo hello\r\n', '中文目录>dir\r\n', '彩色\x1b[32mok\x1b[0m', 'emoji 🚀 与 tab\t']) {
      expect(b64decodeUtf8(b64encodeUtf8(s))).toBe(s);
    }
  });
  it('流式解码：多字节字符跨切片断开＝拼回（一次性 decode 会炸成替代符）', () => {
    const bytes = new TextEncoder().encode('行前中文行后');
    const cut = 5;   // '中'(3B) 的第 2 字节处断开
    const dec = makeSliceDecoder();
    const b64Of = (u8: Uint8Array) => btoa(String.fromCharCode(...u8));
    const a = dec.push(b64Of(bytes.subarray(0, cut)));
    const b = dec.push(b64Of(bytes.subarray(cut)));
    expect(a + b).toBe('行前中文行后');
    expect(a + b).not.toContain('�');
  });
  it('事件过滤：四件套不齐/别族 push＝null（⛔ 误收 fsChanged/bindingsChanged）', () => {
    expect(asTermDataPush({ vvh: 'push', op: 'term-data', id: 3, seq: 42 })).toEqual({ op: 'term-data', id: 3, seq: 42 });
    expect(asTermDataPush({ vvh: 'push', op: 'fsChanged' })).toBeNull();
    expect(asTermDataPush({ vvh: 'push', op: 'term-data', id: '3', seq: 42 })).toBeNull();
    expect(asTermDataPush(null)).toBeNull();
    expect(asTermExitPush({ vvh: 'push', op: 'term-exit', id: 3, exitCode: 1 })).toEqual({ op: 'term-exit', id: 3, exitCode: 1 });
    expect(asTermExitPush({ vvh: 'push', op: 'term-exit', id: 3 })).toEqual({ op: 'term-exit', id: 3, exitCode: -1 });   // 缺码＝-1 照实⛔ 编 0
    expect(asTermExitPush({ vvh: 'push', op: 'term-data', id: 3, seq: 1 })).toBeNull();
  });
  it('lost 背压提示行（照实说破⛔ 装没丢）', () => {
    expect(lostNoteText({ from: 10, to: 24 })).toBe('\r\n[输出有缺口：seq 10–24 被环缓冲顶掉（背压）]\r\n');
  });
});

describe('P5-7 ②：TerminalPanel 接线钉', () => {
  const tp = readFile('src/app/TerminalPanel.tsx');
  it('xterm＋FitAddon＋css 真挂；输入 onData→b64→write（⛔ 事件层再编码）', () => {
    expect(tp).toContain("import { Terminal } from '@xterm/xterm';");
    expect(tp).toContain("import { FitAddon } from '@xterm/addon-fit';");
    expect(tp).toContain("import '@xterm/xterm/css/xterm.css';");
    expect(tp).toContain('bridgeTermWrite(id, b64encodeUtf8(d))');
  });
  it('复用优先（list→reconcile→首个活会话 attach——面板重开⛔ 重造 shell）＋回放 read(since:0)＋seq 台账跟 r.to', () => {
    expect(tp).toContain('const list = await bridgeTermList();');
    expect(tp).toContain('reconcileTabs([], list.sessions, cwdBase)');
    expect(tp).toContain('await bridgeTermOpen({ cols: term.cols, rows: term.rows })');
    expect(tp).toContain('await bridgeTermRead(id, 0);');
    expect(tp).toContain('seqRef.current = r.to;');
  });
  it('事件腿＝term-data 信号到才 read（⛔ 轮询）＋id 对齐／term-exit→exited 脸', () => {
    expect(tp).toContain("window.addEventListener('message', onMsg);");
    expect(tp).toContain('const dp = asTermDataPush(e.data);');
    expect(tp).toContain('if (dp !== null && dp.id === id) {');
    expect(tp).toContain('const r = await bridgeTermRead(id, seqRef.current);');
    expect(tp).toContain('const xp = asTermExitPush(e.data);');
    expect(tp).toContain("t('[进程已退出（退出码 {code}）]', { code: xp.exitCode })");
    expect(tp, '读失败跳出 seq 不动（⛔ 前进丢一片）').toContain("catch { break; /* 读失败＝跳出等下颗信号（seq 没动——⛔ 前进丢掉一片） */ }");
    // ⑤ 打磨钉：合流排干（洪水期 ⛔ 每信号各发一颗 read〔N 信号＝N 并发 RPC＝桥堵死——真机读数在案〕）
    expect(tp, '在读时新信号只立脏旗').toContain('if (drainRef.reading) { drainRef.dirty = true; return; }');
    expect(tp, '有货连追读到空＋空转帽').toContain('if (!hasData && !drainRef.dirty) break;');
    expect(tp).toContain('if (++guard >= 200) break;');
  });
  it('尺寸腿（hidden 跳过⛔ 塞 0×0）＋门脸（⛔ 代笔写设置）', () => {
    expect(tp).toContain('new ResizeObserver(() => {');
    expect(tp).toContain('if (el.offsetWidth === 0) return;');
    expect(tp).toContain('void bridgeTermResize(id, term!.cols, term!.rows)');
    expect(tp).toContain("if (msg.includes('ALLOW_CLOSED')) setPhase('gated');");
    expect(tp).toContain("requestIdeOpen({ kind: 'src', path: '.vscode/settings.json' })");
  });
  it('B70 多会话：tab 条＋切换整屏回放（⛔ 共用缓冲＝历史必串）＋新建＋关闭确认＋墓碑', () => {
    expect(tp).toContain('data-workbench-term-tab={m.id}');
    expect(tp).toContain('data-workbench-term-close={m.id}');
    expect(tp).toContain('data-workbench-terminal-new');
    expect(tp).toContain('term.reset();');
    expect(tp).toContain('void attach(termRef.current, first.id);');
    expect(tp).toContain('showConfirm({ title: t(\'关闭终端会话\'), message: confirmCloseText(m.title)');
    expect(tp).toContain('void respawnGhost(m.id)');
    expect(tp).toContain('onTitleChange');
    // 持久＝元数据（⛔ 存 seq/输出〔宿主环缓冲的账〕）
    expect(tp).toContain('vvh.wb.term.${root}');
    expect(tp).toContain('savePersist(root, tabs, activeId);');
    // 每会话 seq/解码器各存各的（切走不丢）
    expect(tp).toContain('rtRef.current.set(id, { seq: seqRef.current, decoder: decoderRef.current });');
  });
  it('② 右键 copyPaste（VS Code 语义：有选中＝复制、无选中＝粘贴〔term.paste 走 onData 同一颗〕）＋验收闸探针', () => {
    expect(tp).toContain("el.addEventListener('contextmenu', onContextMenu);");
    expect(tp).toContain('el.removeEventListener(\'contextmenu\', onContextMenu);');
    expect(tp).toContain('if (term.hasSelection()) {');
    expect(tp).toContain('navigator.clipboard?.writeText(sel)');
    expect(tp).toContain('navigator.clipboard?.readText()');
    expect(tp).toContain('term.paste(text);');
    // 真机验收闸的探针面（__vvTermProbe——闸约只读口，⛔ 产品功能消费）
    expect(tp).toContain('.__vvTermProbe = () => termRef.current;');
  });
});

describe('P5-7 ③：整合钉', () => {
  it('BottomPanel：第三 tab＋keep-mounted hidden＋visible 下行', () => {
    const bp = readFile('src/app/BottomPanel.tsx');
    expect(bp).toContain('data-workbench-panel-tab="terminal"');
    expect(bp).toContain("const TAB_ORDER = ['problems', 'output', 'terminal'] as const;");
    expect(bp).toContain('hidden={tab !== \'terminal\'}');
    expect(bp).toContain("<TerminalPanel visible={tab === 'terminal'} />");
    expect(bp).toContain("export type BottomPanelTab = 'problems' | 'output' | 'terminal';");
  });
  it('IdeShell 臂＋命令（Mod+`——VS Code Ctrl+` 同款）＋en 键', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('toggleTerminal: toggleTerminalPanel,');
    expect(shell).toContain("setPanelTab('terminal');");
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.toggleTerminal',");
    expect(defs).toContain("keybinding: { base: 'Mod+`' },");
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('toggleTerminal(): void;');
    const en = readFile('src/i18n/en.ts');
    for (const k of ["'终端': 'Terminal'", "'切换终端': 'Toggle Terminal'", "'打开 .vscode/settings.json':", "'[进程已退出（退出码 {code}）]':", "'新建终端':", "'关闭会话':", "'杀掉':"]) {
      expect(en.includes(k), `en.ts 缺键：${k}`).toBe(true);
    }
    // B70 退役键防回潮（kill/reopen 两张脸被 tab 条收编——孤儿闸的正面半场）
    expect(en.includes("'回收终端':"), '退役键回潮：回收终端').toBe(false);
    expect(en.includes("'重开终端':"), '退役键回潮：重开终端').toBe(false);
  });
});
