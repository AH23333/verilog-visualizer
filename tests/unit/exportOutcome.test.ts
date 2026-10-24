// R166 落点那一维的单测安全网（`exportUtils.saveExport` 的下落映射 + 四颗导出助手的短路）。
// 为什么值得钉：这一族的坏形状不是"报错"而是**说错话**——上一版把"用户按了取消"、
// "画布上没有电路"、"宿主写盘抛错"三族全折成一颗 `false`，CanvasApp 只能念一句
// 「画布上没有电路可导出」；用户在对话框里按了取消，被告知的是"你没编译"。
// 判据打在**下落 → 那句话**这条映射上（假 webview 桥说话，⛔ 调内部 API）。
// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Handler = (ev: any) => void;

let sent: any[] = [];
let win: any;

/** 装好"这是一颗 webview"的假桥后再 import：`getHost()` 的探测每次现读，但宿主对象按 id 缓存 */
async function loadExportUtils() {
  const listeners: Record<string, Handler[]> = {};
  win = {
    addEventListener: (type: string, fn: Handler) => { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener: (type: string, fn: Handler) => {
      listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
    },
    __fire: (type: string, data: any) => { for (const f of (listeners[type] || [])) f({ data }); },
    acquireVsCodeApi: () => ({ postMessage: (m: any) => sent.push(m) }),
  };
  (globalThis as any).window = win;
  sent = [];
  return await import('../../src/lib/exportUtils');
}

const answer = (data: unknown) => win.__fire('message', { vvh: 'res', id: sent[0].id, ok: true, data });
const refuse = (error: string) => win.__fire('message', { vvh: 'res', id: sent[0].id, ok: false, error });
/** `getHost()` 先惰性 import 宿主那一档 ⇒ 消息上桥要好几拍。⛔ `setTimeout(0)` 赌一拍：
 *  等不到就是 `sent[0].id` 为 undefined ⇒ 应答没人认领 ⇒ 这颗 it 挂到 5 秒超时（本批第一跑实测）。 */
async function waitSent(n = 1) {
  for (let i = 0; i < 200 && sent.length < n; i++) await new Promise((r) => setTimeout(r, 5));
  if (sent.length < n) throw new Error(`桥上等不到第 ${n} 颗请求（sent=${JSON.stringify(sent)}）＝宿主探测没走到 vscode 档`);
}

beforeEach(() => { vi.resetModules(); });

describe('saveExport：宿主交回的形状折成"哪一种下落"', () => {
  it('宿主回落点 ⇒ savedAs 里就是那颗路径（桌面壳不弹对话框，这句是画布唯一的线索）', async () => {
    const { saveExport } = await loadExportUtils();
    const p = saveExport(new TextEncoder().encode('<svg/>'), 'top_circuit.svg', 'image/svg+xml');
    await waitSent();
    expect(sent[0].method).toBe('saveExportFile');
    answer('top_circuit.svg');
    expect(await p).toEqual({ savedAs: 'top_circuit.svg' });
  });

  it('宿主回 false＝用户在对话框里按了取消（⛔ 报成"画布上没有电路"）', async () => {
    const { saveExport } = await loadExportUtils();
    const p = saveExport(new TextEncoder().encode('{}'), 'top_circuit.json', 'application/json');
    await waitSent();
    answer(false);
    expect(await p).toEqual({ notSaved: 'cancelled' });
  });

  it('宿主拒单 ⇒ failed 且把宿主那句话带出来（修前 catch{} 吞成 false＝点了没反应）', async () => {
    const { saveExport } = await loadExportUtils();
    const p = saveExport(new TextEncoder().encode('x'), 'top.v', 'text/plain;charset=utf-8');
    await waitSent();
    refuse('[API_TOO_LARGE] 导出内容超过上限');
    const r = await p as any;
    expect(r.notSaved).toBe('failed');
    expect(r.why).toContain('API_TOO_LARGE');        // 机读码就在用户看得见的那一句里（R165 那一维）
  });

  it('没有电路 ⇒ 短路：⛔ 惊动宿主（sent 空），下落是 noCircuit', async () => {
    const { exportCircuitJSON, exportNetlistVerilog, exportVerilogCode, exportSVG } = await loadExportUtils();
    expect(await exportCircuitJSON(null, 'top')).toEqual({ notSaved: 'noCircuit' });
    expect(await exportNetlistVerilog('', 'top')).toEqual({ notSaved: 'noCircuit' });
    expect(await exportVerilogCode('', 'top')).toEqual({ notSaved: 'noCircuit' });
    expect(await exportSVG(null, 'top')).toEqual({ notSaved: 'noCircuit' });
    expect(sent, '没电路那一族不许发宿主消息（发了＝写面被空内容调过）').toEqual([]);
  });
});

// R213（§8BK 开放小口收口）：沙盒导出成功的 toast 也长「打开所在目录」（CanvasApp 告示条同款）。
// 坏形状有三：①按钮丢了＝沙盒导出完还是得自己翻目录（§4#2 的另一半入口复发）；
// ②toast 2.8s 自动消失＝按钮来不及点；③网表那臂（<a download>，没有宿主落点）也挂＝
// 点下去揭示的是上一次 SVG 的落点。源钉打在接线三件＋网表臂反钉上（按钮本体归 r12 [F4]＋§6 真机）。
describe('R213：沙盒导出 toast 的「打开所在目录」接线', () => {
  const src = readFileSync(resolve(__dirname, '../../src/components/SandboxCanvas.tsx'), 'utf8');
  it('导出成功那条 sticky＋按钮＋hostId 门都在（浏览器档没有系统文件管理器＝藏钮）', () => {
    expect(src).toContain('sticky: true');
    expect(src).toContain('h.revealLastExport()');
    expect(src, 'hostId 门丢了＝浏览器档也长出一颗按了必败的钮').toContain("hostId() === 'vscode'");
    expect(src, 'sticky 门丢了＝2.8s 后按钮跟着 toast 一起消失，来不及点').toContain('if (!toast || toast.sticky) return;');
  });
  it('网表那臂走 <a download>（没有宿主落点）⛔ 挂这颗钮', () => {
    const net = src.slice(src.indexOf('const handleExportNetlist'), src.indexOf('const handleExportNetlist') + 900);
    expect(net, '网表臂函数体抽取失配（形状变了要同步改本闸）').toContain('a.download');
    expect(net, '网表臂挂了 reveal＝揭示的是上一次 SVG 的落点（张冠李戴）').not.toContain('revealLastExport');
  });
});
