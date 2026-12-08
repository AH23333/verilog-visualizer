//! 集成终端宿主侧（P5-7——父会话拍板 (b)：手搓 ConPTY over windows-sys，**零新 crate**）。
//!
//! 纪律（父会话四点批准＋四点补充，逐条落位）：
//! - **默认关**：`verilogViz.terminal.enabled`（`raw_vv_setting` 现读，JSONC 容忍同一颗主人）；
//!   关着＝开会话拒 `ALLOW_CLOSED`（fail-closed，sys.exec 的 T3 同族）。close 永远不受闸（关不掉的门才是真风险）。
//! - **字节透传**：读写都是**原始字节流**——⛔ UTF-8 假设（中文 Windows 的 GBK 输出在解码层被咬过＝
//!   前端 mvn 那口锅）。上 JSON 走 base64；编码归前端（它拿 xterm.js 吃字节）。
//! - **背压**：输出环形帽 `TERM_BUF_CAP`；满了＝**丢最旧＋base 前进**——读者要老段 ⇒ 回包里 `lost` 段
//!   如实说「这段丢过」（⛔ 静默丢、⛔ 无限增长＝高频流拖死整个进程的那条路）。
//! - **帽**：会话数 `TERM_SESSION_CAP`＝8；单次写入 `TERM_WRITE_CAP`＝64KB；缓冲 256KB。
//! - **收尾序**：杀进程**在先**、`ClosePseudoConsole` **在后**（反了留尸）；Job Object（KILL_ON_JOB_CLOSE）
//!   兜底整树（`process.rs` 一颗主人，⛔ 抄第二份）；换根/关窗＝`close_all`。
//! - **审计三维**：开/写/关都记账，ref 位＝`term#<id>`（「哪次会话干的」追得到）；写入只记字节数
//!   （内容是用户 shell 的私密通道——审计记「多少」，⛔ 记「什么」）。
//! - 事件面：新数据经 `vvh-message` 推 `{vvh:"push", op:"term-data", id, seq, suppressed}`（只发**信号**，字节本体
//!   走 read 的 seq 游标补拉——断线重连补不到就老实交 `lost`）。**信号有界**（指挥定案②）：每会话 50ms 窗
//!   至多一颗真发，窗内合并进 `suppressed` 如实上报（⛔ 静默丢——旧形 emit 无界＝洪水 8 万+ 颗/场把宿主
//!   拖死，list RPC 20007ms 真机实证）；**数据本体零丢**（环形帽＋seq 洞那条链不变）。
//! - ⛔ interrupt 语义差照实说（指挥定案①：接受杀子树，但**不许装成 Ctrl+C**）：本机 ConPTY 不投递控制台
//!   控制事件（六连实证见 `interrupt_foreground_tree` 档注）——这是**平台限制，⛔ 设计取舍**。interrupt
//!   ＝杀前台子树（被杀者**无清理窗**）；键还是 Ctrl+C，但界面文案必须说「已终止前台进程」、⛔「已发送
//!   中断」（面板那句话归前端线改；本档管宿主侧——应答机读键 `interrupted` 的真语义＝「前台进程树已
//!   终止」，审计与档注照此念）。将来有真信号路再改回。
//! - ⛔ 平台诚实：非 Windows＝UNSUPPORTED 如实拒（这具壳是 Windows-first 桌面；⛔ 假装有终端）。

use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

use crate::protocol::errf;

/// 会话数帽（一颗 UI 病能起一屏 shell——帽住）。
pub const TERM_SESSION_CAP: usize = 8;
/// 单次写入帽（64KB——剪贴板倒一颗巨型 blob 也先拦在闸外）。
pub const TERM_WRITE_CAP: usize = 64 * 1024;
/// 每会话输出环形帽（256KB——滚动回看的上限；满了丢最旧留 seq 洞）。
pub const TERM_BUF_CAP: usize = 256 * 1024;
/// 读线程一次 ReadFile 的块（8KB——高频流下系统调用与拷贝的折中）。
const TERM_READ_CHUNK: usize = 8 * 1024;

/// AppHandle 全局锚（读线程推事件用——桌面单窗壳一进程一颗）。main.rs setup 时挂上；
/// 缺席＝台架/无头（环形缓冲照转，只没事件推——判据读环不读推）。
static APP_HANDLE: OnceLock<tauri::AppHandle> = OnceLock::new();
pub fn attach_app_handle(app: &tauri::AppHandle) {
    let _ = APP_HANDLE.set(app.clone());
}

// ────────────────────────────── 环形缓冲（seq 游标） ──────────────────────────────

/// 输出环形缓冲：`base`＝buf[0] 那颗字节的流位置；`next`＝base＋len。满＝丢最旧＋base 前进（seq 洞）。
struct Ring {
    buf: std::collections::VecDeque<u8>,
    base: u64,
    cap: usize,
}
impl Ring {
    fn new(cap: usize) -> Self {
        Self {
            buf: std::collections::VecDeque::new(),
            base: 0,
            cap,
        }
    }
    fn next_seq(&self) -> u64 {
        self.base + self.buf.len() as u64
    }
    fn append(&mut self, bytes: &[u8]) {
        let b = if bytes.len() > self.cap {
            &bytes[bytes.len() - self.cap..]
        } else {
            bytes
        }; // 单次巨写＝留尾
        let over = (self.buf.len() + b.len()).saturating_sub(self.cap);
        for _ in 0..over {
            self.buf.pop_front();
        }
        self.base += over as u64;
        self.buf.extend(b.iter().copied());
    }
    /// 从 `since` 补拉。交回（字节, 实交起点, lost 段）——`since` 老过 base ⇒ lost 段如实（丢过）；
    /// `since` 新过 next（客户端活在将来）⇒ 折回 next（空数据，⛔ 装没这回事）。
    fn read_from(&self, since: u64) -> (Vec<u8>, u64, Option<(u64, u64)>) {
        let next = self.next_seq();
        let since = since.min(next);
        let lost = if since < self.base {
            Some((since, self.base))
        } else {
            None
        };
        let from = since.max(self.base);
        let data: Vec<u8> = self
            .buf
            .iter()
            .skip((from - self.base) as usize)
            .copied()
            .collect();
        (data, from, lost)
    }
}

// ────────────────────────────── 会话名册 ──────────────────────────────

pub(crate) struct TermSession {
    pub id: u64,
    pub pid: u32,
    /// 归属凭证（RT-32②）：open 时随机的 16hex——read/write/resize/close/interrupt 全要它。
    /// id 只是名字（顺序发），token 才是「这颗会话归谁」——页内没见证 open 回包的 JS 按序号直读
    /// 别人会话的回显（口令/令牌都在滚动里）那条链死在凭证上。token 永⛔ 进账/日志/事件。
    token: String,
    cols: Mutex<u16>,
    rows: Mutex<u16>,
    ring: Mutex<Ring>,
    exit_code: Mutex<Option<i32>>,
    closed: std::sync::atomic::AtomicBool,
    #[cfg(windows)]
    emit: Mutex<TermEmit>, // 事件推节流态（指挥定案②——每会话每窗至多一颗真发）
    #[cfg(windows)]
    inner: Mutex<Option<WinTerm>>, // 关的时候 take（取过＝已关＝幂等）
    #[cfg(windows)]
    _job: Option<crate::process::JobGuard>,
}

/// 凭证发生器（RT-32②）：8 字节真随机折 16hex。Windows＝BCrypt（audit.rs 同款 FFI 家族）；
/// posix＝/dev/urandom。随机源缺席＝open 当场 HANDLER_ERROR（fail-closed，⛔ 降级成可猜的）。
fn new_token() -> Result<String, String> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Security::Cryptography::{
            BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
        };
        let mut buf = [0u8; 8];
        let st = unsafe {
            BCryptGenRandom(
                std::ptr::null_mut(),
                buf.as_mut_ptr(),
                8,
                BCRYPT_USE_SYSTEM_PREFERRED_RNG,
            )
        };
        if st != 0 {
            return Err(crate::protocol::errf(
                "HANDLER_ERROR",
                "终端会话凭证的随机源不在",
            ));
        }
        Ok(buf.iter().map(|b| format!("{b:02x}")).collect())
    }
    #[cfg(not(windows))]
    {
        let b = std::fs::read("/dev/urandom")
            .map_err(|e| crate::protocol::errf("HANDLER_ERROR", format!("随机源不在: {e}")))?;
        if b.len() < 8 {
            return Err(crate::protocol::errf(
                "HANDLER_ERROR",
                "随机源读不满 8 字节",
            ));
        }
        Ok(b[..8].iter().map(|x| format!("{x:02x}")).collect())
    }
}

/// 事件推节流窗（指挥定案②：emit 无界队列＝输出洪流拖死宿主的真风险——真机实证 list RPC 20007ms、
/// term-data ≥8 万颗/场）。每会话每窗至多一颗真发；窗内新数据只记 pending＋suppressed，补发线程收尾。
#[cfg(windows)]
const TERM_EMIT_MIN_INTERVAL: std::time::Duration = std::time::Duration::from_millis(50);

/// 单会话事件推节流态（②）：last＝上一颗真发时刻（None＝还没发过＝第一颗必发）；
/// pending＝窗内被压着的最新 seq；suppressed＝自上一颗真发以来合并掉的信号颗数（随下一颗
/// 真发如实上交——前端能念「这段合并了 N 颗通知」）；flushing＝补发线程在跑（每会话每窗至多一颗）。
#[cfg(windows)]
struct TermEmit {
    last: Option<std::time::Instant>,
    pending: Option<u64>,
    suppressed: u64,
    flushing: bool,
    emitted: u64,   // 真发累计（宿主侧权威尺——页重置擦不掉；list 随会话上报）
    sup_total: u64, // 合并累计（同上——节流真在干活的铁证位）
}

#[cfg(windows)]
struct WinTerm {
    hpcon: isize,     // HPCON（*mut c_void 保 Send 的口袋形——用的时候 cast 回去）
    process_h: isize, // 子进程 HANDLE
    stdin_w: isize,   // 写入端（我→PTY）
    stdout_r: isize,  // 读出端（PTY→我；读线程持——关的时候关它＝读线程出阻塞）
}
#[cfg(windows)]
unsafe impl Send for WinTerm {}
#[cfg(windows)]
unsafe impl Sync for WinTerm {}

fn sessions() -> &'static Mutex<HashMap<u64, std::sync::Arc<TermSession>>> {
    static S: OnceLock<Mutex<HashMap<u64, std::sync::Arc<TermSession>>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(HashMap::new()))
}
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

/// 有序收尾（幂等）：① TerminateProcess（杀树）→ ② ClosePseudoConsole（⛔ 反序＝留尸）→ ③ 关两管
/// （读线程出阻塞自己落）。换根/关窗/主动 close 同一颗。
fn session_shutdown(s: &TermSession) {
    if s.closed.swap(true, Ordering::SeqCst) {
        return;
    }
    #[cfg(windows)]
    if let Some(w) = s.inner.lock().unwrap().take() {
        unsafe {
            windows_sys::Win32::System::Threading::TerminateProcess(w.process_h as _, 1);
            windows_sys::Win32::System::Console::ClosePseudoConsole(w.hpcon as _);
            windows_sys::Win32::Foundation::CloseHandle(w.stdin_w as _);
            windows_sys::Win32::Foundation::CloseHandle(w.stdout_r as _);
            windows_sys::Win32::Foundation::CloseHandle(w.process_h as _);
        }
    }
}

/// 换根/关窗的整册收口（main.rs 两颗钩子吃这颗）。
pub fn close_all() {
    let all: Vec<std::sync::Arc<TermSession>> =
        sessions().lock().unwrap().values().cloned().collect();
    for s in all {
        session_shutdown(&s);
    }
    sessions().lock().unwrap().clear();
}

// ────────────────────────────── ConPTY 起（Windows） ──────────────────────────────

#[cfg(windows)]
fn spawn_conpty(root: &Path, cols: u16, rows: u16, id: u64) -> Result<TermSession, String> {
    use windows_sys::Win32::Foundation::{CloseHandle, FALSE, HANDLE, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Console::{CreatePseudoConsole, COORD, HPCON};
    use windows_sys::Win32::System::Pipes::CreatePipe;
    use windows_sys::Win32::System::Threading::*;
    unsafe {
        // 两对匿名管：in（我写 w→PTY 读 r）＋ out（PTY 写 w→我读 r）。
        let (mut in_r, mut in_w): (HANDLE, HANDLE) = (std::ptr::null_mut(), std::ptr::null_mut());
        if CreatePipe(&mut in_r, &mut in_w, std::ptr::null_mut(), 0) == 0 {
            return Err(errf("HANDLER_ERROR", "term：in 管 CreatePipe 失败"));
        }
        let (mut out_r, mut out_w): (HANDLE, HANDLE) = (std::ptr::null_mut(), std::ptr::null_mut());
        if CreatePipe(&mut out_r, &mut out_w, std::ptr::null_mut(), 0) == 0 {
            CloseHandle(in_r);
            CloseHandle(in_w);
            return Err(errf("HANDLER_ERROR", "term：out 管 CreatePipe 失败"));
        }
        let mut hpc: HPCON = 0; // windows-sys 0.61：HPCON＝isize（⛔ *mut——HANDLE 才是）
                                // flags＝WIN32_INPUT_MODE（4）：输入走 VT 序列（xterm.js 那侧的母语）；INHERIT_CURSOR ⛔ 挂
                                //（那是「宿主自己是字符程序」的支——我们是 GUI 壳，且它的 Close 时序有已知的死锁坑）。
        let hr = CreatePseudoConsole(
            COORD {
                X: cols as i16,
                Y: rows as i16,
            },
            in_r,
            out_w,
            4,
            &mut hpc,
        );
        // 交给控制台的那两端，我这份照关（MSDN 样例同款——⛔ 留双份＝句柄漏）。
        CloseHandle(in_r);
        CloseHandle(out_w);
        if hr != 0 {
            CloseHandle(in_w);
            CloseHandle(out_r);
            return Err(errf(
                "HANDLER_ERROR",
                format!("term：CreatePseudoConsole 失败（HRESULT {hr:#x}）——这扇窗开不了，如实拒"),
            ));
        }
        // 属性表算盘（两拍：先问尺寸再装）。
        let mut si: STARTUPINFOEXW = std::mem::zeroed();
        si.StartupInfo.cb = std::mem::size_of::<STARTUPINFOEXW>() as u32;
        // ⚠ 真机实证（2026-11-07，wezterm 同一行注释）：⛔ 只挂 PTY 属性⛔ 管标准柄——父进程带控制台时
        // 子进程的标准柄照继承父的（cmd 的横幅/提示符写进我们的 stdout、in 管里一颗字节都没有——四格旗标
        // 变体矩阵全灭同一脸）。必须 STARTF_USESTDHANDLES＋三柄全 INVALID_HANDLE_VALUE＝子进程 stdio
        // 无处可去 ⇒ 落进 PTY。
        si.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
        si.StartupInfo.hStdInput = INVALID_HANDLE_VALUE;
        si.StartupInfo.hStdOutput = INVALID_HANDLE_VALUE;
        si.StartupInfo.hStdError = INVALID_HANDLE_VALUE;
        let mut attr_len = 0usize;
        let _ = InitializeProcThreadAttributeList(std::ptr::null_mut(), 1, 0, &mut attr_len);
        let mut attr_buf = vec![0u8; attr_len];
        si.lpAttributeList = attr_buf.as_mut_ptr() as LPPROC_THREAD_ATTRIBUTE_LIST;
        let cleanup_console = |hpc: HPCON, in_w: HANDLE, out_r: HANDLE| {
            windows_sys::Win32::System::Console::ClosePseudoConsole(hpc);
            CloseHandle(in_w);
            CloseHandle(out_r);
        };
        if InitializeProcThreadAttributeList(si.lpAttributeList, 1, 0, &mut attr_len) == 0 {
            cleanup_console(hpc, in_w, out_r);
            return Err(errf("HANDLER_ERROR", "term：属性表初始化失败"));
        }
        if UpdateProcThreadAttribute(
            si.lpAttributeList,
            0,
            PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
            hpc as *mut core::ffi::c_void,
            std::mem::size_of::<HPCON>(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        ) == 0
        {
            DeleteProcThreadAttributeList(si.lpAttributeList);
            cleanup_console(hpc, in_w, out_r);
            return Err(errf("HANDLER_ERROR", "term：挂 PSEUDOCONSOLE 属性失败"));
        }
        // cmd 来路：%COMSPEC% 优先、缺省 cmd.exe（⛔ 手拼 System32 绝对径——64 位重定向那族）。
        let comspec = std::env::var("COMSPEC").unwrap_or_else(|_| "cmd.exe".to_string());
        let mut cmdline: Vec<u16> = comspec.encode_utf16().chain(std::iter::once(0)).collect();
        let cwd: Vec<u16> = root
            .to_string_lossy()
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
        let ok = CreateProcessW(
            std::ptr::null(),
            cmdline.as_mut_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            FALSE,
            EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT,
            std::ptr::null(),
            cwd.as_ptr(),
            &si.StartupInfo,
            &mut pi,
        );
        DeleteProcThreadAttributeList(si.lpAttributeList);
        if ok == 0 {
            cleanup_console(hpc, in_w, out_r);
            return Err(errf(
                "HANDLER_ERROR",
                format!(
                    "term：CreateProcessW 失败（{}）",
                    std::io::Error::last_os_error()
                ),
            ));
        }
        CloseHandle(pi.hThread);
        let pid = pi.dwProcessId;

        // Job Object 整树兜底（process.rs 一颗主人）；挂不上＝降保险丝照实记，⛔ 为保险丝否掉会话。
        // ⚠ OpenProcess 开的这颗探测柄挂完就关（挂上＝Job 握着引用，柄多余——漏它＝每会话一颗句柄，
        // 生死证③的 50 轮开合就是这么抓到它的）。
        let job = match open_process_for_job(pid) {
            Ok(h) => match crate::process::assign_handle_kill_on_close_job(h) {
                Ok(j) => {
                    CloseHandle(h);
                    Some(j)
                }
                Err(e) => {
                    eprintln!("[vv-term] Job 挂不上（保险丝缺，收尾序仍在）：{e}");
                    CloseHandle(h);
                    None
                }
            },
            Err(e) => {
                eprintln!("[vv-term] OpenProcess 挂 Job 失败（保险丝缺）：{e}");
                None
            }
        };

        let session = TermSession {
            id,
            pid,
            token: new_token()?,
            cols: Mutex::new(cols),
            rows: Mutex::new(rows),
            ring: Mutex::new(Ring::new(TERM_BUF_CAP)),
            exit_code: Mutex::new(None),
            closed: std::sync::atomic::AtomicBool::new(false),
            emit: Mutex::new(TermEmit {
                last: None,
                pending: None,
                suppressed: 0,
                flushing: false,
                emitted: 0,
                sup_total: 0,
            }),
            inner: Mutex::new(Some(WinTerm {
                hpcon: hpc as isize,
                process_h: pi.hProcess as isize,
                stdin_w: in_w as isize,
                stdout_r: out_r as isize,
            })),
            _job: job,
        };
        Ok(session)
    }
}

#[cfg(windows)]
fn open_process_for_job(pid: u32) -> Result<windows_sys::Win32::Foundation::HANDLE, String> {
    unsafe {
        let h = windows_sys::Win32::System::Threading::OpenProcess(
            windows_sys::Win32::System::Threading::PROCESS_SET_QUOTA
                | windows_sys::Win32::System::Threading::PROCESS_TERMINATE,
            0,
            pid,
        );
        if h.is_null() {
            Err("OpenProcess 空句柄".to_string())
        } else {
            Ok(h)
        }
    }
}

// ────────────────────────────── 读线程＋事件推 ──────────────────────────────

#[cfg(windows)]
fn spawn_reader(s: &std::sync::Arc<TermSession>) {
    use windows_sys::Win32::Storage::FileSystem::ReadFile;
    let s2 = s.clone();
    std::thread::spawn(move || {
        let h = {
            let g = s2.inner.lock().unwrap();
            g.as_ref().map(|w| w.stdout_r).unwrap_or(0)
        };
        if h == 0 {
            return;
        }
        let mut chunk = vec![0u8; TERM_READ_CHUNK];
        loop {
            let mut got = 0u32;
            let ok = unsafe {
                ReadFile(
                    h as _,
                    chunk.as_mut_ptr(),
                    chunk.len() as u32,
                    &mut got,
                    std::ptr::null_mut(),
                )
            };
            if ok == 0 || got == 0 {
                break;
            } // EOF/BROKEN_PIPE＝对端死了（杀进程＋ClosePseudoConsole 后必到）
            {
                let mut ring = s2.ring.lock().unwrap();
                ring.append(&chunk[..got as usize]);
            }
            let seq = s2.ring.lock().unwrap().next_seq();
            push_term_data(&s2, seq);
        }
    });
}

/// 事件推（指挥定案②——有界＋显式标记，⛔ 静默丢）：每会话每 `TERM_EMIT_MIN_INTERVAL` 至多真发一颗；
/// 窗内新数据合并成 pending，下一颗真发（当场或补发线程收尾——尾段一颗不缺）带 `suppressed`＝被合并
/// 的信号颗数。**数据本体零丢**：字节走环形（满了丢最旧＋seq 洞，read 回包 lost 段照实），事件从来
/// 只是「有数据」的信号，前端按 seq 游标补拉一颗字节不缺。旧形无界：每 ReadFile 一颗，洪水 ≥8 万颗/场
/// 把宿主拖死（list RPC 20007ms＝指挥定案②的真机红）。
#[cfg(windows)]
fn push_term_data(s: &std::sync::Arc<TermSession>, seq: u64) {
    let Some(app) = APP_HANDLE.get() else {
        return;
    };
    let mut em = s.emit.lock().unwrap();
    let due = em
        .last
        .map(|t| t.elapsed() >= TERM_EMIT_MIN_INTERVAL)
        .unwrap_or(true);
    if due {
        let sup = std::mem::take(&mut em.suppressed);
        em.last = Some(std::time::Instant::now());
        em.pending = None; // 压着的旧 seq 被这颗更新的盖掉（游标单调，旧信号无意义）
        em.emitted += 1;
        drop(em);
        let _ = tauri::Emitter::emit(
            app,
            "vvh-message",
            json!({ "vvh": "push", "op": "term-data", "id": s.id, "seq": seq, "suppressed": sup }),
        );
        return;
    }
    em.pending = Some(seq);
    em.suppressed += 1;
    em.sup_total += 1;
    if em.flushing {
        return;
    } // 补发线程已在跑——它会带走最新 pending
    em.flushing = true;
    let wait =
        TERM_EMIT_MIN_INTERVAL.saturating_sub(em.last.map(|t| t.elapsed()).unwrap_or_default());
    let s2 = std::sync::Arc::clone(s);
    drop(em);
    std::thread::spawn(move || {
        std::thread::sleep(wait);
        let mut em = s2.emit.lock().unwrap();
        em.flushing = false;
        let Some(p) = em.pending.take() else {
            return;
        }; // 已被当场那颗盖掉＝没欠账
        let sup = std::mem::take(&mut em.suppressed);
        em.last = Some(std::time::Instant::now());
        em.emitted += 1;
        drop(em);
        if let Some(app) = APP_HANDLE.get() {
            let _ = tauri::Emitter::emit(
                app,
                "vvh-message",
                json!({ "vvh": "push", "op": "term-data", "id": s2.id, "seq": p, "suppressed": sup }),
            );
        }
    });
}

// ────────────────────────────── RPC 面（deskLocal 一颗臂：termControl） ──────────────────────────────

/// 闸：`verilogViz.terminal.enabled` 现读（关着＝开新会话拒 ALLOW_CLOSED；已开的关/读/写照旧——
/// 关不掉的门才是真风险，fail-closed 只管「开」）。
fn terminal_enabled(root: &Path) -> bool {
    crate::protocol::raw_vv_setting(root, "terminal.enabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
}

const TERMINAL_SETTING: &str = "terminal.enabled";

fn terminal_setting_values(table: &serde_json::Map<String, Value>) -> [Option<&Value>; 4] {
    let vv = table.get("verilogViz").and_then(Value::as_object);
    [
        table.get(TERMINAL_SETTING),
        table.get("verilogViz.terminal.enabled"),
        vv.and_then(|v| v.get(TERMINAL_SETTING)),
        vv.and_then(|v| v.get("terminal"))
            .and_then(Value::as_object)
            .and_then(|v| v.get("enabled")),
    ]
}

fn terminal_setting_value(table: &serde_json::Map<String, Value>) -> Option<&Value> {
    terminal_setting_values(table).into_iter().flatten().next()
}

fn parse_terminal_settings(src: &str) -> Result<Value, String> {
    serde_json::from_str(&crate::protocol::strip_jsonc(
        src.trim_start_matches('\u{feff}'),
    ))
    .map_err(|e| {
        errf(
            "VALUE_REJECTED",
            format!("工程 .vscode/settings.json 不是合法 JSONC：{e}"),
        )
    })
}

fn enable_terminal(root: &Path, args: &Value) -> Result<Value, String> {
    if !root.is_absolute() || !root.is_dir() {
        return Err(errf(
            "BAD_REQUEST",
            "termControl 启用终端：当前工程根不是盘上的绝对目录",
        ));
    }
    if args
        .as_object()
        .is_some_and(|o| o.keys().any(|key| key != "op"))
    {
        return Err(errf(
            "BAD_ARGS",
            "termControl 启用终端只收 op：路径与值都由宿主固定，⛔ 前端指定",
        ));
    }
    let _guard = crate::protocol::CONFIG_WRITE_LOCK.lock().unwrap();
    let path = root.join(".vscode").join("settings.json");
    crate::protocol::refuse_link_escape(root, &path, "termControl", "写", true)?;
    let current = match std::fs::read_to_string(&path) {
        Ok(src) => src,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            format!(
                "{{\n  \"{}.{}\": true\n}}\n",
                "verilogViz", TERMINAL_SETTING
            )
        }
        Err(e) => {
            return Err(errf(
                "HANDLER_ERROR",
                format!("工程 .vscode/settings.json 读不动：{e}"),
            ))
        }
    };
    let parsed = parse_terminal_settings(&current)?;
    let table = parsed.as_object().ok_or_else(|| {
        errf(
            "VALUE_REJECTED",
            "工程 .vscode/settings.json 顶层要对象——不会覆盖",
        )
    })?;
    for value in terminal_setting_values(table).into_iter().flatten() {
        if value.as_bool().is_none() {
            return Err(errf(
                "VALUE_REJECTED",
                "工程 .vscode/settings.json 的 terminal.enabled 要布尔——不会覆盖",
            ));
        }
    }
    let next = crate::protocol::splice_setting_text(&current, TERMINAL_SETTING, &json!(true))?;
    let verified = parse_terminal_settings(&next)?;
    let verified = verified
        .as_object()
        .ok_or_else(|| errf("HANDLER_ERROR", "启用终端：改完的设置顶层不是对象——没写"))?;
    if !terminal_setting_value(verified)
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        return Err(errf(
            "HANDLER_ERROR",
            "启用终端：设置写进去后读不回 true——没写",
        ));
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| errf("HANDLER_ERROR", format!("工程 .vscode 目录建不动：{e}")))?;
    }
    crate::protocol::refuse_link_escape(root, &path, "termControl", "写", true)?;
    crate::snapshots::atomic_write(&path, next.as_bytes()).map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!("工程 .vscode/settings.json 写不动：{e}"),
        )
    })?;
    if !terminal_enabled(root) {
        return Err(errf(
            "HANDLER_ERROR",
            "启用终端：设置已落盘，但终端门读回仍是关——没假报成功",
        ));
    }
    Ok(json!({ "enabled": true }))
}

fn arg_u16(args: &Value, key: &str, default: u16, lo: u16, hi: u16) -> Result<u16, String> {
    match args.get(key) {
        None => Ok(default),
        Some(v) => {
            let n = v.as_u64().filter(|&x| x >= lo as u64 && x <= hi as u64);
            match n {
                Some(x) => Ok(x as u16),
                None => Err(errf(
                    "BAD_ARGS",
                    format!("termControl 的 {key} 要 {lo}..{hi} 的整数（现读 {v}）"),
                )),
            }
        }
    }
}

fn b64e(bytes: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD.encode(bytes)
}
fn b64d(s: &str) -> Result<Vec<u8>, String> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD
        .decode(s)
        .map_err(|e| {
            errf(
                "BAD_ARGS",
                format!("termControl 的 data 不是合法 base64：{e}"),
            )
        })
}

/// 归属校验（RT-32②）：id 在册＋token 对得上才交出会话句柄。缺/错 token＝NOT_APPROVED（凭证对不上＝
/// 没获批——「不归你」与「不在」是两颗真话，⛔ 叠成一颗 NOT_FOUND）。
fn own_session(id: u64, args: &Value) -> Result<std::sync::Arc<TermSession>, String> {
    let Some(s) = sessions().lock().unwrap().get(&id).cloned() else {
        return Err(errf(
            "NOT_FOUND",
            format!("term#{id} 不在册（已关/从没开过）"),
        ));
    };
    let tok = args.get("token").and_then(|v| v.as_str()).unwrap_or("");
    if tok != s.token {
        return Err(errf("NOT_APPROVED", format!("term#{id} 的凭证对不上——这颗会话归开出它的那颗调用（凭证在 open 的回包里；list 只报名字不发凭证）")));
    }
    Ok(s)
}

/// `termControl`（deskLocal 一颗臂——dispatch 只加这一行；op 分派全在这）：
/// open {cols?,rows?}→{id,token,…} / enable→{enabled} / write {id,token,data} / read {id,token,since} /
/// resize {id,token,cols,rows} / close {id,token} / interrupt {id,token} / list。开/写/关三族记审计
/// （ref＝`term#<id>`；写入只记字节数——内容是用户 shell 的私密通道）。RT-32②：token＝归属凭证
/// （open 回包唯一来路，⛔ 进账/事件/list）。
pub(crate) fn term_control(root: &Path, args: &Value) -> Result<Value, String> {
    let op = args.get("op").and_then(|v| v.as_str()).unwrap_or("");
    let t0 = std::time::Instant::now();
    let trace = crate::audit::trace_id();
    let audit = |id: u64, op: &str, verdict: &str, extra: Value| {
        crate::audit::log_ref(
            root,
            "termControl",
            &format!("term#{id}"),
            verdict,
            t0.elapsed().as_micros(),
            &trace,
            &json!({ "op": op })
                .as_object()
                .cloned()
                .map(|mut m| {
                    m.insert("extra".into(), extra);
                    Value::Object(m)
                })
                .unwrap_or(json!({})),
            None,
            "user",
            "ui",
        );
    };
    match op {
        "enable" => enable_terminal(root, args),
        "open" => {
            if !terminal_enabled(root) {
                return Err(errf("ALLOW_CLOSED", "终端默认关——工程设置 `verilogViz.terminal.enabled: true` 显式开（shell 是任意进程执行面，这门要人亲手开）"));
            }
            if sessions().lock().unwrap().len() >= TERM_SESSION_CAP {
                return Err(errf("TOO_MANY", format!("终端会话帽 {TERM_SESSION_CAP} 颗——先关旧的（⛔ 一颗 UI 病起一屏 shell）")));
            }
            let cols = arg_u16(args, "cols", 80, 2, 400)?;
            let rows = arg_u16(args, "rows", 24, 2, 200)?;
            #[cfg(not(windows))]
            return Err(errf("UNSUPPORTED", "终端只长在 Windows 桌面壳（ConPTY）——这具壳是别的平台，如实拒（⛔ 假装有终端）"));
            #[cfg(windows)]
            {
                let id = NEXT_ID.fetch_add(1, Ordering::SeqCst);
                let session = spawn_conpty(root, cols, rows, id)?;
                let arc = std::sync::Arc::new(session);
                spawn_waiter(&arc);
                spawn_reader(&arc);
                sessions().lock().unwrap().insert(id, arc.clone());
                audit(id, "open", "ok", json!({ "cols": cols, "rows": rows, "pid": arc.pid }));
                Ok(json!({ "id": id, "token": arc.token, "pid": arc.pid, "cols": cols, "rows": rows }))
            }
        }
        "write" => {
            let id = args.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
            let data = args.get("data").and_then(|v| v.as_str()).unwrap_or("");
            let bytes = b64d(data)?;
            if bytes.len() > TERM_WRITE_CAP {
                return Err(errf("TOO_LARGE", format!("termControl 单次写入帽 {TERM_WRITE_CAP}B（现读 {}B）", bytes.len())));
            }
            let s = own_session(id, args)?;
            if s.closed.load(Ordering::SeqCst) {
                return Err(errf("NOT_FOUND", format!("term#{id} 已关（写完才发现＝关那一刻的真话）")));
            }
            // 指挥定案③：进程已退场的会话再写＝如实拒（旧形＝写进死管被静默吞、回 ok accepted＝
            // 撒谎——前端拿它当「打进去了」显示）。前端照这颗码念「这个终端已经退出了，请新建」。
            if s.exit_code.lock().unwrap().is_some() {
                return Err(errf("NOT_FOUND", format!("term#{id} 的进程已退出——这个终端已经死了；新建一颗再写")));
            }
            #[cfg(windows)]
            {
                let n = bytes.len();
                let h = { s.inner.lock().unwrap().as_ref().map(|w| w.stdin_w).unwrap_or(0) };
                if h == 0 { return Err(errf("NOT_FOUND", format!("term#{id} 的写入端不在了"))); }
                let mut wrote = 0u32;
                let ok = unsafe {
                    windows_sys::Win32::Storage::FileSystem::WriteFile(h as _, bytes.as_ptr(), bytes.len() as u32, &mut wrote, std::ptr::null_mut())
                };
                if ok == 0 {
                    return Err(errf("HANDLER_ERROR", format!("term#{id} 写入失败（管道那头死了？）")));
                }
                audit(id, "write", "ok", json!({ "bytes": n }));
                return Ok(json!({ "accepted": wrote }));
            }
            #[cfg(not(windows))]
            return Err(errf("UNSUPPORTED", "终端只长在 Windows 桌面壳"));
        }
        "read" => {
            let id = args.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
            let since = args.get("since").and_then(|v| v.as_u64()).unwrap_or(0);
            let s = own_session(id, args)?;
            // R460：read_from 与 next_seq 同 guard——旧形两锁之间 append 线程可写入，
            // to 会跳过未读字节（前端 seqRef=to 直接跳段＝输出静默丢）。单锁原子取。
            let (data, from, lost, to) = {
                let g = s.ring.lock().unwrap();
                let (d, f, l) = g.read_from(since);
                (d, f, l, g.next_seq())
            };
            let mut out = json!({
                "data": b64e(&data), "from": from, "to": to,
                "exited": s.exit_code.lock().unwrap().is_some(),
            });
            if let Some(code) = *s.exit_code.lock().unwrap() { out["exitCode"] = json!(code); }
            if let Some((a, b)) = lost { out["lost"] = json!({ "from": a, "to": b }); }
            Ok(out)
        }
        "resize" => {
            let id = args.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
            let cols = arg_u16(args, "cols", 80, 2, 400)?;
            let rows = arg_u16(args, "rows", 24, 2, 200)?;
            let s = own_session(id, args)?;
            #[cfg(windows)]
            {
                let h = { s.inner.lock().unwrap().as_ref().map(|w| w.hpcon).unwrap_or(0) };
                if h == 0 { return Err(errf("NOT_FOUND", format!("term#{id} 的控制台不在了"))); }
                let hr = unsafe { windows_sys::Win32::System::Console::ResizePseudoConsole(h as _, windows_sys::Win32::System::Console::COORD { X: cols as i16, Y: rows as i16 }) };
                if hr != 0 { return Err(errf("HANDLER_ERROR", format!("term#{id} resize 失败（HRESULT {hr:#x}）"))); }
                *s.cols.lock().unwrap() = cols;
                *s.rows.lock().unwrap() = rows;
                return Ok(json!({ "id": id, "cols": cols, "rows": rows }));
            }
            #[cfg(not(windows))]
            return Err(errf("UNSUPPORTED", "终端只长在 Windows 桌面壳"));
        }
        "close" => {
            let id = args.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
            let _s = own_session(id, args)?;   // 凭证过了才许摘（⛔ 只凭 id 关别人的会话）
            let Some(s) = sessions().lock().unwrap().remove(&id) else {
                return Err(errf("NOT_FOUND", format!("term#{id} 不在册（幂等关⛔ 装没这回事——它已经不在了）")));
            };
            session_shutdown(&s);
            audit(id, "close", "ok", json!({}));
            Ok(json!({ "closed": id }))
        }
        "list" => {
            let g = sessions().lock().unwrap();
            // RT-32②：list 瘦身＝{id, exited}＋事件推遥测（emitted/supTotal 是前端「合并了 N 颗」台账的同源，
            // 留）；pid/cols/rows 下架——名字够重挂用，凭证不在这颗回包里（own_session 的硬话）。
            let rows: Vec<Value> = g.values().map(|s| {
                #[allow(unused_mut)]
                let mut o = json!({
                    "id": s.id,
                    "exited": s.exit_code.lock().unwrap().is_some(),
                });
                #[cfg(windows)]
                {
                    // 事件推遥测（指挥定案②的宿主侧权威尺——页重置擦不掉页内计数，
                    // 真发/合并累计只能长在这）：前端「这段合并了 N 颗」的台账同源这颗。
                    let em = s.emit.lock().unwrap();
                    o["emitted"] = json!(em.emitted);
                    o["supTotal"] = json!(em.sup_total);
                }
                o
            }).collect();
            Ok(json!({ "sessions": rows }))
        }
        // 缺陷一（2026-11-07）：SIGINT 走通 pty——`\x03` 字节进 ConPTY 输入管不产生 CTRL_C_EVENT
        // （真机两连实证：合成 Ctrl+C／RPC 写 \x03 各等 12s 都断不了 ping -n 999）。中断要走控制台
        // 事件通道，⛔ 字节通道（\x03 路照旧不通＝钉死的对照，⛔ 教别人拿它当中断）。
        "interrupt" => {
            let id = args.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
            let s = own_session(id, args)?;
            if s.closed.load(Ordering::SeqCst) {
                return Err(errf("NOT_FOUND", format!("term#{id} 已关")));
            }
            if s.exit_code.lock().unwrap().is_some() {
                // 与 write 同码（指挥定案③那族：「这会话已经死了」只能有一颗码——HANDLER_ERROR 是
                // 「handler 炸了」的脸，事实是「没东西可断」＝NOT_FOUND）。
                return Err(errf("NOT_FOUND", format!("term#{id} 的进程已退场——没东西可断")));
            }
            #[cfg(windows)]
            {
                let killed = interrupt_foreground_tree(s.pid)?;
                if killed.is_empty() {
                    // 空闲＝提示符闲着（没有可断的）——照实念，⛔ 装断到了什么（审计照记这笔空枪）
                    audit(id, "interrupt", "ok", json!({ "killed": 0 }));
                    return Ok(json!({ "id": id, "interrupted": false, "note": "前台没有子进程在跑——没东西可断" }));
                }
                audit(id, "interrupt", "ok", json!({ "killed": killed.len() }));
                return Ok(json!({ "id": id, "interrupted": true, "killed": killed }));
            }
            #[cfg(not(windows))]
            return Err(errf("UNSUPPORTED", "终端只长在 Windows 桌面壳"));
        }
        _ => Err(errf("BAD_ARGS", format!("termControl 不认的 op：{op}（词表＝enable/open/write/read/resize/close/list/interrupt）"))),
    }
}

/// SIGINT 走通 pty（缺陷一）：**杀前台子树**——本机六连实证这是唯一真咬到 ConPTY 客户端的路。
///
/// 机制狩猎全灭账（2026-11-07，ctrlprobe 最小 PTY＋真闸＋PS 四连，真机钉）：
///   ① `\x03` 字节进 pty 输入管＝不产生 CTRL_C_EVENT（缺陷原始形状；flags 0/4 两变体同灭）；
///   ② win32-input-mode VT 序列（`ESC[?67;46;3;1;8;1s`）＝node 打点流照涨；
///   ③ `WriteConsoleInputW` 注 KEY_EVENT（单颗 Ctrl+C／四键全序 LCtrl+C+up+LCtrl up，written=4）
///     ＝真闸与最小 PTY 两路全灭——注入被收（API 成功）但事件不落客户端；
///   ④ `GenerateConsoleCtrlEvent(C, 0)`＝**误投调用方自己组**（PS 探针 STATUS_CONTROL_C_EXIT 自杀实证）；
///   ⑤ 同函数组 id＝cmd pid＝组里没子进程（cmd 可能 CREATE_NEW_PROCESS_GROUP 起子代）；
///   ⑥ 同函数组 id＝子进程 pid＝node 照活。
///   对照基线：真控制台＋SendKeys 真 Ctrl+C＝ping 秒死（机器没病，病在 ConPTY 事件投递）。
/// 结论：PSEUDOCONSOLE 挂上的客户端在本机**收不到控制台控制事件**——事件路全灭。
/// ⇒ interrupt 的用户语义「停掉当前在跑的那颗命令」只能由**杀前台子树**兑现
///   （cmd 的整棵后代树 TerminateProcess；shell 本体不碰＝提示符照回）。
///   ⚠ 与真 SIGINT 的语义差照实说：被杀进程没有清理窗（ping 不打印统计、npm 不收尾）——
///   这是机器现状下的最优解，⛔ 包装成「真 Ctrl+C」。
/// 空闲判定：cmd 无后代＝提示符闲着（没有可断的）——照实回 `interrupted:false`，⛔ 装断到了什么。
#[cfg(windows)]
fn interrupt_foreground_tree(cmd_pid: u32) -> Result<Vec<u32>, String> {
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap.is_null() {
            return Err(errf("HANDLER_ERROR", "进程快照开不了"));
        }
        // 全后代收集（父链多代展开——cmd /c "node a.js & node b.js" 那族也要整树）
        let mut entries: Vec<(u32, u32)> = Vec::new(); // (pid, ppid)
        let mut e: PROCESSENTRY32W = std::mem::zeroed();
        e.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut e) != 0 {
            loop {
                entries.push((e.th32ProcessID, e.th32ParentProcessID));
                if Process32NextW(snap, &mut e) == 0 {
                    break;
                }
            }
        }
        windows_sys::Win32::Foundation::CloseHandle(snap);
        // 后代闭包（BFS：cmd 的子代→子代的子代→…）
        let mut tree: Vec<u32> = Vec::new();
        let mut frontier = vec![cmd_pid];
        while let Some(p) = frontier.pop() {
            for &(pid, ppid) in &entries {
                if ppid == p && !tree.contains(&pid) && pid != cmd_pid {
                    tree.push(pid);
                    frontier.push(pid);
                }
            }
        }
        if tree.is_empty() {
            return Ok(tree);
        } // 空闲——调用方照实念「没东西可断」
          // 深的先杀（子代列表反转＝叶子方向先倒——⛔ 从 cmd 直子先杀让孙代漏成孤儿）
        for &pid in tree.iter().rev() {
            let h = OpenProcess(PROCESS_TERMINATE, 0, pid);
            if !h.is_null() {
                TerminateProcess(h, 1);
                windows_sys::Win32::Foundation::CloseHandle(h);
            }
        }
        Ok(tree)
    }
}

/// 等退线程：WaitForSingleObject 挡在进程句柄上，死了记退出码（⛔ 轮询）。
#[cfg(windows)]
fn spawn_waiter(s: &std::sync::Arc<TermSession>) {
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, WaitForSingleObject, INFINITE,
    };
    let s2 = s.clone();
    std::thread::spawn(move || {
        let h = {
            s2.inner
                .lock()
                .unwrap()
                .as_ref()
                .map(|w| w.process_h)
                .unwrap_or(0)
        };
        if h == 0 {
            return;
        }
        unsafe { WaitForSingleObject(h as _, INFINITE) };
        let mut code = 0u32;
        unsafe { GetExitCodeProcess(h as _, &mut code) };
        *s2.exit_code.lock().unwrap() = Some(code as i32);
        if let Some(app) = APP_HANDLE.get() {
            let _ = tauri::Emitter::emit(
                app,
                "vvh-message",
                json!({ "vvh": "push", "op": "term-exit", "id": s2.id, "exitCode": code }),
            );
        }
    });
}

// ────────────────────────────── 生死证（父会话补充要求④：三条，⛔ 一条） ──────────────────────────────

#[cfg(test)] // ⚠ ⛔ cfg(all(test, windows))：rustProdDomain 只认这一形——复合形抹不掉＝台架的
             // fs::write 会混进 writeSites 的生产域普查（曾被当场抓包：term.rs#1/#2 两颗假写点）。
mod tests {
    use super::*;

    /// 起真 cmd 的三格（echo/kill-tree/churn）共用一颗协调锁——名册是**全进程一份**，而
    /// `close_all()` 按名灭全册：并跑时 kill-tree 的 close_all 会把 echo 的会话掐死在等回显半路上
    ///（全量里的「fail/fail/pass」就是这么来的——与 user_tools 的 TEST_COORD 同一族同一颗药）。
    static TERM_TEST_COORD: Mutex<()> = Mutex::new(());

    fn gate_on(root: &Path) {
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(
            root.join(".vscode/settings.json"),
            r#"{"verilogViz":{"terminal":{"enabled":true}}}"#,
        )
        .unwrap();
    }
    fn fresh_root(tag: &str) -> std::path::PathBuf {
        let r = std::env::temp_dir().join(format!("vv-term-{tag}-{}", crate::audit::trace_id()));
        let _ = std::fs::remove_dir_all(&r);
        std::fs::create_dir_all(&r).unwrap();
        r
    }
    fn open(root: &Path) -> (u64, String) {
        let out = term_control(root, &json!({ "op": "open" })).unwrap();
        (
            out["id"].as_u64().unwrap(),
            out["token"]
                .as_str()
                .expect("open 回包带归属凭证（RT-32②）")
                .to_string(),
        )
    }
    fn write(id: u64, tok: &str, root: &Path, text: &str) {
        term_control(
            root,
            &json!({ "op": "write", "id": id, "token": tok, "data": b64e(text.as_bytes()) }),
        )
        .unwrap();
    }
    fn read_all_text(id: u64, tok: &str, root: &Path) -> String {
        let out = term_control(
            root,
            &json!({ "op": "read", "id": id, "token": tok, "since": 0 }),
        )
        .unwrap();
        let bytes = b64d(out["data"].as_str().unwrap()).unwrap();
        String::from_utf8_lossy(&bytes).into_owned()
    }
    fn wait_for(id: u64, tok: &str, root: &Path, needle: &str, timeout_ms: u64) -> String {
        let t0 = std::time::Instant::now();
        loop {
            let got = read_all_text(id, tok, root);
            if got.contains(needle) {
                return got;
            }
            if t0.elapsed().as_millis() as u64 > timeout_ms {
                panic!("term#{id} 等不到「{needle}」（现读缓冲：{:?}）", got);
            }
            std::thread::sleep(std::time::Duration::from_millis(60));
        }
    }

    /// 生死证①：起真 cmd、写入 `echo vv`、读到回显（⛔ mock——真 ConPTY 真 cmd 真管道）。
    ///
    /// ⚠ 定案那课（2026-11-07 变体矩阵实证，四格全灭同一脸 ⇒ 真凶不是旗标）：
    /// `STARTF_USESTDHANDLES`＋三柄全 `INVALID_HANDLE_VALUE` 是命根——父进程带控制台时（cargo 台架就是），
    /// 子进程标准柄照继承父的（横幅/提示符写进我们的 stdout、PTY 管里一颗字节都没有）；
    /// 属性的存在只是「要新控制台时用 PTY」，标准柄不先掐断，cmd 根本轮不到问那句。
    #[cfg(windows)]
    // 起真 cmd＝Windows-only（非 Windows 的 open 如实拒 UNSUPPORTED＝这格在那边恒红）
    #[test]
    fn term_echo_roundtrip_real_cmd() {
        let _coord = TERM_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let root = fresh_root("echo");
        gate_on(&root);
        let (id, tok) = open(&root);
        write(id, &tok, &root, "echo vv\r\n");
        // 30s：全量并跑时 ConPTY＋cmd 的冷启动在负载下秒级漂移（15s 在全量里真红过一次）——
        // 阈值只挡「死透了」，不量快慢（快慢归 P3 规模探针那族读数）。
        let got = wait_for(id, &tok, &root, "vv", 30_000);
        assert!(got.contains("vv"), "回显里要有写进去的那颗：{got:?}");
        term_control(&root, &json!({ "op": "close", "id": id, "token": tok })).unwrap();
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 中文输入的体外循环（用户可感知族）：UTF-8 写进 ConPTY 输入管 → cmd echo 回来 → 读侧**原始字节**
    /// 里必须见得到 UTF-8 形的「中文变量」。实测的码页地图（2026-11-08 真机字节实证）：
    /// **控制台回显（cmd 自家回显/提示符）＝ConPTY VT 层＝UTF-8**；**原生命令自带输出（ping 那族）
    /// ＝程序自己的码页**（本机 GBK）——两路在同一条字节流里混着走，读侧字节透传一颗不改。
    /// ⚠ 判据读原始字节⛔ lossy 字符串（GBK 段过 from_utf8_lossy 全是 U+FFFD——字符串层读数永假）。
    #[cfg(windows)]
    #[test]
    fn term_chinese_input_echo_roundtrip_gbk_console() {
        let _coord = TERM_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let root = fresh_root("cjk");
        gate_on(&root);
        let (id, tok) = open(&root);
        write(id, &tok, &root, "echo 中文变量\r\n");
        // 「中文变量」的 UTF-8 字节（控制台回显那一路＝UTF-8；字节实证在案）
        let utf8_echo = "中文变量".as_bytes();
        // 顺带把反向那一路也钉上：echo 命令行里 cmd 把自己的 banner 写出来——不锁码页只锁「不烂」
        let read_raw = |id: u64| -> Vec<u8> {
            let out = term_control(
                &root,
                &json!({ "op": "read", "id": id, "token": tok.as_str(), "since": 0 }),
            )
            .unwrap();
            b64d(out["data"].as_str().unwrap()).unwrap()
        };
        let t0 = std::time::Instant::now();
        loop {
            let got = read_raw(id);
            if got.windows(utf8_echo.len()).any(|w| w == utf8_echo) {
                break;
            }
            assert!(
                t0.elapsed().as_millis() as u64 <= 30_000,
                "回显里没见到 UTF-8「中文变量」（现读尾部字节：{:02X?}）",
                &got[got.len().saturating_sub(120)..]
            );
            std::thread::sleep(std::time::Duration::from_millis(80));
        }
        term_control(&root, &json!({ "op": "close", "id": id, "token": tok })).unwrap();
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 死会话只有 NOT_FOUND 一颗码（指挥定案③＋interrupt 同码修）：`exit` 退场的会话，
    /// write 与 interrupt 都回 NOT_FOUND——「已经死了」⛔ 两张脸（HANDLER_ERROR＝「handler 炸了」的谎脸）。
    #[cfg(windows)]
    #[test]
    fn term_dead_session_write_and_interrupt_say_not_found() {
        let _coord = TERM_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let root = fresh_root("dead");
        gate_on(&root);
        let (id, tok) = open(&root);
        write(id, &tok, &root, "exit\r\n");
        // 等退场落定（exit_code 由 waiter 写真——read 的 exited 旗标是它的脸）
        let t0 = std::time::Instant::now();
        loop {
            let out = term_control(
                &root,
                &json!({ "op": "read", "id": id, "token": tok, "since": 0 }),
            )
            .unwrap();
            if out["exited"].as_bool().unwrap_or(false) {
                break;
            }
            assert!(
                t0.elapsed().as_millis() as u64 <= 30_000,
                "term#{id} 的 exit 没等到退场"
            );
            std::thread::sleep(std::time::Duration::from_millis(80));
        }
        let w = term_control(
            &root,
            &json!({ "op": "write", "id": id, "token": tok, "data": b64e(b"echo x\r\n") }),
        )
        .unwrap_err();
        assert!(
            w.starts_with("[API_NOT_FOUND]"),
            "写已死会话＝NOT_FOUND：{w}"
        );
        let i =
            term_control(&root, &json!({ "op": "interrupt", "id": id, "token": tok })).unwrap_err();
        assert!(
            i.starts_with("[API_NOT_FOUND]"),
            "断已死会话＝同一颗码：{i}"
        );
        term_control(&root, &json!({ "op": "close", "id": id, "token": tok })).unwrap();
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 生死证②：关窗/换根＝整树收干净——close_all 后 tasklist 里那颗 pid 必须死透（OpenProcess 开不出＝不在）。
    #[cfg(windows)]
    #[test]
    fn term_close_all_kills_the_tree() {
        let _coord = TERM_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let root = fresh_root("kill");
        gate_on(&root);
        let (id, _tok) = open(&root);
        let pid = sessions().lock().unwrap().get(&id).unwrap().pid;
        close_all();
        assert!(sessions().lock().unwrap().is_empty(), "名册要清");
        unsafe {
            let h = windows_sys::Win32::System::Threading::OpenProcess(
                windows_sys::Win32::System::Threading::PROCESS_QUERY_LIMITED_INFORMATION,
                0,
                pid,
            );
            if !h.is_null() {
                // 句柄开得出＝还没死透？再验退出码（STILL_ACTIVE＝真活着）
                let mut code = 0u32;
                windows_sys::Win32::System::Threading::GetExitCodeProcess(h, &mut code);
                windows_sys::Win32::Foundation::CloseHandle(h);
                assert_ne!(code as i32, 259, "pid {pid} 还 STILL_ACTIVE＝树没收干净");
            }
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 生死证③：开-关-再开 ×50——句柄数与会话册都不涨（漏句柄＝慢慢把进程拖死的那种病）。
    #[cfg(windows)]
    #[test]
    fn term_open_close_fifty_times_no_leak() {
        let _coord = TERM_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let root = fresh_root("churn");
        gate_on(&root);
        let handle_count = || unsafe {
            let mut n = 0u32;
            windows_sys::Win32::System::Threading::GetProcessHandleCount(
                windows_sys::Win32::System::Threading::GetCurrentProcess(),
                &mut n,
            );
            n
        };
        let base = handle_count();
        for _ in 0..50 {
            let (id, tok) = open(&root);
            term_control(&root, &json!({ "op": "close", "id": id, "token": tok })).unwrap();
        }
        assert!(sessions().lock().unwrap().is_empty(), "50 轮后册必须空");
        // 读/等退线程是守护性的（它们随管道 EOF 落）——给它一拍收敛窗再量句柄
        std::thread::sleep(std::time::Duration::from_millis(800));
        let after = handle_count();
        assert!(
            after <= base + 16,
            "句柄数涨了 {} → {}（50 轮开关系列漏）",
            base,
            after
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 闸：默认关＝ALLOW_CLOSED（fail-closed）；坏了的 settings 档也⛔ 当开。
    #[test]
    fn term_gate_closed_by_default() {
        let root = fresh_root("gate");
        let e = term_control(&root, &json!({ "op": "open" })).unwrap_err();
        assert!(e.contains("ALLOW_CLOSED"), "{e}");
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(root.join(".vscode/settings.json"), "{ broken").unwrap();
        let e2 = term_control(&root, &json!({ "op": "open" })).unwrap_err();
        assert!(e2.contains("ALLOW_CLOSED"), "坏档别当开：{e2}");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn term_enable_creates_missing_settings() {
        let root = fresh_root("enable-missing");
        let path = root.join(".vscode/settings.json");
        assert!(!path.exists());
        let out = term_control(&root, &json!({ "op": "enable" })).unwrap();
        assert_eq!(out, json!({ "enabled": true }));
        assert!(terminal_enabled(&root));
        let parsed = parse_terminal_settings(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(
            terminal_setting_value(parsed.as_object().unwrap()),
            Some(&json!(true))
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(windows)]
    #[test]
    fn term_enable_then_open_uses_the_new_gate() {
        let _coord = TERM_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let root = fresh_root("enable-open");
        term_control(&root, &json!({ "op": "enable" })).unwrap();
        let (id, tok) = open(&root);
        term_control(&root, &json!({ "op": "close", "id": id, "token": tok })).unwrap();
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn term_enable_rejects_bad_json_without_overwriting() {
        for src in ["{ broken", "", "[1,2]", "null", "\"text\""] {
            let root = fresh_root("enable-bad-json");
            let path = root.join(".vscode/settings.json");
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, src).unwrap();
            let e = term_control(&root, &json!({ "op": "enable" })).unwrap_err();
            assert!(e.starts_with("[API_VALUE_REJECTED]"), "{src:?} ⇒ {e}");
            assert_eq!(std::fs::read_to_string(&path).unwrap(), src);
            let _ = std::fs::remove_dir_all(&root);
        }
    }

    #[test]
    fn term_enable_rejects_non_boolean_values_without_overwriting() {
        for bad in [json!("true"), json!(1), json!({}), json!([]), Value::Null] {
            for src in [
                format!(r#"{{"terminal.enabled":{bad},"editor.fontSize":18}}"#),
                format!(r#"{{"verilogViz.terminal.enabled":{bad},"editor.fontSize":18}}"#),
                format!(
                    r#"{{"verilogViz":{{"terminal.enabled":{bad},"keep":true}},"editor.fontSize":18}}"#
                ),
                format!(
                    r#"{{"verilogViz":{{"terminal":{{"enabled":{bad}}},"keep":true}},"editor.fontSize":18}}"#
                ),
            ] {
                let root = fresh_root("enable-type");
                let path = root.join(".vscode/settings.json");
                std::fs::create_dir_all(path.parent().unwrap()).unwrap();
                std::fs::write(&path, &src).unwrap();
                let e = term_control(&root, &json!({ "op": "enable" })).unwrap_err();
                assert!(e.starts_with("[API_VALUE_REJECTED]"), "{src} ⇒ {e}");
                assert_eq!(std::fs::read_to_string(&path).unwrap(), src);
                let _ = std::fs::remove_dir_all(&root);
            }
        }
    }

    #[test]
    fn term_enable_preserves_other_settings_and_jsonc_shape() {
        let root = fresh_root("enable-preserve");
        let path = root.join(".vscode/settings.json");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let src = "\u{feff}{\r\n  // keep this comment\r\n  \"editor.fontSize\": 18,\r\n  \"custom.keep\": { \"x\": 1 },\r\n  \"verilogViz\": {\r\n    \"agent\": { \"allowShell\": false },\r\n    \"terminal\": { \"enabled\": false },\r\n  },\r\n}\r\n";
        std::fs::write(&path, src).unwrap();
        term_control(&root, &json!({ "op": "enable" })).unwrap();
        let next = std::fs::read_to_string(&path).unwrap();
        assert!(next.starts_with('\u{feff}'));
        assert!(next.contains("// keep this comment"));
        assert!(next.contains("\r\n"));
        let parsed = parse_terminal_settings(&next).unwrap();
        assert_eq!(parsed["editor.fontSize"], json!(18));
        assert_eq!(parsed["custom.keep"]["x"], json!(1));
        assert_eq!(parsed["verilogViz"]["agent"]["allowShell"], json!(false));
        assert_eq!(parsed["verilogViz"]["terminal"]["enabled"], json!(true));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn term_enable_inserts_setting_without_dropping_existing_keys() {
        let root = fresh_root("enable-insert");
        let path = root.join(".vscode/settings.json");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let src = "{\n  // keep this comment\n  \"editor.fontSize\": 18,\n  \"custom.keep\": { \"x\": 1 },\n}\n";
        std::fs::write(&path, src).unwrap();
        term_control(&root, &json!({ "op": "enable" })).unwrap();
        let next = std::fs::read_to_string(&path).unwrap();
        assert!(next.contains("// keep this comment"));
        let parsed = parse_terminal_settings(&next).unwrap();
        assert_eq!(parsed["editor.fontSize"], json!(18));
        assert_eq!(parsed["custom.keep"]["x"], json!(1));
        assert_eq!(
            terminal_setting_value(parsed.as_object().unwrap()),
            Some(&json!(true))
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn term_enable_rejects_caller_paths_and_values() {
        let root = fresh_root("enable-fixed-path");
        let path = root.join(".vscode/settings.json");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let src = r#"{"editor.fontSize":18}"#;
        std::fs::write(&path, src).unwrap();
        for args in [
            json!({ "op": "enable", "path": "../outside/settings.json" }),
            json!({ "op": "enable", "root": "../outside" }),
            json!({ "op": "enable", "value": true }),
        ] {
            let e = term_control(&root, &args).unwrap_err();
            assert!(e.starts_with("[API_BAD_ARGS]"), "{e}");
            assert_eq!(std::fs::read_to_string(&path).unwrap(), src);
        }
        assert!(!terminal_enabled(&root));
        let _ = std::fs::remove_dir_all(&root);
    }

    /// RT-32② 归属凭证：open 的 token 是读/写/关的通行证——无 token／错 token＝NOT_APPROVED
    /// （「按序号直读别人会话回显」的链死在凭证上）；list 瘦身＝{id, exited[, emitted/supTotal]}
    /// （pid/cols/rows 下架，凭证⛔ 进名单）。反向自证：own_session 摘掉 token 判＝本格①②当场红。
    #[cfg(windows)]
    #[test]
    fn term_sessions_require_their_ownership_token() {
        let _coord = TERM_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let root = fresh_root("own");
        gate_on(&root);
        let (id, tok) = open(&root);
        // ① 无 token／错 token＝拒（读/写同尺；⛔ NOT_FOUND——「不归你」与「不在」是两颗真话）
        let no = term_control(&root, &json!({ "op": "read", "id": id })).unwrap_err();
        assert!(no.starts_with("[API_NOT_APPROVED]"), "无凭证读＝拒: {no}");
        let bad = term_control(
            &root,
            &json!({ "op": "write", "id": id, "token": "0000000000000000", "data": b64e(b"x") }),
        )
        .unwrap_err();
        assert!(bad.starts_with("[API_NOT_APPROVED]"), "错凭证写＝拒: {bad}");
        // ② 对凭证＝通
        let ok = term_control(
            &root,
            &json!({ "op": "read", "id": id, "token": tok, "since": 0 }),
        )
        .unwrap();
        assert!(ok["data"].is_string());
        // ③ list：pid/cols/rows 下架（名字够重挂用），凭证⛔ 进名单
        let lst = term_control(&root, &json!({ "op": "list" })).unwrap();
        let row = lst["sessions"]
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["id"] == json!(id))
            .expect("自建那颗在册");
        assert!(
            row.get("pid").is_none() && row.get("cols").is_none() && row.get("rows").is_none(),
            "list 泄字段下架: {row}"
        );
        assert!(row.get("token").is_none(), "凭证⛔ 进名单: {row}");
        term_control(&root, &json!({ "op": "close", "id": id, "token": tok })).unwrap();
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 背压：环形帽满了＝丢最旧＋`lost` 段如实（⛔ 静默丢）。
    #[test]
    fn term_ring_drops_oldest_with_lost_gap() {
        let mut r = Ring::new(16);
        r.append(b"0123456789abcdef"); // 满
        r.append(b"GG"); // 丢两颗最旧
        let (data, from, lost) = r.read_from(0);
        assert_eq!(String::from_utf8_lossy(&data), "23456789abcdefGG");
        assert_eq!(lost, Some((0, 2)), "丢过的那段要留洞");
        assert_eq!(from, 2);
        // 活在将来的客户端＝折回 next（空数据），⛔ 装
        let (d2, f2, l2) = r.read_from(999);
        assert!(d2.is_empty() && l2.is_none() && f2 == r.next_seq());
    }
}
