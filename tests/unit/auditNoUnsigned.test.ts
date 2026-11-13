/**
 * R456 · 审查 §3.7 残余收口：钥匙缺席时**⛔ 静默落无签（unsigned）账行**。
 *
 * 旧形 `signedBatch` 里 `if (!macKey) return rawLine` 会把整批无签行落进日档；读侧
 * `verifyDay` 在 strict=false（无 v2 封档基线）时把这类行当 legacy 照单上桌 ⇒
 * 「升级前旧账」与「本会话钥匙故障期新造的行」事后无法区分＝把事故报成正常。
 *
 * 修法：钥匙缺席 ⇒ 这批**不落盘、原样留缓冲等下一拍**，`auditChannelState.lastError` 上屏，
 * ⛔ 计 lost（行没丢）、⛔ 无锁裸写。
 *
 * ⚠ 本尺**只用源码钉 + 纯函数**：`apiAudit.ts` 的 `macKeyCache` 是模块级缓存，
 * `vi.resetModules()` 会把 `vscode` stub 与产品模块实例拆开（实测令同批
 * `auditMacChain.test.ts` 的 beforeEach 挂到 10s 超时）；删 `process.env.APPDATA` 也是
 * 进程级全局态，会串味到并行文件。⇒ 不碰全局环境，行为真跑归 `auditMacChain` 那一族。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string): string =>
  readFileSync(join(__dirname, '..', '..', p), 'utf8').replace(/\r\n/g, '\n');

describe('R456 审计：钥匙缺席 ⛔ 制造 unsigned 账行', () => {
  it('源码反钉：doFlush 有「钥匙缺席 ⇒ 不落盘、留缓冲、上屏」闸，且闸在取 batch 之后、整写之前', () => {
    const src = read('extension/src/apiAudit.ts');
    const guard = 'if (!macKey) {\n      pendingByRoot.set(rootKey, batch);';
    expect(src, '摘掉钥匙缺席闸＝本格红（unsigned 账行静默回潮）').toContain(guard);
    const iGuard = src.indexOf(guard);
    const iBatch = src.indexOf('const batch = pendingFor(rootKey)');
    const iWrite = src.indexOf('workspace.fs.writeFile(file', iGuard);
    expect(iBatch, '取 batch 那行不在').toBeGreaterThan(0);
    expect(iGuard, '闸要落在取 batch 之后').toBeGreaterThan(iBatch);
    expect(iWrite, '闸之后应有整写（顺序错了＝闸白设）').toBeGreaterThan(iGuard);
    expect(src, '闸要把原因上屏（⛔ 静默）').toContain("lastError = '审计签名钥匙不可用");
    expect(src, '闸要原样留缓冲（⛔ 丢账）').toContain('pendingByRoot.set(rootKey, batch)');
    // 旧 warning 文案不许回来（它宣称「账行走 unsigned」，与现行为相反）
    expect(src).not.toContain('本会话账行走 unsigned');
  });

  it('纯判据：钥匙路径两源皆缺 ⇒ null（这是「钥匙缺席」那一支的入口）', async () => {
    const { auditMacKeyPath } = await import('../../extension/src/auditMac');
    expect(auditMacKeyPath({} as NodeJS.ProcessEnv), '两源皆缺＝unsigned 旧路的入口').toBeNull();
    expect(auditMacKeyPath({ VV_AUDIT_MAC_KEY: 'D:/k/audit-mac.key' } as NodeJS.ProcessEnv)).toBe('D:/k/audit-mac.key');
    expect(auditMacKeyPath({ APPDATA: 'C:/Users/x/AppData/Roaming/' } as NodeJS.ProcessEnv),
      '尾斜杠要折掉＝两壳同一颗路径').toBe('C:/Users/x/AppData/Roaming/verilog-visualizer/audit-mac.key');
  });
});
