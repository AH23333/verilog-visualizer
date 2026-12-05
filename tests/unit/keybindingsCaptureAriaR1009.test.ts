/**
 * R1009：改绑捕获态的提示/冲突错误是动态文本——无 live region 时读屏用户
 * 听不到「按新键位」和「与…冲突」，只能看到焦点还停在铅笔上。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const view = readFileSync(join(__dirname, '..', '..', 'src/app/KeybindingsView.tsx'), 'utf8')
  .replace(/\r\n/g, '\n');

describe('R1009：改绑捕获态 live region', () => {
  it('捕获格常驻 status，出错升 assertive，整段原子播报', () => {
    expect(view).toContain('data-workbench-keybindings-capture');
    expect(view).toContain('role="status" aria-live={captureErr ? \'assertive\' : \'polite\'} aria-atomic="true"');
  });
});
