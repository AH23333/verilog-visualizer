import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const FILES = [
  'src/app/AgentToolCard.tsx',
  'src/app/Breadcrumbs.tsx',
  'src/app/ExplorerOps.tsx',
  'src/app/Home.tsx',
  'src/app/IdeShell.tsx',
  'src/components/SnapshotDialog.tsx',
  'src/lib/host/approvalClient.ts',
];

describe('R667br 屏显「帽」术语收口', () => {
  it('可见 t() 串不再带「帽」', () => {
    for (const f of FILES) {
      const hits = [...read(f).matchAll(/t\('([^']*帽[^']*)'\)/g)].map((m) => m[1]);
      expect(hits, `${f} 仍有「帽」字面量：${hits.join('；')}`).toEqual([]);
    }
  });

  it('新说人话串在水（截断/上限/清理）', () => {
    expect(read('src/app/AgentToolCard.tsx')).toContain("t('──内容超过 200KB：全文 {n} 字，以下只显示前 {m} 字（防止卡顿）。'");
    expect(read('src/app/Breadcrumbs.tsx')).toContain("t('这层还有更多（已达读取上限）——输入可过滤')");
    expect(read('src/app/ExplorerOps.tsx')).toContain("t('・已达读取上限')");
    expect(read('src/app/ExplorerOps.tsx')).toContain('达到读取上限，数不全');
    expect(read('src/app/Home.tsx')).toContain('这次只读出前 {n} 份（达到读取上限）');
    expect(read('src/app/IdeShell.tsx')).toContain('（上限 {cap}）');
    expect(read('src/app/IdeShell.tsx')).toContain('（达到深度上限）');
    expect(read('src/components/SnapshotDialog.tsx')).toContain('已按保留上限清理');
    expect(read('src/lib/host/approvalClient.ts')).toContain('改动超过预览上限');
  });

  it('en 表同键同译', () => {
    const en = read('src/i18n/en.ts');
    for (const k of [
      '──内容超过 200KB：全文 {n} 字，以下只显示前 {m} 字（防止卡顿）。',
      '这层还有更多（已达读取上限）——输入可过滤',
      '・已达读取上限',
      '有目录条目太多——快开清单里那层只读出前一部分。',
    ]) expect(en, `缺英文键：${k}`).toContain(`'${k}':`);
  });
});
