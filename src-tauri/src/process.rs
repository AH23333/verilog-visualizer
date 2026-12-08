//! 进程收尾的共用件（P5-7 提成一颗主人——⛔ 抄第二份＝漂移起手式）。
//!
//! `JobGuard`＋`assign_kill_on_close_job` 原住 `agent_oc.rs`（审查线 P1-1：sidecar 整树挂 Job Object，
//! KILL_ON_JOB_CLOSE＝exe 一死整树随收）。终端批（term.rs）同吃一这一颗——两个消费方、一颗主人。

/// Job 句柄卫兵（drop＝CloseHandle＝触发 KILL_ON_JOB_CLOSE 整树收）。
/// unsafe Send：HANDLE 是 *mut c_void 原生指针不自带 Send——但 Job 句柄只用来「关树」，
/// 无线程竞争语义（守卫随持有人在 Mutex 里跨线程持有）。
#[cfg(windows)]
pub(crate) struct JobGuard(windows_sys::Win32::Foundation::HANDLE);
#[cfg(windows)]
unsafe impl Send for JobGuard {}
#[cfg(windows)]
unsafe impl Sync for JobGuard {} // 句柄只用来「关树」——读它为零、写它为 Drop 一次；Arc<TermSession> 要 Sync
#[cfg(windows)]
impl Drop for JobGuard {
    fn drop(&mut self) {
        unsafe { windows_sys::Win32::Foundation::CloseHandle(self.0) };
    }
}

/// R499：主动收树＋等树死——TerminateJobObject 一枪点名整树（孙辈在内），再等 Job
/// 句柄信号（Job Object 在全部成员退出后置信号）。交回等没等到：点名失败/超时＝false，
/// 调用方 kill 兜底＋照实记，⛔ 卡死调用链。句柄不在这关（Drop 仍走 KILL_ON_JOB_CLOSE）。
#[cfg(windows)]
impl JobGuard {
    pub(crate) fn terminate_tree_and_wait(&self, timeout_ms: u32) -> bool {
        use windows_sys::Win32::System::JobObjects::TerminateJobObject;
        use windows_sys::Win32::System::Threading::WaitForSingleObject;
        unsafe {
            if TerminateJobObject(self.0, 1) == 0 {
                return false;
            }
            WaitForSingleObject(self.0, timeout_ms) == 0 // WAIT_OBJECT_0
        }
    }
}

/// 裸句柄卫兵（P5-7：ConPTY 起的进程没有 std Child——CreateProcessW 交的只有 HANDLE；
/// 管道两端同吃）。drop＝CloseHandle。
#[cfg(windows)]
pub(crate) struct HandleGuard(pub windows_sys::Win32::Foundation::HANDLE);
#[cfg(windows)]
unsafe impl Send for HandleGuard {}
#[cfg(windows)]
unsafe impl Sync for HandleGuard {} // 同上
#[cfg(windows)]
impl Drop for HandleGuard {
    fn drop(&mut self) {
        unsafe { windows_sys::Win32::Foundation::CloseHandle(self.0) };
    }
}

/// 把子进程挂进一颗 KILL_ON_JOB_CLOSE 的 Job Object（卫兵交回调用方持有）。
/// 失败只降保险丝（stdin EOF 支仍在），⛔ 为它否掉进程本身——调用方照实记日志。
#[cfg(windows)]
pub(crate) fn assign_kill_on_close_job(child: &std::process::Child) -> Result<JobGuard, String> {
    use std::os::windows::io::AsRawHandle;
    assign_handle_kill_on_close_job(child.as_raw_handle() as windows_sys::Win32::Foundation::HANDLE)
}

/// 句柄形（term.rs 的 ConPTY 进程吃这颗——std Child 包不住 CreateProcessW 起的进程）。
#[cfg(windows)]
pub(crate) fn assign_handle_kill_on_close_job(
    proc: windows_sys::Win32::Foundation::HANDLE,
) -> Result<JobGuard, String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return Err("CreateJobObjectW 交回空句柄".to_string());
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const _,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        ) == 0
        {
            CloseHandle(job);
            return Err("SetInformationJobObject(KILL_ON_JOB_CLOSE) 被拒".to_string());
        }
        if AssignProcessToJobObject(job, proc) == 0 {
            CloseHandle(job);
            return Err("AssignProcessToJobObject 被拒（已属他 Job／权限族）".to_string());
        }
        Ok(JobGuard(job))
    }
}
