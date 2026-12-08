import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R667pd：首页开窗在途闸', () => {
  const src = read('src/app/Home.tsx');

  it('三颗开窗入口共用 openBusy，连点只认第一颗', () => {
    expect(src).toContain('const [openBusy, setOpenBusy] = useState(false);');
    expect(src).toContain('if (openBusy) return;');
    expect(src).toContain('data-home-open-folder aria-disabled={openBusy || undefined}');
    expect(src).toContain('data-home-reopen-root aria-disabled={openBusy || undefined}');
    expect(src).toContain('data-home-recent-item aria-disabled={openBusy || undefined}');
    expect(src).toContain('aria-busy={busy || initBusy || exampleBusy !== null || revealDirBusy || openBusy}');
    expect(src).toContain('{openBusy ? t(\'正在打开…\') : t(\'打开工程文件夹…\')}');
  });

  it('成功/失败都走既有回执，finally 放闸', () => {
    const i = src.indexOf('const openProject = async');
    const block = src.slice(i, i + 320);
    expect(block).toContain('reportOpen(await openProjectWindow(root))');
    expect(block).toContain('reportOpenFailure(e)');
    expect(block).toContain('finally { setOpenBusy(false); }');
  });

  it('英文键在场', () => {
    expect(read('src/i18n/en.ts')).toContain("'正在打开…': 'Opening…',");
  });
});
