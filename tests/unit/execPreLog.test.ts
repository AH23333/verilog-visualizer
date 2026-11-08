// @vitest-environment node
// C7（红队 2026-11-07 穿透⑦）·扩展壳这半：`sys.exec` **先落账后执行**。
// 为什么这颗要专项：本壳账走内存缓冲（30 行/5s 才自然落盘），执行体死在半途（已批 taskkill 掉宿主自己）时
// 缓冲随进程一起没＝这一枪永远无账，事后连「有没有扣过扳机」都读不出。⇔ 桌面 mcpserver.rs 预落/成功/失败三颗。
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { auditToolCallNow } from '../../extension/src/apiAudit';

const ROOT = path.resolve(__dirname, '..', '..');
const reg = fs.readFileSync(path.join(ROOT, 'extension', 'src', 'toolRegistry.ts'), 'utf8');
const audit = fs.readFileSync(path.join(ROOT, 'extension', 'src', 'apiAudit.ts'), 'utf8');

describe('C7・sys.exec 预落账（⇔ 桌面 sys.exec.dispatch）', () => {
  it('「等它进日档」的入口在册（⛔ 只有 fire-and-forget，预落行必随缓冲丢）', () => {
    expect(typeof auditToolCallNow).toBe('function');
    expect(audit).toContain('await flushAudit(context)');
  });

  it('行形只有一处可错：fire-and-forget 与预落共用同一颗构造', () => {
    // auditToolCall 交回 enqueue 的 promise（调用方照旧不理＝fire-and-forget 语义不变；
    // 「先落账」族/测试可 await——⛔ 退回 `void`＝「进 pending 没有」又变回竞态谜）。
    expect(audit).toContain('return enqueueAuditLine(context, p)');
    expect(audit).toContain('await enqueueAuditLine(context, p)');
  });

  it('接线与次序钉：预落行在 handler 之前且 ref＝sys.exec.dispatch', () => {
    const dispatch = reg.indexOf("ref: 'sys.exec.dispatch'");
    const handler = reg.indexOf('const out = await def.handler');
    expect(dispatch, '没有 sys.exec.dispatch 预落行').toBeGreaterThan(-1);
    expect(handler, '找不到 handler 调用点').toBeGreaterThan(-1);
    expect(dispatch, '预落行排在执行之后＝等于没预落').toBeLessThan(handler);
    expect(reg).toContain('await auditToolCallNow(context, {');
  });
});
