/**
 * fileService 抽象层的闸（#202 R365 四切最后一颗）：
 *  ① 反射对账——IFileService 的每颗键在两 provider 上都在场且是 function（⛔ 死抽象），能力位表
 *     （CAP_METHODS 并集）与方法集恰好齐平，CAP_BRIDGES 逐颗都在 desktop.ts 在册（⛔ 发明不存在的桥）；
 *  ② resolve 三选项——prefer 指名/auto 按壳探测/require 缺抛带说明的错/fallback 放行；每次现算（⛔ 单例）；
 *  ③ RPC 名册随行——CAP_BRIDGES ↔ dispatch.ts RPC_METHODS 两向对账（vscode 在册能力＝桥全在名册，
 *     deskLocal 能力＝桥全不在；名册进/摘一颗，PROVIDER_CAPS/CAP_BRIDGES 必须同批随行，否则当场红）；
 *  ④ 壳探测一颗主人——本层复用 isDesktopShell，⛔ 自摸 window.__TAURI__/acquireVsCodeApi（R166 同款）；
 *  ⑤ 委托面——枪靶＝vi.mock 的 desktop 桥，逐颗传参照递（TauriProvider 真实现的对账）。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');

// 桥面 mock（explorerOpsPath.test.ts 同款）：isDesktopShell 也随 mock——auto 探测的分岔由它当探针。
vi.mock('../../src/lib/host/desktop', () => ({
  bridgeReadSource: vi.fn(async (path: string) => ({ name: path, content: `body:${path}` })),
  bridgeReadSources: vi.fn(async (paths: string[]) => new Map(paths.map((p) => [p, `body:${p}`]))),
  bridgeReadAnyText: vi.fn(async (path: string) => ({ name: path, content: `any:${path}` })),
  bridgeChildrenOf: vi.fn(async (path: string) => ({ path, dirs: [], files: [], truncated: false })),
  bridgeWriteTextFile: vi.fn(async (path: string, content: string) => ({ path, bytes: content.length, created: true, replacedBytes: null, snapshot: null })),
  bridgeRenamePath: vi.fn(async (from: string, to: string) => ({ from, to, rebound: 0, relinked: 0 })),
  bridgeCopyPath: vi.fn(async (_from: string, to: string) => ({ path: to, bytes: 0 })),
  bridgeCreateFile: vi.fn(async (path: string) => ({ path, bytes: 0, created: true, snapshot: null })),
  bridgeCreateFolder: vi.fn(async (path: string) => ({ path, created: true })),
  bridgeDeletePath: vi.fn(async (path: string) => ({ path, removed: { files: 1, dirs: 0 }, snapshot: null })),
  isDesktopShell: vi.fn(() => false),
}));

import {
  CAP_BRIDGES,
  CAP_METHODS,
  PROVIDER_CAPS,
  resolve,
} from '../../src/lib/fileService';
import { tauriProvider, vscodeProvider } from '../../src/lib/fileService/providers';
import {
  bridgeChildrenOf,
  bridgeCopyPath,
  bridgeCreateFile,
  bridgeCreateFolder,
  bridgeDeletePath,
  bridgeReadAnyText,
  bridgeReadSource,
  bridgeReadSources,
  bridgeRenamePath,
  bridgeWriteTextFile,
  isDesktopShell,
} from '../../src/lib/host/desktop';

beforeEach(() => {
  vi.clearAllMocks();                       // 枪靶记数清零（实现体保留——vi.fn(fn) 的原实现不动）
  vi.mocked(isDesktopShell).mockReturnValue(false);   // 探针逐测显式摆位（⛔ 依赖上一测的残位）
});

describe('fileService ①：反射对账（接口 ↔ 两 provider ↔ 能力位表）', () => {
  it('IFileService 十颗方法两 provider 逐颗在场且都是 function（⛔ 死抽象）＋id 各归其位', () => {
    const keys = Object.keys(tauriProvider).sort();
    expect(keys).toEqual(Object.keys(vscodeProvider).sort());   // 两 provider 方法面齐平
    for (const p of [tauriProvider, vscodeProvider]) {
      for (const [k, v] of Object.entries(p)) {
        if (k === 'id') expect(typeof v, `${p.id}.id`).toBe('string');
        else expect(typeof v, `${p.id}.${k}`).toBe('function');
      }
    }
    expect(tauriProvider.id).toBe('tauri');
    expect(vscodeProvider.id).toBe('vscode');
  });
  it('能力位表与接口方法齐平：CAP_METHODS 并集＝方法集（多一颗少一颗都红）', () => {
    const union = [...new Set(Object.values(CAP_METHODS).flat())].sort();
    expect(union).toEqual(Object.keys(tauriProvider).filter((k) => k !== 'id').sort());
  });
  it('能力位 → 桥名（CAP_BRIDGES）逐颗都在 desktop.ts 在册（⛔ 发明不存在的桥）', () => {
    const src = readFileSync(join(ROOT, 'src/lib/host/desktop.ts'), 'utf8');
    for (const bridges of Object.values(CAP_BRIDGES)) {
      for (const b of bridges) {
        const fn = `bridge${b[0].toUpperCase()}${b.slice(1)}`;   // CAP_BRIDGES 记 rpc 方法名（readSource），桥函数名首字母抬大写（bridgeReadSource）
        expect(src, `桥 ${fn} 不在 desktop.ts`).toContain(fn);
      }
    }
  });
  it('vscode ⊂ tauri（当前事实：扩展壳只少不多——分家先改 PROVIDER_CAPS 再改本闸）', () => {
    for (const cap of PROVIDER_CAPS.vscode) expect(PROVIDER_CAPS.tauri, cap).toContain(cap);
  });
});

describe('fileService ②：resolve 三选项（每次现算——⛔ 记档/单例）', () => {
  it("prefer 指名：'tauri'/'vscode' 各取其人（指名与探测无关——扩展壳也能指名 tauri，调用时与直摸桥同款）", () => {
    expect(resolve({ prefer: 'tauri' }).id).toBe('tauri');
    expect(resolve({ prefer: 'vscode' }).id).toBe('vscode');
  });
  it("auto＝按壳探测：desktop→tauri、非 desktop→vscode（判据复用 isDesktopShell——本层⛔ 第二套探测）", () => {
    vi.mocked(isDesktopShell).mockReturnValue(true);
    expect(resolve().id).toBe('tauri');
    vi.mocked(isDesktopShell).mockReturnValue(false);
    expect(resolve().id).toBe('vscode');
    expect(resolve({ prefer: 'auto' }).id).toBe('vscode');
  });
  it('每次现算（⛔ 单例/记档）：同一进程两问两答——探测逐次重读，中途换壳当场看见', () => {
    vi.mocked(isDesktopShell).mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(resolve({ prefer: 'auto' }).id).toBe('tauri');
    expect(resolve({ prefer: 'auto' }).id).toBe('vscode');
  });
  it('require 满足＝放行；缺＝抛带说明的错（点名 provider＋缺口清单）', () => {
    expect(() => resolve({ prefer: 'tauri', require: ['tree', 'write'] })).not.toThrow();
    expect(() => resolve({ prefer: 'vscode', require: ['write'] })).not.toThrow();
    expect(() => resolve({ prefer: 'vscode', require: ['tree'] }))
      .toThrowError(/provider 'vscode' 缺能力 \[tree\]/);
    expect(() => resolve({ prefer: 'vscode', require: ['write', 'tree', 'crud'] }))
      .toThrowError(/缺能力 \[tree, crud\]/);
  });
  it('fallback:true＝缺而不放空枪——交回 provider 让调用方自担降级（缺口可查 PROVIDER_CAPS[service.id]）', () => {
    const s = resolve({ prefer: 'vscode', require: ['tree'], fallback: true });
    expect(s.id).toBe('vscode');
    expect(PROVIDER_CAPS[s.id]).not.toContain('tree');
  });
});

describe('fileService ③：RPC 名册随行（CAP_BRIDGES ↔ dispatch.ts RPC_METHODS 两向对账）', () => {
  // 与 vscodeShell.test.ts 同一把抽法（export const RPC_METHODS = [...] as const）。
  const host = readFileSync(join(ROOT, 'extension/src/dispatch.ts'), 'utf8');
  const rosterMatch = /export const RPC_METHODS = \[([\s\S]*?)\] as const;/.exec(host);
  it('dispatch.ts 真抽到了名册（⛔ 正则失配＝两边皆空假绿）', () => {
    expect(rosterMatch, 'dispatch.ts 的 RPC_METHODS 抽取失配——正本形状变了要同步改本闸').toBeTruthy();
  });
  it('vscode 在册能力＝桥全在扩展名册；deskLocal 能力＝桥全不在（名册进/摘 ⇒ 本表同批随行）', () => {
    const roster = [...(rosterMatch?.[1] ?? '').matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]);
    for (const [cap, bridges] of Object.entries(CAP_BRIDGES)) {
      const inVscode = (PROVIDER_CAPS.vscode as readonly string[]).includes(cap);
      for (const b of bridges) {
        expect(roster.includes(b), `能力 ${cap} 的桥 ${b} 与 PROVIDER_CAPS.vscode 的归属（${inVscode}）不一致——RPC 名册动了，capabilities.ts 要同批随行`).toBe(inVscode);
      }
    }
  });
});

describe('fileService ④：壳探测一颗主人（R166/R167b 同款纪律）', () => {
  it('本层复用 isDesktopShell；代码面（注释剥除后）⛔ 自摸 __TAURI__/acquireVsCodeApi、⛔ 直调 rpc', () => {
    for (const p of ['src/lib/fileService/capabilities.ts', 'src/lib/fileService/providers.ts', 'src/lib/fileService/index.ts']) {
      const code = codeOf(readFileSync(join(ROOT, p), 'utf8'));
      expect(code, `${p} 自己摸 window.__TAURI__（措辞分家从这里长出来）`).not.toContain('(window as any).__TAURI__');
      expect(code, `${p} 自己 acquireVsCodeApi（壳探测⛔ 第二套）`).not.toContain('acquireVsCodeApi');
      expect(code, `${p} 直调 rpc（本层⛔ 新开 RPC 调用点——名册随行的前提）`).not.toMatch(/\brpc\s*[<(]/);
    }
    const caps = codeOf(readFileSync(join(ROOT, 'src/lib/fileService/capabilities.ts'), 'utf8'));
    expect(caps, 'capabilities.ts 必须复用 desktop.ts 的 isDesktopShell（壳探测一颗主人）').toContain('isDesktopShell');
  });
});

describe('fileService ⑤：委托面（枪靶＝mock 的 desktop 桥——逐颗传参照递）', () => {
  it('读族四颗：readText/readTexts/readAnyText/childrenOf 传参照递＋回包原样', async () => {
    const s = resolve({ prefer: 'tauri' });
    await expect(s.readText('a/b.v')).resolves.toEqual({ name: 'a/b.v', content: 'body:a/b.v' });
    expect(vi.mocked(bridgeReadSource)).toHaveBeenCalledWith('a/b.v');
    await expect(s.readTexts(['a.v', 'b.v'])).resolves.toEqual(new Map([['a.v', 'body:a.v'], ['b.v', 'body:b.v']]));
    expect(vi.mocked(bridgeReadSources)).toHaveBeenCalledWith(['a.v', 'b.v']);
    await expect(s.readAnyText('c.json')).resolves.toEqual({ name: 'c.json', content: 'any:c.json' });
    expect(vi.mocked(bridgeReadAnyText)).toHaveBeenCalledWith('c.json');
    await expect(s.childrenOf('')).resolves.toEqual({ path: '', dirs: [], files: [], truncated: false });
    expect(vi.mocked(bridgeChildrenOf)).toHaveBeenCalledWith('');
  });
  it('写/CRUD 族六颗：writeText（overwrite 可选）/renamePath/copyPath/createFile/createFolder/deletePath 传参照递', async () => {
    const s = resolve({ prefer: 'tauri' });
    await s.writeText('x.v', 'hello', true);
    expect(vi.mocked(bridgeWriteTextFile)).toHaveBeenCalledWith('x.v', 'hello', true);
    await s.writeText('x.v', 'hi');
    expect(vi.mocked(bridgeWriteTextFile)).toHaveBeenLastCalledWith('x.v', 'hi', undefined);
    await s.renamePath('a.v', 'b.v');
    expect(vi.mocked(bridgeRenamePath)).toHaveBeenCalledWith('a.v', 'b.v');
    await s.copyPath('a.json', 'b.json', true);
    expect(vi.mocked(bridgeCopyPath)).toHaveBeenCalledWith('a.json', 'b.json', true);
    await s.createFile('n.v');
    expect(vi.mocked(bridgeCreateFile)).toHaveBeenCalledWith('n.v', undefined);
    await s.createFolder('d');
    expect(vi.mocked(bridgeCreateFolder)).toHaveBeenCalledWith('d');
    await s.deletePath('gone.v');
    expect(vi.mocked(bridgeDeletePath)).toHaveBeenCalledWith('gone.v');
  });
  it('vscodeProvider 同一委托面（读/写两颗在册桥走同一条路——壳间分岔只在能力表）', async () => {
    const s = resolve({ prefer: 'vscode' });
    await expect(s.readText('a.v')).resolves.toEqual({ name: 'a.v', content: 'body:a.v' });
    await expect(s.writeText('a.v', 'C', true)).resolves.toEqual({ path: 'a.v', bytes: 1, created: true, replacedBytes: null, snapshot: null });
    expect(vi.mocked(bridgeReadSource)).toHaveBeenCalledWith('a.v');
    expect(vi.mocked(bridgeWriteTextFile)).toHaveBeenCalledWith('a.v', 'C', true);
  });
});

/** 代码面读数：剥块注释＋行注释——闸④只问代码，头注里的"为什么"⛔ 当违规（providers.ts 头注要提 acquireVsCodeApi 才说得清委托面）。 */
function codeOf(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
}
