/**
 * UI 拉齐批 B76 闸：崩溃恢复——
 *  ① alive 窗口集（自挂/心跳/自摘/陈旧点名——暴毙与「别窗活着」分得开〔STALE_MS 判据〕）；
 *  ② 脏缓冲日记（写读闭环/摘账/整本清/恢复清单升序/单条与整本容量帽照实降级）；
 *  ③ 恢复暂存（摆上→取走即摘＝只消费一次）；
 *  ④ 接线源码钉（boot 链点名→确认→恢复/不恢复分派、心跳与正常关闭摘账、SourcePanel 恢复优先
 *    装载＋恒脏基线＋日记防抖/存盘摘/格关摘）＋i18n 键。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALIVE_KEY, HEARTBEAT_MS, STALE_MS, ENTRY_CAP,
  markAlive, heartbeat, clearAlive, staleAliveLeftovers, currentWinId,
  nonSelfAliveSnapshot, unchangedSince,
  journalKey, readJournal, writeJournalEntry, clearJournalEntry, clearJournal, planRestore,
  setJournalRoot, journalRootOf, stageRestore, takeRestore, pendingRestoreCount,
} from '../../src/app/crashRecovery';

/** localStorage 桩（node 无真身——读写闭环要真走一遍）。 */
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear(),
  key: () => null,
  get length() { return store.size; },
};

beforeEach(() => store.clear());

describe('B76 ①：alive 窗口集', () => {
  it('自挂＝进集；正常关闭摘账＝出集（残留 id＝下次被当暴毙）', () => {
    markAlive(1000);
    expect(JSON.parse(store.get(ALIVE_KEY)!)).toEqual({ [currentWinId()]: 1000 });
    clearAlive();
    expect(store.get(ALIVE_KEY) ?? null).toBeNull();   // 空集＝键整颗摘（⛔ 留 '{}' 残留）
  });
  it('心跳只更本窗（⛔ 整集重写抹掉别窗新进 id）', () => {
    store.set(ALIVE_KEY, JSON.stringify({ other: 900 }));
    markAlive(1000);
    heartbeat(2000);
    expect(JSON.parse(store.get(ALIVE_KEY)!)).toEqual({ other: 900, [currentWinId()]: 2000 });
  });
  it('陈旧点名：超 STALE_MS＝暴毙账；鲜活 id＝别窗活着⛔ 误报', () => {
    store.set(ALIVE_KEY, JSON.stringify({ dead: 1000, live: 1000 + STALE_MS - 500, [currentWinId()]: 1000 + STALE_MS }));
    const stale = staleAliveLeftovers(1000 + STALE_MS + 1);
    expect(stale).toEqual({ dead: 1000 });
  });
  it('boot 快检：非本窗快照＋一拍后复点——at 没涨＝暴毙、涨过＝活着、没了＝正常关', () => {
    store.set(ALIVE_KEY, JSON.stringify({ dead: 5000, alive: 5000, gone: 5000, [currentWinId()]: 5000 }));
    const snap = nonSelfAliveSnapshot();
    expect(snap, '本窗不进快照').toEqual({ dead: 5000, alive: 5000, gone: 5000 });
    // 一拍后：alive 心跳涨 at、gone 摘账走了、dead 原封——只有 dead 被点名为暴毙
    store.set(ALIVE_KEY, JSON.stringify({ dead: 5000, alive: 6000, [currentWinId()]: 5000 }));
    expect(unchangedSince(snap)).toEqual({ dead: 5000 });
  });
  it('markAlive 顺手收陈旧账（点名后收账＝不二次报同一窗）', () => {
    store.set(ALIVE_KEY, JSON.stringify({ dead: 1000, live: 1000 + STALE_MS - 500 }));
    markAlive(1000 + STALE_MS + 1);
    const s = JSON.parse(store.get(ALIVE_KEY)!) as Record<string, number>;
    expect(s.dead).toBeUndefined();
    expect(s.live).toBe(1000 + STALE_MS - 500);
    expect(s[currentWinId()]).toBe(1000 + STALE_MS + 1);
  });
  it('心跳参数钉（5s 心跳 / 15s 陈旧——改值要过这关）', () => {
    expect(HEARTBEAT_MS).toBe(5000);
    expect(STALE_MS).toBe(15000);
  });
});

describe('B76 ②：脏缓冲日记', () => {
  const ROOT = '/proj';
  it('写读闭环＋摘账＋整本清（正常关闭不留残留）', () => {
    expect(readJournal(ROOT)).toEqual({});
    expect(writeJournalEntry(ROOT, 'a.v', 'module a;', 100)).toBe(true);
    expect(writeJournalEntry(ROOT, 'b.v', 'module b;', 200)).toBe(true);
    expect(readJournal(ROOT)).toEqual({ 'a.v': { content: 'module a;', at: 100 }, 'b.v': { content: 'module b;', at: 200 } });
    clearJournalEntry(ROOT, 'a.v');
    expect(readJournal(ROOT)).toEqual({ 'b.v': { content: 'module b;', at: 200 } });
    clearJournalEntry(ROOT, 'b.v');
    expect(store.get(journalKey(ROOT)) ?? null, '空了＝键整颗摘').toBeNull();
    writeJournalEntry(ROOT, 'a.v', 'x', 1);
    clearJournal(ROOT);
    expect(store.get(journalKey(ROOT)) ?? null).toBeNull();
  });
  it('恢复清单按 at 升序（早编辑的先恢复）', () => {
    writeJournalEntry(ROOT, 'b.v', 'b', 300);
    writeJournalEntry(ROOT, 'a.v', 'a', 100);
    writeJournalEntry(ROOT, 'c.v', 'c', 200);
    expect(planRestore(readJournal(ROOT)).map((e) => e.path)).toEqual(['a.v', 'c.v', 'b.v']);
  });
  it('容量帽：单条超帽＋整本超帽都照实降级（false——⛔ 静默不记还装兜着）', () => {
    // 单条帽：ENTRY_CAP 字节＝ENTRY_CAP/2 个 'x'（UTF-16 ×2 粗算）——多一个字符就拒
    expect(writeJournalEntry(ROOT, 'big.v', 'x'.repeat(ENTRY_CAP / 2 + 1), 1)).toBe(false);
    expect(readJournal(ROOT)).toEqual({});
    // 整本帽：4 条各顶满单条帽（4×512KB＝2MB＝整本帽，不越界）；第 5 条顶爆
    for (const p of ['a.v', 'b.v', 'c.v', 'd.v']) {
      expect(writeJournalEntry(ROOT, p, 'x'.repeat(ENTRY_CAP / 2), 1), `${p} 该记上`).toBe(true);
    }
    expect(writeJournalEntry(ROOT, 'e.v', 'x'.repeat(ENTRY_CAP / 2), 2)).toBe(false);
    expect(Object.keys(readJournal(ROOT)).sort()).toEqual(['a.v', 'b.v', 'c.v', 'd.v']);
  });
});

describe('B76 ③：恢复暂存（消费语义）', () => {
  it('摆上→取走即摘＝只消费一次；未命中＝null', () => {
    stageRestore([{ path: 'a.v', content: 'A' }, { path: 'b.v', content: 'B' }]);
    expect(pendingRestoreCount()).toBe(2);
    expect(takeRestore('a.v')).toBe('A');
    expect(takeRestore('a.v'), '取第二次＝没了（⛔ 二次灌旧内容）').toBeNull();
    expect(pendingRestoreCount()).toBe(1);
    expect(takeRestore('none.v')).toBeNull();
  });
  it('日记根挂档（没根＝没归属⛔ 硬记）', () => {
    setJournalRoot('/r1');
    expect(journalRootOf()).toBe('/r1');
    setJournalRoot('');
    expect(journalRootOf()).toBe('');
  });
});

describe('B76 ④：接线源码钉', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  it('boot 链：快照→一拍复点→有账才摆确认→恢复/不恢复分派（只 boot 一次）', () => {
    expect(shell).toContain('nonSelfAliveSnapshot()');
    expect(shell).toContain('unchangedSince(snap)');
    expect(shell).toContain('HEARTBEAT_MS + 1000');
    expect(shell).toContain('crashBootRef.current = true');
    expect(shell).toContain('planRestore(readJournal(root))');
    expect(shell).toContain('发现 {n} 个未保存的文件来自上次异常退出');
    expect(shell).toContain('if (!ok) { clearJournal(root); clearForcedRecovery(root); return; }');
    expect(shell).toContain('stageRestore(entries);');
    expect(shell).toContain("requestIdeOpen({ kind: 'src', path: e.path });");
  });
  it('心跳与正常关闭摘账', () => {
    expect(shell).toContain('markAlive(Date.now())');
    expect(shell).toContain('setInterval(() => heartbeat(Date.now()), HEARTBEAT_MS)');
    expect(shell).toContain("window.addEventListener('pagehide', bye)");
    expect(shell).toContain("window.addEventListener('beforeunload', bye)");
    expect(shell).toContain('clearAlive()');
  });
  it('SourcePanel：恢复优先装载＋恒脏基线＋日记三拍（防抖写/存盘摘/格关摘）', () => {
    expect(shell).toContain('const rst = takeRestore(path);');
    expect(shell).toContain('if (restoreMarkRef.current) { savedVersionIdRef.current = null; restoreMarkRef.current = false; }');
    expect(shell).toContain('syncDirtyTitle(); notifyFocus(); bumpCursor(); scheduleJournalSync();');
    expect(shell).toContain('writeJournalEntry(root, p, m.getValue(), Date.now());');
    expect(shell).toContain('if (jr) clearJournalEntry(jr, path);');
    expect(shell).toContain('clearJournalEntry(jr, pathRef.current);');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['恢复未保存的编辑', '恢复', '不恢复', '发现 {n} 个未保存的文件来自上次异常退出。要恢复它们吗？恢复后进的是未保存版本，磁盘文件没有被改动。']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
