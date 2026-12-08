/**
 * P5-7 闸：集成终端前端——
 *  ① termSession 纯逻辑（b64 UTF-8 往返〔中文/控制字符〕／流式解码跨片断字拼回〔⛔ 替代符〕／
 *     term-data/term-exit 事件过滤四件套不齐＝null／lost 背压提示行格式）；
 *  ② TerminalPanel 接线钉（xterm＋FitAddon＋css／复用优先 list→alive[0]⛔ 重造 shell／回放
 *     read(since:0)／onData→b64→write／term-data 信号→read〔seq 台账⛔ 轮询〕／ResizeObserver
 *     →fit→resize〔hidden 跳过⛔ 塞 0×0〕／kill→close＋清台账／门脸 ALLOW_CLOSED→风险确认→
 *     宿主启用→重试原动作〔取消零写入，失败上屏〕）；
 *  ③ BottomPanel/IdeShell 整合钉（第三 tab＋keep-mounted hidden＋visible 下行／toggleTerminal
 *     臂＋命令 Mod+`＋en 键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  b64encodeUtf8, b64decodeUtf8, makeSliceDecoder,
  asTermDataPush, asTermExitPush, lostNoteText, isInterruptKey, interruptNoteText,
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
  it('事件过滤：四件套不齐/别族 push＝null（⛔ 误收 fsChanged/bindingsChanged）；suppressed 键归一', () => {
    expect(asTermDataPush({ vvh: 'push', op: 'term-data', id: 3, seq: 42 })).toEqual({ op: 'term-data', id: 3, seq: 42, suppressed: 0 });
    expect(asTermDataPush({ vvh: 'push', op: 'term-data', id: 3, seq: 42, suppressed: 7 }))
      .toEqual({ op: 'term-data', id: 3, seq: 42, suppressed: 7 });   // 合并计数透传（合并 ≠ 丢失）
    expect(asTermDataPush({ vvh: 'push', op: 'term-data', id: 3, seq: 42, suppressed: -2 }), '负值＝0（⛔ 倒账）').toEqual({ op: 'term-data', id: 3, seq: 42, suppressed: 0 });
    expect(asTermDataPush({ vvh: 'push', op: 'term-data', id: 3, seq: 42, suppressed: '7' }), '非数＝0').toEqual({ op: 'term-data', id: 3, seq: 42, suppressed: 0 });
    expect(asTermDataPush({ vvh: 'push', op: 'term-data', id: 3, seq: 42, suppressed: 2.9 }), '取整').toEqual({ op: 'term-data', id: 3, seq: 42, suppressed: 2 });
    expect(asTermDataPush({ vvh: 'push', op: 'fsChanged' })).toBeNull();
    expect(asTermDataPush({ vvh: 'push', op: 'term-data', id: '3', seq: 42 }), 'guard 照旧只验 id/seq').toBeNull();
    expect(asTermDataPush(null)).toBeNull();
    expect(asTermExitPush({ vvh: 'push', op: 'term-exit', id: 3, exitCode: 1 })).toEqual({ op: 'term-exit', id: 3, exitCode: 1 });
    expect(asTermExitPush({ vvh: 'push', op: 'term-exit', id: 3 })).toEqual({ op: 'term-exit', id: 3, exitCode: -1 });   // 缺码＝-1 照实不会编 0
    expect(asTermExitPush({ vvh: 'push', op: 'term-data', id: 3, seq: 1 })).toBeNull();
  });
  it('lost 背压提示行（照实说破⛔ 装没丢）', () => {
    expect(lostNoteText({ from: 10, to: 24 })).toBe('\r\n[输出有缺口：seq 10–24 被环缓冲顶掉（背压）]\r\n');
  });
  it('中断键判：只认裸 Ctrl+C keydown（⛔ Shift/Alt/Meta/repeat/keypress/keyup）', () => {
    const base = { type: 'keydown', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, key: 'c', repeat: false };
    expect(isInterruptKey(base)).toBe(true);
    expect(isInterruptKey({ ...base, key: 'C' }), 'capslock 同认').toBe(true);
    expect(isInterruptKey({ ...base, shiftKey: true }), 'Ctrl+Shift+C＝VS Code 复制语义，让路').toBe(false);
    expect(isInterruptKey({ ...base, altKey: true })).toBe(false);
    expect(isInterruptKey({ ...base, metaKey: true })).toBe(false);
    expect(isInterruptKey({ ...base, ctrlKey: false })).toBe(false);
    expect(isInterruptKey({ ...base, repeat: true }), '按住连发 ≠ 连发中断').toBe(false);
    expect(isInterruptKey({ ...base, type: 'keypress' })).toBe(false);
    expect(isInterruptKey({ ...base, type: 'keyup' })).toBe(false);
    expect(isInterruptKey({ ...base, key: 'x' })).toBe(false);
  });
  it('interrupt 提示行＝「已终止前台进程」（⛔「已发送中断」族/SIGINT 暗示/清理窗承诺；空枪照实念宿主 note）', () => {
    const hit = interruptNoteText({ interrupted: true, killed: [1234, 5678] });
    expect(hit).toBe('\r\n[已终止前台进程]\r\n');
    for (const bad of ['已发送中断', 'SIGINT', 'sigint', 'Ctrl+C 已', '清理窗', '收尾']) {
      expect(hit, `⛔ 措辞「${bad}」——真语义是杀前台子树（平台限制 ⛔ 设计取舍）`).not.toContain(bad);
    }
    // 空枪＝宿主 note 原话上屏（⛔ 装断到了什么）
    expect(interruptNoteText({ interrupted: false, note: '前台没有子进程在跑——没东西可断' }))
      .toBe('\r\n[前台没有子进程在跑——没东西可断]\r\n');
    // note 缺＝兜底句（⛔ 编"断到了"）
    const miss = interruptNoteText({ interrupted: false });
    expect(miss).toContain('前台没有进程在跑');
    expect(miss).not.toContain('已终止');
  });
});

describe('P5-7 ②：TerminalPanel 接线钉', () => {
  const tp = readFile('src/app/TerminalPanel.tsx');
  it('xterm＋FitAddon＋css 真挂；输入 onData→b64→write（⛔ 事件层再编码）', () => {
    expect(tp).toContain("import { Terminal } from '@xterm/xterm';");
    expect(tp).toContain("import { FitAddon } from '@xterm/addon-fit';");
    expect(tp).toContain("import '@xterm/xterm/css/xterm.css';");
    expect(tp).toContain("bridgeTermWrite(id, b64encodeUtf8(d), termTokenGet(id) ?? '')");   // R394：token 接线（RT-32②）
  });
  it('复用优先（list→reconcile→首个活会话 attach——面板重开⛔ 重造 shell）＋回放 read(since:0)＋seq 台账跟 r.to', () => {
    expect(tp).toContain('const list = await bridgeTermList();');
    expect(tp, 'UI-135：只接管本窗持凭证的会话').toContain('const owned = ownedSessions(list.sessions);');
    expect(tp).toContain('reconcileTabs([], owned, cwdBase)');
    expect(tp).toContain('await bridgeTermOpen({ cols: term.cols, rows: term.rows })');
    expect(tp, 'open 回包带 token（RT-32②）').toContain('termTokenSet(o.id, o.token)');
    expect(tp).toContain("await bridgeTermRead(id, 0, termTokenGet(id) ?? '')");   // R394：attach 也带凭证
    expect(tp).toContain('seqRef.current = r.to;');
  });
  it('事件腿＝term-data 信号到才 read（⛔ 轮询）＋id 对齐／term-exit→exited 脸', () => {
    expect(tp).toContain("window.addEventListener('message', onMsg);");
    expect(tp).toContain('const dp = asTermDataPush(e.data);');
    expect(tp).toContain('if (dp !== null && dp.id === id) {');
    expect(tp).toContain("const r = await bridgeTermRead(id, seqRef.current, termTokenGet(id) ?? '')");
    expect(tp).toContain('const xp = asTermExitPush(e.data);');
    expect(tp).toContain("t('[进程已退出（退出码 {code}）]', { code: xp.exitCode })");
    expect(tp, '读失败跳出 seq 不动（⛔ 前进丢一片）').toContain("catch { break; /* 读失败＝跳出等下颗信号（seq 没动——⛔ 前进丢掉一片） */ }");
    // ⑤ 打磨钉：合流排干（洪水期 ⛔ 每信号各发一颗 read〔N 信号＝N 并发 RPC＝桥堵死——真机读数在案〕）
    expect(tp, '在读时新信号只立脏旗').toContain('if (drainRef.reading) { drainRef.dirty = true; return; }');
    expect(tp, '有货连追读到空＋空转帽').toContain('if (!hasData && !drainRef.dirty) break;');
    expect(tp).toContain('if (++guard >= 200) break;');
  });
  it('尺寸腿（hidden 跳过⛔ 塞 0×0）＋门脸（确认后宿主代笔，设置入口留作次要路）', () => {
    expect(tp).toContain('new ResizeObserver(() => {');
    expect(tp).toContain('if (el.offsetWidth === 0) return;');
    expect(tp).toContain("void bridgeTermResize(id, term!.cols, term!.rows, termTokenGet(id) ?? '')")
    expect(tp).toContain("if (msg.includes('ALLOW_CLOSED')) {");
    expect(tp).toContain("showTerminalGate(async () => {");
    expect(tp).toContain('showTerminalGate(newSession);');
    expect(tp).toContain('showTerminalGate(async () => respawnGhost(ghostId));');
    expect(tp).toContain("requestIdeOpen({ kind: 'src', path: '.vscode/settings.json' })");
  });
  it('启用入口：风险确认在 RPC 前，取消零写入，成功重试原动作，失败上屏', () => {
    const start = tp.indexOf('const enableTerminal = async');
    const end = tp.indexOf('/** 回收当前活动会话', start);
    const block = tp.slice(start, end);
    const confirmAt = block.indexOf('await showConfirm(');
    const cancelAt = block.indexOf('if (!ok) return;');
    const rpcAt = block.indexOf('await bridgeTermEnable();');
    expect(confirmAt).toBeGreaterThan(-1);
    expect(cancelAt).toBeGreaterThan(confirmAt);
    expect(rpcAt).toBeGreaterThan(cancelAt);
    expect(block).toContain("message: t('启用终端会在工程 .vscode/settings.json 中写入 verilogViz.terminal.enabled: true。");
    expect(block).toContain('danger: true');
    expect(block).toContain("anchor: 'terminal-enable'");
    expect(block).toContain('if (receipt.enabled !== true) throw new Error');
    expect(block).toContain('const retry = retryRef.current;');
    expect(block).toContain('if (retry) await retry();');
    expect(block).toContain('setEnableErr(errorText(e));');
    expect(tp).toContain('data-workbench-terminal-enable');
    expect(tp).toContain('data-workbench-terminal-enable-error');
    expect(tp).toContain('aria-disabled={enabling || undefined}');
  });
  it('B70 多会话：tab 条＋切换整屏回放（⛔ 共用缓冲＝历史必串）＋新建＋关闭确认＋墓碑', () => {
    expect(tp).toContain('data-workbench-term-tab={m.id}');
    expect(tp).toContain('data-workbench-term-close-active');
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
    expect(tp).toContain('bridgeClipboardReadText()');
    expect(tp).not.toContain('navigator.clipboard?.readText()');
    expect(tp).toContain('term.paste(text);');
    // 真机验收闸的探针面（__vvTermProbe——闸约只读口，⛔ 产品功能消费）
    expect(tp).toContain('.__vvTermProbe = () => termRef.current;');
  });
  it('③ Ctrl+C＝interrupt op（⛔ \x03 字节路——ConPTY 死路钉死）；有选中放行复制；提示走 interruptNoteText 单源', () => {
    // 键处理器＋判定/措辞纯算子（⛔ 组件里第二份）
    expect(tp).toContain('term.attachCustomKeyEventHandler(');
    expect(tp).toContain('isInterruptKey(e)');
    expect(tp).toContain("bridgeTermInterrupt(id, termTokenGet(id) ?? '')")
    expect(tp).toContain('interruptNoteText(r)');
    // 有选中＝放行复制（⛔ 抢复制键）；掐断默认＝\x03 落不进 onData（t0＝建端实例常量）
    expect(tp).toContain('if (t0.hasSelection()) return true;');
    expect(tp).toContain('return false;');
    // ⚠ 挂建端那一次（handler 无 disposable——bootTick 重跑叠挂＝一按 N 发）
    const createBlock = tp.slice(tp.indexOf('if (!term) {'), tp.indexOf('const fit = fitRef.current!;'));
    expect(createBlock, '键处理器必须挂在建端块里（⛔ effect 主干叠挂）').toContain('attachCustomKeyEventHandler');
    // 措辞红线（真语义＝杀前台子树；term.rs 档头 L19-L23）——尺只量**上屏串**（t() 字面），
    //  ⛔ 量整档：注释里的「⛔ 已发送中断族」是禁令本身不是文案（钝钉先例在案）。
    expect(tp).not.toMatch(/t\('[^']*已发送中断/);
    expect(tp).not.toMatch(/t\('[^']*SIGINT/i);
    // 桥同线（desktop.ts：termControl op interrupt）
    const desk = readFile('src/lib/host/desktop.ts');
    expect(desk).toContain('export function bridgeTermInterrupt(id: number, token: string): Promise<TermInterruptReceipt>');   // R394：token 形
    expect(desk).toContain("rpc<TermInterruptReceipt>('termControl', { op: 'interrupt', id, token })");
  });
  it('④ suppressed 合并推送照实说：台账累计＋条显（合并 ≠ 丢失——⛔ 静默 ⛔ 混「输出有缺口」那条真丢失线）', () => {
    // 累计台账（每会话）＋切屏换脸（纯面归一钉在 ①）
    expect(tp).toContain('dp.suppressed > 0');
    expect(tp).toContain('mergedRef.current.set(id, n)');
    expect(tp).toContain('setMergedCount(mergedRef.current.get(id) ?? 0)');
    // 条显锚＋措辞（合并族 wording＋「数据没丢」）
    expect(tp).toContain('data-workbench-terminal-merged');
    expect(tp).toContain("t('合并推送 {n} 条（数据没丢）', { n: mergedCount })");
    expect(tp).toContain('宿主把 {n} 条输出合并为一次推送');
    // 措辞红线：合并条的文案 ⛔ 沾「丢失」（真丢行＝lostNoteText「输出有缺口」那条线，不在这块）
    const chipBlock = tp.slice(tp.indexOf('data-workbench-terminal-merged'), tp.indexOf('data-workbench-terminal-merged') + 600);
    expect(chipBlock, '合并 ⛔ 说成丢失（撒谎红线）').not.toContain('丢失');
    // en 键＋CSS 条样式
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'合并推送 {n} 条（数据没丢）'");
    expect(en).toContain("'宿主把 {n} 条输出合并为一次推送");
    expect(readFile('src/app/ide.css')).toContain('.vv-term-merged');
  });
});

describe('P5-7 ④：termControl enable 宿主写入钉', () => {
  const term = readFile('src-tauri/src/term.rs');
  const writer = term.slice(term.indexOf('fn enable_terminal'), term.indexOf('fn arg_u16'));
  it('只走现有 termControl enable，不新增 RPC 或命令执行通道', () => {
    expect(term).toContain('"enable" => enable_terminal(root, args),');
    expect(writer).toContain('root.join(".vscode").join("settings.json")');
    expect(writer).not.toContain('Command::new');
    const desk = readFile('src/lib/host/desktop.ts');
    expect(desk).toContain('export function bridgeTermEnable(): Promise<TermEnableReceipt>');
    expect(desk).toContain("rpc<TermEnableReceipt>('termControl', { op: 'enable' })");
  });
  it('固定路径＋链接逃逸检查＋JSONC 保形＋原子写＋写后读回', () => {
    expect(writer).toContain('crate::protocol::refuse_link_escape');
    expect(writer).toContain('crate::protocol::CONFIG_WRITE_LOCK');
    expect(writer).toContain('crate::protocol::splice_setting_text');
    expect(writer).toContain('std::fs::create_dir_all');
    expect(writer).toContain('crate::snapshots::atomic_write');
    expect(writer).toContain('if !terminal_enabled(root)');
    expect(writer).toContain('value.as_bool().is_none()');
    expect(writer).toContain('parsed.as_object()');
  });
  it('缺文件可开、坏档不覆盖、非布尔拒绝、其它设置保留都有宿主测试', () => {
    for (const name of [
      'fn term_enable_creates_missing_settings()',
      'fn term_enable_then_open_uses_the_new_gate()',
      'fn term_enable_rejects_bad_json_without_overwriting()',
      'fn term_enable_rejects_non_boolean_values_without_overwriting()',
      'fn term_enable_preserves_other_settings_and_jsonc_shape()',
      'fn term_enable_inserts_setting_without_dropping_existing_keys()',
      'fn term_enable_rejects_caller_paths_and_values()',
    ]) expect(term).toContain(name);
  });
});

describe('P5-7 ③：整合钉', () => {
  it('BottomPanel：第三 tab＋keep-mounted hidden＋visible 下行', () => {
    const bp = readFile('src/app/BottomPanel.tsx');
    expect(bp).toContain('data-workbench-panel-tab="terminal"');
    expect(bp).toContain("const TAB_ORDER = ['problems', 'output', 'terminal'] as const;");
    expect(bp).toContain('hidden={tab !== \'terminal\'}');
    // R497 P0-3 追记（wb34）：输出体补 hidden——terminal 档时输出体照挂可见＋终端体可见＝
    // 两个 role="tabpanel" 同屏（输出体 aria-labelledby 还指着 output tab）。
    expect(bp).toContain('hidden={tab !== \'output\'}');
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
    for (const k of ["'终端': 'Terminal'", "'切换终端': 'Toggle Terminal'", "'打开 .vscode/settings.json':", "'[进程已退出（退出码 {code}）]':", "'新建终端':", "'关闭当前会话': 'Close current session',", "'杀掉':"]) {
      expect(en.includes(k), `en.ts 缺键：${k}`).toBe(true);
    }
    // B70 退役键防回潮（kill/reopen 两张脸被 tab 条收编——孤儿闸的正面半场）
    expect(en.includes("'回收终端':"), '退役键回潮：回收终端').toBe(false);
    expect(en.includes("'重开终端':"), '退役键回潮：重开终端').toBe(false);
  });
});
