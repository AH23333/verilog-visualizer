// @vitest-environment node
// C8（红队 2026-11-07 穿透⑧）·扩展壳这半：`sys.exec` 的账行 argsDigest 走**命令指纹**，
// 与桌面 `mcpserver.rs::exec_command_digest` 同一字形：`command=str:{UTF-8字节}#sha256:{前12hex};head:{首80码点}`。
// 为什么这颗要专项：shape-only（`command=str:259`）时 del／伪造／taskkill 三枪在账上认不出谁是谁——
// 命令行是审批卡已向用户全文展示过的那颗串，⛔ 属「⛔ 记原值」纪律管的那族（那族管文件正文）。
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execCommandDigest } from '../../extension/src/apiAudit';

const ROOT = path.resolve(__dirname, '..', '..');

describe('C8・sys.exec 命令指纹（⇔ 桌面 exec_command_digest）', () => {
  it('形状逐字：str 按 UTF-8 字节、sha256 前 12、head 全文（≤80 码点）', () => {
    const cmd = 'taskkill /F /IM verilog-visualizer.exe';
    const d = execCommandDigest({ command: cmd });
    expect(d, '非字符串 command 之外一律要出指纹（⛔ 退回形状摘要）').toBeTruthy();
    const sha = crypto.createHash('sha256').update(cmd, 'utf8').digest('hex').slice(0, 12);
    expect(d).toBe(`command=str:${Buffer.byteLength(cmd, 'utf8')}#sha256:${sha};head:${cmd}`);
  });

  it('中文/emoji：字节数按 UTF-8、head 截断按码点（⇔ Rust `chars().take(80)`，⛔ 劈半颗代理对）', () => {
    const cn = '回'.repeat(100);
    const d1 = execCommandDigest({ command: cn });
    expect(d1).toBe(`command=str:300#sha256:${crypto.createHash('sha256').update(cn, 'utf8').digest('hex').slice(0, 12)};head:${'回'.repeat(80)}`);
    const emoji = '😀'.repeat(90);
    const d2 = execCommandDigest({ command: emoji });
    expect(d2).toBe(`command=str:360#sha256:${crypto.createHash('sha256').update(emoji, 'utf8').digest('hex').slice(0, 12)};head:${'😀'.repeat(80)}`);
  });

  it('非字符串／缺 command＝null（交回通用 digestOf，⛔ 造一颗空指纹冒充认得出）', () => {
    expect(execCommandDigest({ command: 42 })).toBeNull();
    expect(execCommandDigest({})).toBeNull();
    expect(execCommandDigest(null)).toBeNull();
    expect(execCommandDigest('echo hi')).toBeNull();
    // 空串仍是字符串：跑不成的枪也要在账上认得出它是空串（⇔ 桌面 as_str 同判）
    expect(execCommandDigest({ command: '' })).toContain('command=str:0#sha256:');
  });

  it('接线钉：执行器的账行走这颗专项（⛔ 只在命名册里分支、账行仍写通用形状）', () => {
    const reg = fs.readFileSync(path.join(ROOT, 'extension', 'src', 'toolRegistry.ts'), 'utf8');
    expect(reg, '执行器没把 sys.exec 的命令指纹递进账行').toContain('execCommandDigest');
    const audit = fs.readFileSync(path.join(ROOT, 'extension', 'src', 'apiAudit.ts'), 'utf8');
    expect(audit, 'auditToolCall 没给专项 digest 留口（调用方只能被通用 digestOf 焊死）').toContain('p.digest ?? digestOf(p.args)');
  });
});
