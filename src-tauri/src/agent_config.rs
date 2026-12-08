use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

static CONFIG_DIR: OnceLock<Option<PathBuf>> = OnceLock::new();

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub(crate) struct StoredConfig {
    version: u8,
    active: String,
    backends: BTreeMap<String, StoredBackend>,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub(crate) struct StoredBackend {
    pub(crate) model: Option<String>,
    pub(crate) base_url: Option<String>,
}

#[derive(Clone, Debug)]
pub(crate) struct StoredSelection {
    pub(crate) backend: String,
    pub(crate) settings: StoredBackend,
    pub(crate) api_key: Option<String>,
}

#[derive(Clone, Debug)]
pub(crate) enum KeyChange {
    Keep,
    Clear,
    Set(String),
}

pub(crate) fn init(config_dir: Option<PathBuf>) {
    let _ = CONFIG_DIR.set(config_dir);
}

pub(crate) fn saved_backend(root: &Path, backend: &str) -> Result<Option<StoredSelection>, String> {
    let Some(Some(dir)) = CONFIG_DIR.get() else {
        return Ok(None);
    };
    saved_backend_at(dir, root, backend)
}

pub(crate) fn active(root: &Path) -> Result<Option<StoredSelection>, String> {
    let Some(Some(dir)) = CONFIG_DIR.get() else {
        return Ok(None);
    };
    active_at(dir, root)
}

pub(crate) fn save(
    root: &Path,
    backend: &str,
    settings: StoredBackend,
    key_change: KeyChange,
) -> Result<(), String> {
    let Some(configured) = CONFIG_DIR.get() else {
        return Ok(());
    };
    let Some(dir) = configured else {
        return Err("应用配置目录不可用，AI 连接设置无法持久保存。".to_string());
    };
    save_at(dir, root, backend, settings, key_change)
}

fn saved_backend_at(
    config_dir: &Path,
    root: &Path,
    backend: &str,
) -> Result<Option<StoredSelection>, String> {
    let Some(stored) = load_at(config_dir, root)? else {
        return Ok(None);
    };
    let Some(settings) = stored.backends.get(backend).cloned() else {
        return Ok(None);
    };
    Ok(Some(StoredSelection {
        backend: backend.to_string(),
        api_key: read_secret(root, backend)?,
        settings,
    }))
}

fn active_at(config_dir: &Path, root: &Path) -> Result<Option<StoredSelection>, String> {
    let Some(stored) = load_at(config_dir, root)? else {
        return Ok(None);
    };
    let backend = stored.active.clone();
    if crate::agent::AgentBackend::from_id(&backend).is_none() {
        return Err("AI 连接设置档里的当前后端无效。".to_string());
    }
    let Some(settings) = stored.backends.get(&backend).cloned() else {
        return Ok(None);
    };
    let api_key = read_secret(root, &backend)?;
    Ok(Some(StoredSelection {
        backend,
        api_key,
        settings,
    }))
}

fn load_at(config_dir: &Path, root: &Path) -> Result<Option<StoredConfig>, String> {
    let path = config_path(config_dir, root);
    match fs::read(&path) {
        Ok(bytes) => serde_json::from_slice::<StoredConfig>(&bytes)
            .map_err(|e| format!("AI 连接设置档无法解析：{e}"))
            .and_then(|stored| {
                if stored.version != 1 {
                    return Err(format!("AI 连接设置档版本不受支持（{}）。", stored.version));
                }
                if stored
                    .backends
                    .keys()
                    .any(|id| crate::agent::AgentBackend::from_id(id).is_none())
                {
                    return Err("AI 连接设置档包含未知后端。".to_string());
                }
                Ok(Some(stored))
            }),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("AI 连接设置档无法读取：{e}")),
    }
}

fn save_at(
    config_dir: &Path,
    root: &Path,
    backend: &str,
    settings: StoredBackend,
    key_change: KeyChange,
) -> Result<(), String> {
    let mut stored = load_at(config_dir, root)?.unwrap_or_default();
    let previous_secret = if matches!(key_change, KeyChange::Keep) {
        None
    } else {
        read_secret(root, backend)?
    };
    apply_key_change(root, backend, &key_change)?;
    stored.version = 1;
    stored.active = backend.to_string();
    stored.backends.insert(backend.to_string(), settings);
    if let Err(error) = write_at(config_dir, root, &stored) {
        if !matches!(key_change, KeyChange::Keep) {
            if let Err(restore_error) = restore_secret(root, backend, previous_secret) {
                return Err(format!("{error}；凭据回滚也失败：{restore_error}"));
            }
        }
        return Err(error);
    }
    Ok(())
}

fn restore_secret(root: &Path, backend: &str, secret: Option<String>) -> Result<(), String> {
    match secret {
        Some(value) => write_secret(root, backend, &value),
        None => delete_secret(root, backend),
    }
}

fn apply_key_change(root: &Path, backend: &str, change: &KeyChange) -> Result<(), String> {
    match change {
        KeyChange::Keep => Ok(()),
        KeyChange::Clear => delete_secret(root, backend),
        KeyChange::Set(value) if value.trim().is_empty() => delete_secret(root, backend),
        KeyChange::Set(value) => write_secret(root, backend, value),
    }
}

fn write_at(config_dir: &Path, root: &Path, stored: &StoredConfig) -> Result<(), String> {
    let dir = config_dir.join("agent");
    fs::create_dir_all(&dir).map_err(|e| format!("AI 配置目录无法创建：{e}"))?;
    let path = config_path(config_dir, root);
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let temp = dir.join(format!(
        ".{}.{}.{}.tmp",
        config_stem(root),
        std::process::id(),
        nonce
    ));
    let bytes =
        serde_json::to_vec_pretty(stored).map_err(|e| format!("AI 连接设置无法编码：{e}"))?;
    fs::write(&temp, bytes).map_err(|e| format!("AI 连接设置无法写入：{e}"))?;
    if let Err(error) = fs::rename(&temp, &path) {
        let _ = fs::remove_file(&temp);
        return Err(format!("AI 连接设置无法替换：{error}"));
    }
    Ok(())
}

fn config_path(config_dir: &Path, root: &Path) -> PathBuf {
    config_dir
        .join("agent")
        .join(format!("{}.json", config_stem(root)))
}

fn config_stem(root: &Path) -> String {
    format!("{:x}", Sha256::digest(root_key(root).as_bytes()))
}

fn root_key(root: &Path) -> String {
    let value = root.to_string_lossy().into_owned();
    if cfg!(windows) {
        value.to_lowercase()
    } else {
        value
    }
}

fn secret_target(root: &Path, backend: &str) -> String {
    format!(
        "VerilogVisualizer.Agent.v1.{:x}.{}",
        Sha256::digest(root_key(root).as_bytes()),
        backend
    )
}

#[cfg(windows)]
fn write_secret(root: &Path, backend: &str, secret: &str) -> Result<(), String> {
    use windows_sys::Win32::Security::Credentials::{
        CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
    };
    let mut target = wide(&secret_target(root, backend));
    let mut user = wide("Verilog Visualizer");
    let mut blob = secret.as_bytes().to_vec();
    let size =
        u32::try_from(blob.len()).map_err(|_| "API key 长度超出凭据存储上限。".to_string())?;
    let credential = CREDENTIALW {
        Flags: 0,
        Type: CRED_TYPE_GENERIC,
        TargetName: target.as_mut_ptr(),
        Comment: std::ptr::null_mut(),
        LastWritten: Default::default(),
        CredentialBlobSize: size,
        CredentialBlob: blob.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        AttributeCount: 0,
        Attributes: std::ptr::null_mut(),
        TargetAlias: std::ptr::null_mut(),
        UserName: user.as_mut_ptr(),
    };
    if unsafe { CredWriteW(&credential, 0) } == 0 {
        return Err(credential_error("写入"));
    }
    blob.fill(0);
    Ok(())
}

#[cfg(windows)]
fn read_secret(root: &Path, backend: &str) -> Result<Option<String>, String> {
    use windows_sys::Win32::Security::Credentials::{
        CredFree, CredReadW, CREDENTIALW, CRED_TYPE_GENERIC,
    };
    let target = wide(&secret_target(root, backend));
    let mut credential = std::ptr::null_mut::<CREDENTIALW>();
    if unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut credential) } == 0 {
        let code = unsafe { windows_sys::Win32::Foundation::GetLastError() };
        return if code == 1168 {
            Ok(None)
        } else {
            Err(credential_error("读取"))
        };
    }
    let value = unsafe {
        let size = (*credential).CredentialBlobSize as usize;
        if size > 64 * 1024 || ((*credential).CredentialBlob.is_null() && size != 0) {
            None
        } else {
            let bytes = std::slice::from_raw_parts((*credential).CredentialBlob, size);
            String::from_utf8(bytes.to_vec()).ok()
        }
    };
    unsafe { CredFree(credential.cast()) };
    value
        .map(Some)
        .ok_or_else(|| "Windows 凭据里的 API key 不是有效 UTF-8。".to_string())
}

#[cfg(windows)]
fn delete_secret(root: &Path, backend: &str) -> Result<(), String> {
    use windows_sys::Win32::Security::Credentials::{CredDeleteW, CRED_TYPE_GENERIC};
    let target = wide(&secret_target(root, backend));
    if unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) } == 0 {
        let code = unsafe { windows_sys::Win32::Foundation::GetLastError() };
        if code != 1168 {
            return Err(credential_error("清除"));
        }
    }
    Ok(())
}

#[cfg(windows)]
fn credential_error(action: &str) -> String {
    let code = unsafe { windows_sys::Win32::Foundation::GetLastError() };
    format!("Windows 凭据管理器{action}失败（错误 {code}）。")
}

#[cfg(windows)]
fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(not(windows))]
fn write_secret(_root: &Path, _backend: &str, _secret: &str) -> Result<(), String> {
    Err("当前系统没有可用的安全凭据存储。".to_string())
}

#[cfg(not(windows))]
fn read_secret(_root: &Path, _backend: &str) -> Result<Option<String>, String> {
    Ok(None)
}

#[cfg(not(windows))]
fn delete_secret(_root: &Path, _backend: &str) -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "vv-agent-config-{name}-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ))
    }

    #[cfg(windows)]
    #[test]
    fn settings_round_trip_keeps_backends_and_never_serializes_keys() {
        let dir = temp_root("store");
        let root = temp_root("project");
        let _cleanup = CredentialCleanup {
            root: root.clone(),
            backend: "claude",
            dir: dir.clone(),
        };
        let fixture = "sk-persistence-fixture-do-not-log";
        save_at(
            &dir,
            &root,
            "claude",
            StoredBackend {
                model: Some("claude-test".into()),
                base_url: Some("https://api.anthropic.com".into()),
            },
            KeyChange::Set(fixture.into()),
        )
        .expect("credential fixture should save");
        save_at(
            &dir,
            &root,
            "opencode",
            StoredBackend {
                model: Some("vv-custom/test".into()),
                base_url: Some("https://gateway.example/v1".into()),
            },
            KeyChange::Keep,
        )
        .expect("settings should save");
        let active = active_at(&dir, &root)
            .expect("settings should load")
            .expect("active backend");
        assert_eq!(active.backend, "opencode");
        assert_eq!(active.settings.model.as_deref(), Some("vv-custom/test"));
        let claude = saved_backend_at(&dir, &root, "claude")
            .expect("settings should load")
            .expect("claude settings");
        assert_eq!(claude.api_key.as_deref(), Some(fixture));
        let text = fs::read_to_string(config_path(&dir, &root)).expect("settings file");
        assert!(!text.contains(fixture));
        assert!(!text.contains("apiKey"));
        assert!(!text.contains("permissionMode"));
    }

    #[cfg(windows)]
    struct CredentialCleanup {
        root: PathBuf,
        backend: &'static str,
        dir: PathBuf,
    }

    #[cfg(windows)]
    impl Drop for CredentialCleanup {
        fn drop(&mut self) {
            let _ = delete_secret(&self.root, self.backend);
            let _ = fs::remove_dir_all(&self.dir);
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn unsupported_or_unknown_settings_are_rejected_before_use() {
        let dir = temp_root("invalid-store");
        let root = temp_root("project");
        fs::create_dir_all(dir.join("agent")).expect("fixture dir");
        fs::write(
            config_path(&dir, &root),
            br#"{"version":99,"active":"mock","backends":{}}"#,
        )
        .expect("fixture file");
        assert!(active_at(&dir, &root).is_err());
        fs::write(
            config_path(&dir, &root),
            br#"{"version":1,"active":"unknown","backends":{"unknown":{}}}"#,
        )
        .expect("fixture file");
        assert!(active_at(&dir, &root).is_err());
        fs::remove_dir_all(&dir).ok();
        fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn project_and_backend_credential_targets_are_isolated() {
        let a = temp_root("target-a");
        let b = temp_root("target-b");
        assert_ne!(secret_target(&a, "claude"), secret_target(&b, "claude"));
        assert_ne!(secret_target(&a, "claude"), secret_target(&a, "opencode"));
    }
}
