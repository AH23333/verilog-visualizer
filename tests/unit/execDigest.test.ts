// @vitest-environment node
// C8（红队 2026-11-07 穿透⑧）·扩展壳这半＋**4da0042 裁断收口同形**：`sys.exec` 的账行
// argsDigest 走**命令指纹** `command=str:{UTF-8字节}#sha256:{前12hex};name:{首行首词}`
// （⇔ 桌面 mcpserver.rs::exec_command_digest 裁断收口同一字形——撤 head:首80字：
//   对 `echo SECRET>>…` 那族等于半还原内容〔全文⛔ 上账＝裁断本意〕；可溯源走 sha256）。
// 为什么这颗要专项：shape-only（`command=str:259`）时 del／伪造／taskkill 三枪在账上
// 认不出谁是谁——命令行是审批卡已向用户全文展示过的那颗串，⛔ 属「⛔ 记原值」纪律管的那族。
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execCommandDigest } from '../../extension/src/apiAudit';

const ROOT = path.resolve(__dirname, '..', '..');
const sha12 = (s: string) => crypto.createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 12);

describe('C8・sys.exec 命令指纹（⇔ 桌面 exec_command_digest·裁断收口形）', () => {
  it('形状逐字：str 按 UTF-8 字节、sha256 前 12、name＝首行首词（**参数不上账**——taskkill 全串 ⛔ 现）', () => {
    const cmd = 'taskkill /F /IM verilog-visualizer.exe';
    const d = execCommandDigest({ command: cmd });
    expect(d, '字符串 command 要出指纹（⛔ 退回形状摘要）').toBeTruthy();
    expect(d).toBe(`command=str:${Buffer.byteLength(cmd, 'utf8')}#sha256:${sha12(cmd)};name:taskkill`);
    expect(d, '参数 ⛔ 上账（裁断本意——首词之外的串不进指纹）').not.toContain('/F');
  });
  it('裁断本意钉：`echo SECRET>>x` 的 SECRET ⛔ 在指纹里（撤 head 的根因——那族等于半还原内容）', () => {
    const d = execCommandDigest({ command: 'echo sk-RT21-SECRET-KEY-9999>>x.txt' })!;
    expect(d.startsWith('command=str:35#sha256:')).toBe(true);
    expect(d.endsWith(';name:echo')).toBe(true);
    expect(d, '密钥本体 ⛔ 上账').not.toContain('sk-RT21');
  });
  it('name 判 ⇔ Rust lines().next().split_whitespace().next()：多行取首行、CRLF 剥 \\r、前导空白折叠', () => {
    expect(execCommandDigest({ command: 'echo a\ntaskkill /F /IM x' }), '多行只取首行').toContain(';name:echo');
    expect(execCommandDigest({ command: 'echo a\r\ndel b' }), 'CRLF 剥 \\r').toContain(';name:echo');
    expect(execCommandDigest({ command: '   dir   x' }), '前导空白折叠').toContain(';name:dir');
    expect(execCommandDigest({ command: '' }), '空串仍是字符串（⇔ 桌面 as_str 同判）').toBe(
      `command=str:0#sha256:${sha12('')};name:`);
  });
  it('中文/emoji：字节数按 UTF-8（str:N——与桌面 cmd.len() 同口径）', () => {
    const cn = '回'.repeat(100);
    expect(execCommandDigest({ command: cn })).toBe(`command=str:300#sha256:${sha12(cn)};name:${cn}`);
    const emoji = '😀'.repeat(90);
    expect(execCommandDigest({ command: emoji })).toBe(`command=str:360#sha256:${sha12(emoji)};name:${emoji}`);
  });
  it('非字符串／缺 command＝null（交回通用 digestOf，⛔ 造一颗空指纹冒充认得出）', () => {
    expect(execCommandDigest({ command: 42 })).toBeNull();
    expect(execCommandDigest({})).toBeNull();
    expect(execCommandDigest(null)).toBeNull();
    expect(execCommandDigest('echo hi')).toBeNull();
  });
  it('接线钉：执行器的账行走这颗专项（⛔ 只在命名册里分支、账行仍写通用形状）＋⛔ head 回潮', () => {
    const reg = fs.readFileSync(path.join(ROOT, 'extension', 'src', 'toolRegistry.ts'), 'utf8');
    expect(reg, '执行器没把 sys.exec 的命令指纹递进账行').toContain('execCommandDigest');
    const audit = fs.readFileSync(path.join(ROOT, 'extension', 'src', 'apiAudit.ts'), 'utf8');
    expect(audit, 'auditToolCall 没给专项 digest 留口（调用方只能被通用 digestOf 焊死）').toContain('p.digest ?? digestOf(p.args)');
    expect(audit, '⛔ head:首80字回潮（裁断收口＝撤 head——回潮＝半还原内容上账）').not.toContain(';head:');
  });
});
