/**
 * Agent 地基线·批②第一块：file_edit 工具卡的**逐块 diff 审阅**（AI 主导编辑的事后裁决面）。
 *
 * 数据：事件的 old（改前文）/content（改后文）由 sidecar 的 diff 合成供给；jsdiff 分块
 * （hunksOf 归并）渲染，每块一颗「丢弃这块」，卡头「全部丢弃」。写回一律先**现读盘**
 * （R590：读腿交 `reviewIo`——桌面＝`readAnyText`、扩展壳＝`readSource`，分岔判据住在
 * `src/lib/fileService` 的 `PROVIDER_CAPS`，⛔ 在这颗组件里再判一次壳＝第二套探测）与基准 content
 * 对质——AI 写入之后盘上又被改过 ⇒ 整组停用并说清
 * （⛔ 拿旧 content 盖掉更新的改动）。丢弃成功＝丢弃集合累加；合成永远从**原始事件**
 * (oldText, content) 一次算出（R497 G-1：旧路「合成结果当新基准再 diff」连点第二块＝
 * 序号越界/丢错块）；基准（baselineRef）只服务现文对质。写回走 `writeText`
 * （**写前快照网罩住回退本身**——退错了经「上一版」再退）。
 * 全新文件（old=''）＝「丢弃这份新文件」走 `del` 腿（回收站可退——与资源管理器删除同款）；
 * **这颗壳没有 `del` 腿＝整张脸不出**（R590：扩展壳 `PROVIDER_CAPS.vscode` 不含 `crud`。这一态今天
 * 两臂都进不来——`writeReviewOf` 挡 `old===''`、AIPanel 的 file_edit 臂要 `old` 非空——留这条判据只为
 * 「将来有臂交来 old=''」那一发不演一颗按不动的假钮）。
 *
 * 诚实边界（照 AgentToolCard 的调性）：
 *  · old 不在场（diff 对不上）＝本卡不渲染（AIPanel 的内容卡分支照旧——⛔ 伪造 diff）；
 *  · 「采纳」**不是一个动作**（改动已在盘上）——默认即保留；本卡只提供「丢弃」面；
 *  · 撤销丢弃不在本批（保险＝`writeText` 的快照网＋`del` 腿的回收站）。
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { t } from '../i18n';
import { errorText } from './errorText';
import { reviewIo, type ReviewIo } from './reviewIo';
import { hunksOf, revertHunks, revertAll, assertLiveMatches, reviewShape, type ReviewHunk } from './diffReview';

const hunkHeadStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6, padding: '2px 8px',
  background: 'var(--ide-list-hover)', borderTop: '1px solid var(--ide-border)', flexWrap: 'wrap',
};
const hunkBtnStyle: React.CSSProperties = {
  flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 3, padding: '0 8px', minHeight: 24, fontSize: 11,
  background: 'transparent', color: 'var(--vv-error)', border: '1px solid var(--ide-border-strong)',
  borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit',
};
const lineStyle = (kind: 'add' | 'del'): React.CSSProperties => ({
  padding: '0 8px', fontSize: 11.5, fontFamily: "Consolas, 'Cascadia Mono', monospace",
  whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
  background: kind === 'add' ? 'var(--vv-diff-add-bg)' : 'var(--vv-diff-del-bg)',
  color: kind === 'del' ? 'var(--vv-error)' : 'inherit',
});

/** 单块区：头（kind＋首行＋丢弃钮）＋两色行（old 红/new 绿——与被丢弃后灰显）。
 *  明细行默认**折叠**（R391「默认折」的精神继承者：操作面（丢弃钮）常显不被埋，明细行
 *  由整卡的「展开明细/收起明细」统一开合——⛔ 每块一颗钮＝按钮比内容多）。 */
function HunkView({ idPrefix, hunk, discarded, busy, expanded, onDiscard }: { idPrefix: string; hunk: ReviewHunk; discarded: boolean; busy: boolean; expanded: boolean; onDiscard: () => void }) {
  const oldLines = hunk.oldText.replace(/\n$/, '').split('\n').filter((s) => s !== '' || hunk.oldText.endsWith('\n\n'));
  const newLines = hunk.newText.replace(/\n$/, '').split('\n').filter((s) => s !== '' || hunk.newText.endsWith('\n\n'));
  return (
    <div data-vv-review-hunk={hunk.index} id={`${idPrefix}-${hunk.index}`} style={{ opacity: discarded ? 0.55 : 1 }}>
      <div style={hunkHeadStyle}>
        <span aria-hidden="true" className={'codicon ' + (hunk.kind === 'add' ? 'codicon-add' : hunk.kind === 'del' ? 'codicon-remove' : 'codicon-edit')} style={{ fontSize: 12, flex: 'none' }} />
        <span title={hunk.headLine || t('（空行块）')} style={{ flex: '1 1 auto', minWidth: 0, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {hunk.headLine || t('（空行块）')}
        </span>
        {discarded
          ? <span data-vv-review-discarded style={{ flex: 'none', fontSize: 11, color: 'var(--ide-chrome-muted)' }}>{t('已丢弃')}</span>
          : <button type="button" data-vv-review-discard={hunk.index} aria-disabled={busy || undefined} onClick={() => { if (!busy) onDiscard(); }} aria-label={t('丢弃这块（第 {n} 块）', { n: hunk.index + 1 })} title={t('把这块改回原样（其余块不动）')} style={{ ...hunkBtnStyle, opacity: busy ? 0.55 : 1, cursor: busy ? 'default' : 'pointer' }}>
              <span className="codicon codicon-discard" aria-hidden="true" style={{ fontSize: 12 }} />
              {t('丢弃这块')}
            </button>}
      </div>
      {expanded && oldLines.map((s, i) => <div key={`o${i}`} style={lineStyle('del')}>- {s}</div>)}
      {expanded && newLines.map((s, i) => <div key={`n${i}`} style={lineStyle('add')}>+ {s}</div>)}
    </div>
  );
}

/** 卡本体：分块渲染＋整卡动作行（全部丢弃／全新文件删档）＋卡内错误行（⛔ 静默吞失败）。 */
export default function DiffReviewCard({ path, oldText, content, io }: { path: string; oldText: string; content: string; io?: ReviewIo }) {
  const shape = reviewShape(oldText, content);
  const hunks = useMemo(() => hunksOf(oldText, content), [oldText, content]);
  // R720：块 id 必须每卡唯一——同一条 AI 线程里多张审阅卡并存时，旧的全局
  // `vv-review-hunk-0` 会让各卡的 aria-controls 指向第一张卡的节点。
  const hunkIdPrefix = `vv-review-hunk-${useId().replace(/:/g, '')}`;
  // R590：动手三条腿走 `reviewIo`（判据＝fileService 的 PROVIDER_CAPS，每次现算、⛔ 记档——
  // host.ts 形状 1 同款纪律）。注入仅供测试与未来第三颗壳，生产调用点一律省略这颗参数。
  const ioRef = useRef<ReviewIo | null>(null);
  if (!ioRef.current) ioRef.current = io ?? reviewIo();
  const legs = ioRef.current;
  // 现文基准＝**ref**（⛔ useState 闭包）：盘文经 RPC 先落、React 重渲染后到——连点「丢弃」时
  // 旧闭包会拿上一轮的 baseline 对质新盘文＝误判「又被改过」拒动（r424 [3] 真机实锤）。
  // R497 G-1：baseline 只服务现文对质（assertLiveMatches），**不参与合成**——合成永远从
  // 原始事件的 (oldText, content) 一次算出，序号不随丢弃漂移。baseline 不参与渲染
  // （渲染只看 discarded/note/busy），所以逻辑真值住 ref 永远最新。
  const baselineRef = useRef(content);
  const [discarded, setDiscarded] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  // 明细行折页（R391 的 diffExpanded 精神继承——操作面（丢弃钮）不被埋，默认折的是明细行）
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<number | 'all' | 'file' | null>(null);
  // R695：丢弃成功＝那颗钮随「已丢弃」卸载；失败＝钮还在。收尾按原钮→同卡可用钮→展开钮回焦。
  useEffect(() => {
    if (busy || restoreRef.current === null) return;
    const token = restoreRef.current;
    restoreRef.current = null;
    const raf = requestAnimationFrame(() => {
      const root = rootRef.current;
      if (!root) return;
      const exact = typeof token === 'number'
        ? root.querySelector<HTMLButtonElement>(`[data-vv-review-discard="${token}"]`)
        : token === 'all'
          ? root.querySelector<HTMLButtonElement>('[data-vv-review-discard-all]')
          : root.querySelector<HTMLButtonElement>('[data-vv-review-discard-file]');
      const usable = exact && !exact.disabled && exact.getAttribute('aria-disabled') !== 'true' ? exact : null;
      const target = usable ?? root.querySelector<HTMLButtonElement>('[data-vv-review-discard]:not([disabled]), [data-vv-review-discard-all]:not([disabled]), [data-vv-review-discard-file]:not([disabled]), [data-vv-review-expand]');
      target?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [busy]);

  // 无删档腿的壳（扩展壳⛔ `crud`）遇上「全新文件」这一态＝整张脸不出：宁可不给手，
  // ⛔ 摆一颗点了只会打空（运行期宿主拒单）的钮。今天两臂都进不来（writeReviewOf 挡 old===''、
  // file_edit 臂要 old 非空），这条是「将来有臂交来 old=''」那一发的保险。
  if (shape === 'none' || (shape === 'full' && !legs.del)) return null;

  /** 现文对质→合成→写回（任何一步失败＝卡内错误行，⛔ 静默）。 */
  const applyWrite = async (next: string, after: () => void): Promise<void> => {
    setBusy(true);
    try {
      const live = await legs.read(path);
      const chk = assertLiveMatches(live, baselineRef.current);
      if (!chk.ok) { setNote(t('这份文件在 AI 写入之后又被改过了（盘上 {a} 字节 ⇄ AI 写后 {b} 字节）——逐块丢弃已停用，请先确认现状再动手（不会拿旧内容盖掉更新的改动）。', { a: chk.a, b: chk.b })); return; }
      await legs.write(path, next);
      baselineRef.current = next;
      setNote('');
      after();
    } catch (err) {
      setNote(t('写回失败：{msg}', { msg: errorText(err, 200) }));
    } finally {
      setBusy(false);
    }
  };

  const discardHunk = (idx: number): void => {
    // R497 G-1：合成永远从原始 (oldText, content) 一次算出——旧路「丢一块→合成结果当新基准→
    // 再 diff 重排」连点第二块＝序号越界/丢错块。丢弃集合累加，revertHunks 对原序号合成。
    const nextSet = new Set(discarded);
    nextSet.add(idx);
    const next = revertHunks(oldText, content, nextSet);
    if (next === null) { setNote(t('这块已经拼不回去了（序号越界）——请刷新后再试。')); return; }
    restoreRef.current = idx;
    void applyWrite(next, () => setDiscarded(nextSet));
  };

  const discardAll = (): void => {
    restoreRef.current = 'all';
    void applyWrite(revertAll(oldText), () => setDiscarded(new Set(hunks.map((h) => h.index))));
  };

  const discardNewFile = async (): Promise<void> => {
    // 上面那道渲染闸已保证这颗壳有删档腿；这里再守一次类型（⛔  undefined 也照点＝静默什么都不做）。
    if (!legs.del) return;
    restoreRef.current = 'file';
    setBusy(true);
    try {
      const live = await legs.read(path);
      const chk = assertLiveMatches(live, baselineRef.current);
      if (!chk.ok) { setNote(t('这份文件在 AI 写入之后又被改过了（盘上 {a} 字节 ⇄ AI 写后 {b} 字节）——逐块丢弃已停用，请先确认现状再动手（不会拿旧内容盖掉更新的改动）。', { a: chk.a, b: chk.b })); return; }
      await legs.del(path);
      setNote('');
      setDiscarded(new Set(hunks.map((h) => h.index)));
    } catch (err) {
      setNote(t('删档失败：{msg}', { msg: errorText(err, 200) }));
    } finally {
      setBusy(false);
    }
  };

  const allDone = discarded.size === hunks.length;
  return (
    <div ref={rootRef} data-vv-diff-review aria-busy={busy} style={{ borderTop: '1px solid var(--ide-border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 8px', flexWrap: 'wrap' }}>
        <span style={{ flex: '1 1 auto', fontSize: 11, color: 'var(--ide-chrome-muted)' }}>
          {shape === 'full'
            ? t('全新文件（{n} 块）——默认即保留；要退就整份退。', { n: hunks.length })
            : t('逐块审阅（{n} 块）——默认即保留；「丢弃」只动那块。', { n: hunks.length })}
        </span>
        {shape === 'full'
          ? <button type="button" data-vv-review-discard-file aria-disabled={busy || allDone || undefined} onClick={() => { if (!busy && !allDone) void discardNewFile(); }} title={t('把这份 AI 新建的文件删掉（进回收站——删错了从回收站捞回）')} style={{ ...hunkBtnStyle, opacity: busy || allDone ? 0.55 : 1, cursor: busy || allDone ? 'default' : 'pointer' }}>
              <span className="codicon codicon-trash" aria-hidden="true" style={{ fontSize: 12 }} />
              {t('丢弃这份新文件')}
            </button>
          : <button type="button" data-vv-review-discard-all aria-disabled={busy || allDone || undefined} onClick={() => { if (!busy && !allDone) discardAll(); }} title={t('整份回退到 AI 改之前（全部块丢弃的等价）')} style={{ ...hunkBtnStyle, opacity: busy || allDone ? 0.55 : 1, cursor: busy || allDone ? 'default' : 'pointer' }}>
              <span className="codicon codicon-discard" aria-hidden="true" style={{ fontSize: 12 }} />
              {t('全部丢弃')}
            </button>}
        <button type="button" data-vv-review-expand aria-expanded={expanded}
          aria-controls={expanded ? hunks.map((h) => `${hunkIdPrefix}-${h.index}`).join(' ') : undefined}
          onClick={() => setExpanded((v) => !v)} style={{ ...hunkBtnStyle, color: 'var(--ide-chrome-fg)' }} title={expanded ? t('收起明细行') : t('展开明细行（红绿两色）')}>
          <span aria-hidden="true" className={'codicon ' + (expanded ? 'codicon-chevron-up' : 'codicon-chevron-down')} style={{ fontSize: 12 }} />
          {expanded ? t('收起明细') : t('展开明细')}
        </button>
        {allDone && <span role="status" data-vv-review-all-done style={{ flex: 'none', fontSize: 11, color: 'var(--ide-chrome-muted)' }}>{t('已全部丢弃')}</span>}
      </div>
      {hunks.map((h) => (
        <HunkView key={h.index} idPrefix={hunkIdPrefix} hunk={h} discarded={discarded.has(h.index)} busy={busy} expanded={expanded} onDiscard={() => discardHunk(h.index)} />
      ))}
      {note && <div data-vv-review-note role="alert" style={{ padding: '3px 8px', fontSize: 11.5, color: 'var(--vv-error)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{note}</div>}
    </div>
  );
}
