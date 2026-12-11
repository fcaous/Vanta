//! yt-dlp as the main way to find a playable stream.
//!
//! The binary is downloaded into the app's data folder the first time it is needed and updated
//! once per launch, so it keeps working when YouTube changes without a new Vanta release.

use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tokio::process::Command;
use tokio::sync::Mutex;
use tokio::time::timeout;
use vanta_core::provider::StreamOption;

const TTL: Duration = Duration::from_secs(30 * 60);

fn asset() -> Option<&'static str> {
    if cfg!(target_os = "windows") {
        Some("yt-dlp.exe")
    } else if cfg!(target_os = "macos") {
        Some("yt-dlp_macos")
    } else if cfg!(target_os = "linux") {
        Some("yt-dlp_linux")
    } else {
        None
    }
}

pub struct YtDlp {
    dir: PathBuf,
    path: Mutex<Option<PathBuf>>,
    cache: Mutex<HashMap<String, (Instant, StreamOption)>>,
}

impl YtDlp {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir, path: Mutex::new(None), cache: Mutex::new(HashMap::new()) }
    }

    fn command(path: &PathBuf) -> Command {
        let mut c = Command::new(path);
        c.kill_on_drop(true);
        #[cfg(windows)]
        c.creation_flags(0x0800_0000); // no console window
        c
    }

    /// Makes sure the binary exists and is current. Done once; later calls return the stored path.
    pub async fn ready(&self) -> Result<PathBuf, String> {
        let mut slot = self.path.lock().await;
        if let Some(p) = slot.as_ref() {
            return Ok(p.clone());
        }
        let name = asset().ok_or("yt-dlp is not available on this platform")?;
        let file = self.dir.join(name);
        let fresh = !file.exists();
        if fresh {
            std::fs::create_dir_all(&self.dir).map_err(|e| format!("can't create {}: {e}", self.dir.display()))?;
            let url = format!("https://github.com/yt-dlp/yt-dlp/releases/latest/download/{name}");
            let http = reqwest::Client::builder().timeout(Duration::from_secs(180)).build().map_err(|e| e.to_string())?;
            let bytes = http
                .get(&url)
                .send()
                .await
                .and_then(|r| r.error_for_status())
                .map_err(|e| format!("couldn't download yt-dlp: {e}"))?
                .bytes()
                .await
                .map_err(|e| format!("couldn't download yt-dlp: {e}"))?;
            let tmp = file.with_extension("part");
            std::fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755));
            }
            std::fs::rename(&tmp, &file).map_err(|e| e.to_string())?;
        } else {
            // Already there: let it update itself. Failing here is fine, the old copy still runs.
            let _ = timeout(Duration::from_secs(25), Self::command(&file).arg("-U").output()).await;
        }
        *slot = Some(file.clone());
        Ok(file)
    }

    async fn run(&self, path: &PathBuf, id: &str, extra: &[&str]) -> Result<Value, String> {
        let url = format!("https://www.youtube.com/watch?v={id}");
        let mut cmd = Self::command(path);
        cmd.args(["-f", "bestaudio/best", "-J", "--no-playlist", "--no-warnings", "--socket-timeout", "10"]);
        cmd.args(extra);
        cmd.arg(&url);
        let out = timeout(Duration::from_secs(30), cmd.output())
            .await
            .map_err(|_| "timed out".to_string())?
            .map_err(|e| format!("couldn't start: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            let line = err.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("failed").trim().to_string();
            return Err(line.chars().take(300).collect());
        }
        serde_json::from_slice(&out.stdout).map_err(|e| format!("bad output: {e}"))
    }

    pub async fn resolve(&self, id: &str) -> Result<StreamOption, String> {
        if let Some((at, o)) = self.cache.lock().await.get(id) {
            if at.elapsed() < TTL {
                return Ok(o.clone());
            }
        }
        let path = self.ready().await?;
        let v = match self.run(&path, id, &[]).await {
            Ok(v) => v,
            // Newer yt-dlp builds can use a JavaScript runtime if one is installed.
            Err(first) => self
                .run(&path, id, &["--js-runtimes", "deno", "--js-runtimes", "node"])
                .await
                .map_err(|second| if second == first { first.clone() } else { format!("{first} / {second}") })?,
        };
        let o = option_from_json(&v)?;
        self.cache.lock().await.insert(id.to_string(), (Instant::now(), o.clone()));
        Ok(o)
    }
}

fn expiry(url: &str) -> i64 {
    url.split(['?', '&'])
        .find_map(|p| p.strip_prefix("expire="))
        .and_then(|v| v.parse().ok())
        .unwrap_or_else(|| SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) + 5 * 3600)
}

pub fn option_from_json(v: &Value) -> Result<StreamOption, String> {
    let pick = |k: &str| v.get(k).or_else(|| v["requested_downloads"].get(0).and_then(|d| d.get(k)));
    let url = pick("url").and_then(|u| u.as_str()).ok_or("yt-dlp returned no stream url")?.to_string();
    let ext = pick("ext").and_then(|e| e.as_str()).unwrap_or("");
    let acodec = pick("acodec").and_then(|e| e.as_str()).unwrap_or("");
    let codec = if acodec.starts_with("opus") {
        "opus"
    } else if acodec.starts_with("mp4a") {
        "aac"
    } else if acodec.starts_with("vorbis") {
        "vorbis"
    } else {
        acodec.split('.').next().unwrap_or("")
    };
    let container = match ext {
        "m4a" | "mp4" => "mp4",
        other => other,
    };
    let ua = pick("http_headers").and_then(|h| h.get("User-Agent")).and_then(|u| u.as_str()).map(|s| s.to_string());
    Ok(StreamOption {
        url: url.clone(),
        codec: codec.into(),
        container: container.into(),
        bitrate_kbps: pick("abr").and_then(|b| b.as_f64()).unwrap_or(0.0).round() as u32,
        sample_rate: pick("asr").and_then(|b| b.as_u64()).map(|x| x as u32),
        bit_depth: None,
        lossless: false,
        loudness_db: None,
        expires_at: Some(expiry(&url)),
        content_length: pick("filesize").and_then(|b| b.as_u64()).or_else(|| pick("filesize_approx").and_then(|b| b.as_f64()).map(|f| f as u64)),
        user_agent: ua,
        source: "youtube".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_format() {
        let v: Value = serde_json::json!({
            "url": "https://rr1.googlevideo.com/videoplayback?expire=1999999999&x=1",
            "ext": "m4a", "acodec": "mp4a.40.2", "abr": 129.5, "asr": 44100, "filesize": 3400000,
            "http_headers": { "User-Agent": "Mozilla/5.0 test" }
        });
        let o = option_from_json(&v).unwrap();
        assert_eq!(o.codec, "aac");
        assert_eq!(o.container, "mp4");
        assert_eq!(o.bitrate_kbps, 130);
        assert_eq!(o.expires_at, Some(1999999999));
        assert_eq!(o.user_agent.as_deref(), Some("Mozilla/5.0 test"));
    }

    #[test]
    fn needs_a_url() {
        assert!(option_from_json(&serde_json::json!({ "ext": "m4a" })).is_err());
    }
}
