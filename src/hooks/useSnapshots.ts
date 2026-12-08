/**
 * 回退网那张「上一版」脸的共用状态（R297／#195 里"该给桌面补入口"那一档落的第一颗）。
 *
 * 为什么要抽：DocApp 早就有这一套（列版・退回・退完重装载），而**编译画布是第二张需要它的脸**——
 * `fs.writeTextFile`（agent 改 `.v` 的那条路）本来就在 `.vv/snapshots/` 里留了上一版，R294 还让它
 * 在回包里说出第几版，可两张脸上只有一颗按钮：`.djs` 画布的「上一版」。**网罩住了、人按不到**＝
 * R289 那句「程序知道 ⇄ 用户用得着」的中间那半，在源码那一侧一直没接上。
 *
 * 两页各自交出的是：退完干什么（doc＝请宿主重推一份 init・编译画布＝把那份源码重新编译一遍）、
 * "这一页还没落到盘上"那句话（两页的成因不同，⛔ 共用一句谎）、以及**退回前要先掐掉的东西**
 * （doc 那颗是 R295 那发还没推出去的自动保存）。⚠ 顺序纪律在 `beforeRestore` 这一格：钩子先同步调它、
 * 再发退回那一枪——把"取消"写在调用方而把"发枪"写在钩子里，顺序⛔ 由两页各自保证一次。
 */
import { useCallback, useRef, useState } from 'react';
import { getHost } from '../lib/host/host';
import type { SnapshotList } from '../lib/host/host';
import { errorText } from '../app/errorText';

export interface SnapshotDock {
  open: boolean;
  data: SnapshotList | null;
  err: string | null;
  busy: boolean;
  /** 正在退的那一版号（null＝没在退）；只用来给那一行摆"进行中"，⛔ 当成功凭据。 */
  busySeq: number | null;
  openDialog: () => void;
  close: () => void;
  restore: (seq: number) => void;
  /** R1019：重新拉清单（读盘失败/退回失败后的原地重试；⛔ 让用户关框再重开）。 */
  reload: () => void;
}

export interface SnapshotDockOpts {
  /** 退完这一枪之后干什么（两页不同：交回的什么都⛔ 看，只等它落定＝清单在那之后重拉一次） */
  onRestored: () => unknown;
  /** 这一页还没落到盘上时那句实话（⛔ 用两页共用的一句） */
  notOnDisk: string;
  /** 发退回那一枪**之前**同步跑（doc 那颗＝掐掉 debounce 里那发未推的自动保存，R295／#194） */
  beforeRestore?: () => void;
}

/** 回退网的只读列版（宿主那句 total／truncated 由调用方那张脸念，⛔ 在这里算颗数）。 */
export function useSnapshots(path: () => string | undefined, opts: SnapshotDockOpts): SnapshotDock {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SnapshotList | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busySeq, setBusySeq] = useState<number | null>(null);
  const cfg = useRef(opts);
  cfg.current = opts;
  /** UI-116：退回忙态属于文档会话，不随对话框关闭/重开清零；同一文档只允许一发在途。 */
  const restoreInFlight = useRef(false);

  const pull = useCallback((name: string) => {
    return getHost().then((h) => h.listSnapshots(name)).then(setData).catch((e) => setErr(errorText(e, 200)));
  }, []);

  const reload = useCallback(() => {
    const name = path();
    if (!name) { setData(null); setErr(cfg.current.notOnDisk); setBusy(false); return; }
    setData(null); setErr(null); setBusy(true);
    pull(name).finally(() => setBusy(false));
  }, [path, pull]);

  const openDialog = useCallback(() => {
    setOpen(true);
    if (!restoreInFlight.current) setBusySeq(null);   // 在途退回不因重开对话框而解锁
    reload();
  }, [reload]);

  const restore = useCallback((seq: number) => {
    const name = path();
    if (!name || restoreInFlight.current) return;
    restoreInFlight.current = true;
    try {
      cfg.current.beforeRestore?.();          // ⚠ 必须先于那一枪（R295 那颗竞态就卡在"发出去的那发旧正文"上）
    } catch (e) {
      // 退回前置失败＝这一枪没发；忙态必须释放，否则本会话永远退不回。
      restoreInFlight.current = false;
      setErr(errorText(e, 200));
      return;
    }
    setBusySeq(seq); setErr(null);
    getHost().then((h) => h.restoreSnapshot(name, seq))
      .then(() => cfg.current.onRestored())
      .then(() => pull(name))
      .catch((e) => setErr(errorText(e, 200)))
      .finally(() => { restoreInFlight.current = false; setBusySeq(null); });
  }, [path, pull]);

  const close = useCallback(() => setOpen(false), []);
  return { open, data, err, busy, busySeq, openDialog, close, restore, reload };
}
