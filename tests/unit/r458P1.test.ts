/**
 * R458：`docs/zcode-found/` 问题清单里已落地修复的结构钉。
 *
 * 真行为格在 Rust 侧（cargo test）与组件单测各归其主；本档只钉「修法不许回潮」，
 * 因为这几颗都是「一行改动就能让老 bug 完整复活」的典型。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

describe('Rust N2/N3/N4（zcode-found 02）', () => {
  it('N2：现场块截断按字符边界回退，⛔ 再按字节切片', () => {
    const a = read('src-tauri/src/agent.rs');
    const i = a.indexOf('pub(crate) fn format_context_block');
    const body = a.slice(i, i + 5200);
    expect(body, '字符边界回退不在了＝CJK agentRun 又回 HOST_PANIC').toContain('while !block.is_char_boundary(end)');
    expect(body).toContain('&block[..end]');
    expect(body, '旧的按帽直切回来了').not.toContain('&block[..CONTEXT_BLOCK_CAP]');
    expect(a, 'CJK 真判据单测被摘了').toContain('fn context_block_cjk_cap_never_slices_mid_codepoint');
  });

  it('N3：快照族五处第二写原语都挂了链接逃逸闸', () => {
    const p = read('src-tauri/src/protocol.rs');
    // doc 通道的 root 是局部 PathBuf（取 &root），其余四颗函数签名本来就是 root: &Path。
    expect(p, 'doc 自动保存漏闸＝工程内 junction 可写出根').toContain('refuse_link_escape(&root, &path, "doc:edit"');
    const labels = ['"newDoc"', '"saveExportFile"', '"copyToSandbox"', '"importLegacyData"'];
    for (const label of labels) {
      expect(p, `${label} 那一处漏闸＝工程内 junction 可写出根`).toContain(`refuse_link_escape(root, &path, ${label}`);
    }
    expect(p, 'doc 通道拒写要沿 editRefused 说出口并留账').toContain('"reason": "linkEscape"');
    expect(p, 'doc 通道拒写要落一行账').toContain('crate::gates::verdict_for("BAD_REQUEST")');
  });

  it('N4：agent stderr 在 stdout 循环之前起抽干线程', () => {
    const a = read('src-tauri/src/agent.rs');
    const i = a.indexOf('let err_thread = stderr.map(');
    expect(i, '双读线程不在了＝stderr 写满时父子互等').toBeGreaterThan(0);
    const after = a.slice(i, i + 4200); // R533 调窗：stdout 读循环加 NDJSON 三臂（帧帽/BOM/lossy）后 handle.join() 出旧 2600 窗——窗随刀调（M12 segOf 同例），钉的序不变
    expect(after, '线程要在 stdout 读循环之前起').toMatch(/err_thread[\s\S]{0,600}if let Some\(out\) = stdout/);
    expect(after, '要 join 拿结果而不是读到底再串行读').toContain('handle.join()');
    expect(after, '旧形串行 read_to_string(stderr) 回来了').not.toContain('if let Some(mut err) = stderr');
  });
});

describe('前端三条 P1（zcode-found 01）', () => {
  it('新建电路文档：成功路径也要复位 busy', () => {
    const h = read('src/app/Home.tsx');
    const i = h.indexOf('const createDoc = async () =>');
    const body = h.slice(i, i + 700);
    expect(body, '旧形只在 catch 复位，成功一次后三颗按钮永久 disabled').toContain('finally { setBusy(false); }');
    expect(body, 'catch 里不该再单独复位（重复形状易漂）').not.toContain('catch (e) { setErr(why(e)); setBusy(false); }');
  });

  it('终端 drain：切会话后旧回包不得写进新屏', () => {
    const t = read('src/app/TerminalPanel.tsx');
    expect(t, 'await 之后要同时查 disposed 与会话 id').toContain('if (disposed || idRef.current !== id) return;');
  });

  it('符号索引：build 失败要清 inflight，快开单目录失败要跳过而不毒化整条走树', () => {
    const s = read('src/app/projectSymbols.ts');
    expect(s, 'inflight 停在 rejected promise＝Ctrl+T/# 永远盘点中').toContain('.catch((e) => {');
    expect(s).toContain('inflight = null;');
    const q = read('src/app/quickOpen.ts');
    expect(q, '单目录拒单不该 reject 整条 Promise.all').toContain('listChildren(dir).catch(() => null)');
    expect(q, '失败那一支要跳过').toContain('if (!r) continue;');
  });
});
