import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/KeybindingsView.tsx'), 'utf8');

describe('R667jh：快捷键页图标隐藏与锁标记具名', () => {
  it('四颗图标 aria-hidden，锁标记有可读名', () => {
    const s = src();
    for (const name of ['copy', 'edit', 'lock', 'discard']) {
      expect(s).toContain(`codicon-${name}" aria-hidden="true"`);
    }
    expect(s).toContain('data-workbench-keybindings-lock role="img"');
    expect(s).toContain(`aria-label={t('Monaco 内建绑定，不可改')}`);
  });
});
