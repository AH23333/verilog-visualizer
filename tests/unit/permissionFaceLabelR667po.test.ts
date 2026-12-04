import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667po：权限钮可访问名含可见字', () => {
  it('permissionFace 同时喂 aria-label 与可见文本', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8');
    expect(s).toContain('const permissionFace = canChangePermission ? currentPermissionLabel');
    expect(s).toContain('aria-label={`${t(\'当前权限\')} · ${permissionFace}`}');
    expect(s).toContain('{permissionFace}');
  });
});
