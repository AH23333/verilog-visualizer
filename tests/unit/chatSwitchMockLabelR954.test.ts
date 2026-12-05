import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = process.cwd();
const read = (rel: string) => readFileSync(join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');

describe('R954 英文切换确认不念中文后端名', () => {
  it('ChatPanel 切换成功句的 name 走 backendLabel', () => {
    const chat = read('src/canvas/ChatPanel.tsx');
    expect(chat).toContain("name: backendLabel(id, agent?.rows.find((r) => r.id === id)?.label ?? id)");
    expect(chat).not.toContain("name: agent?.rows.find((r) => r.id === id)?.label ?? id");
  });
});
