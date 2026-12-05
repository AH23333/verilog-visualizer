import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R913：快照弹窗长档名横向溢出', () => {
  it('档名 code 可任意断行', () => {
    expect(src).toContain("<code style={{ marginLeft: 6, overflowWrap: 'anywhere' }}>{docName}</code>");
  });
});
