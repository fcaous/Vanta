use std::sync::Mutex;
use std::time::Duration;

use tauri::{Manager, State};
use vanta_core::innertube::{ClientProfile, InnerTube};
use vanta_core::provider::{LyricLine, Provider, StreamOption, Track};

mod discord;
mod oauth;
mod ytdlp;

use std::sync::Arc;

type Engine = Mutex<InnerTube>;

fn engine(state: &State<'_, Engine>) -> InnerTube {
    state.lock().unwrap().clone()
}

#[tauri::command]
async fn discord_set(state: State<'_, Arc<discord::Presence>>, payload: Option<discord::Payload>) -> Result<(), String> {
    let presence = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || presence.set(payload))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn search(state: State<'_, Engine>, query: String) -> Result<Vec<Track>, String> {
    engine(&state).search(&query).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn stream_url(state: State<'_, Engine>, id: String) -> Result<String, String> {
    engine(&state).stream(&id).await.map(|s| s.url).map_err(|e| e.to_string())
}

#[tauri::command]
async fn stream_options(state: State<'_, Engine>, tool: State<'_, ytdlp::YtDlp>, id: String) -> Result<Vec<StreamOption>, String> {
    // yt-dlp first. If it fails, try the built-in YouTube client and report both reasons.
    let mut why = Vec::new();
    match tool.resolve(&id).await {
        Ok(o) => return Ok(vec![o]),
        Err(e) => why.push(format!("yt-dlp: {e}")),
    }
    match engine(&state).stream_options(&id).await {
        Ok(o) => Ok(o),
        Err(e) => {
            why.push(e.to_string());
            Err(why.join(" | "))
        }
    }
}

#[tauri::command]
async fn lyrics(state: State<'_, Engine>, track: Track) -> Result<Vec<LyricLine>, String> {
    engine(&state).lyrics(&track).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn import_playlist(state: State<'_, Engine>, url: String) -> Result<(String, Vec<Track>), String> {
    engine(&state).import_playlist(&url).await.map_err(|e| e.to_string())
}

#[tauri::command]
fn set_stream_clients(state: State<'_, Engine>, clients: Vec<ClientProfile>) {
    state.lock().unwrap().set_stream_clients(clients);
}

#[tauri::command]
fn set_fallback(state: State<'_, Engine>, base: String, key: String) {
    state.lock().unwrap().set_fallback(base, key);
}


#[tauri::command]
async fn oauth_begin(state: State<'_, oauth::OAuthLoop>) -> Result<u16, String> {
    state.begin().await
}

#[tauri::command]
async fn oauth_finish(state: State<'_, oauth::OAuthLoop>) -> Result<String, String> {
    state.finish(Duration::from_secs(300)).await
}

#[tauri::command]
fn oauth_cancel(state: State<'_, oauth::OAuthLoop>) {
    state.cancel();
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    oauth::open_url(&url)
}

const CHUNK: u64 = 2 * 1024 * 1024;

fn unescape(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = s.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn reply(status: u16, body: Vec<u8>, extra: &[(&str, String)]) -> tauri::http::Response<std::borrow::Cow<'static, [u8]>> {
    let mut r = tauri::http::Response::builder()
        .status(status)
        .header("Access-Control-Allow-Origin", "*")
        .header("Access-Control-Allow-Headers", "range, content-type")
        .header("Access-Control-Expose-Headers", "content-length, content-range, accept-ranges")
        .header("Accept-Ranges", "bytes");
    for (k, v) in extra {
        r = r.header(*k, v.as_str());
    }
    r.body(std::borrow::Cow::Owned(body)).unwrap()
}

/// Streams audio for the webview. The URL is `<scheme>://localhost/<percent-encoded "user-agent||upstream-url">`.
/// YouTube ties each stream URL to the client that asked for it, so the webview cannot fetch it directly.
async fn proxy(http: reqwest::Client, req: tauri::http::Request<Vec<u8>>) -> tauri::http::Response<std::borrow::Cow<'static, [u8]>> {
    if req.method() == tauri::http::Method::OPTIONS {
        return reply(204, Vec::new(), &[]);
    }
    let raw = unescape(req.uri().path().trim_start_matches('/'));
    let Some((ua, url)) = raw.split_once("||") else {
        return reply(400, b"bad request".to_vec(), &[]);
    };
    if !url.starts_with("https://") {
        return reply(400, b"bad url".to_vec(), &[]);
    }
    let range = req.headers().get("range").and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("bytes=")).map(|v| {
        let (a, b) = v.split_once('-').unwrap_or((v, ""));
        let start = a.parse::<u64>().unwrap_or(0);
        let end = b.parse::<u64>().ok().map(|e| e.min(start + CHUNK - 1)).unwrap_or(start + CHUNK - 1);
        (start, end)
    });
    let mut up = http.get(url).header("User-Agent", ua);
    if let Some((s, e)) = range {
        up = up.header("Range", format!("bytes={s}-{e}"));
    }
    let resp = match up.send().await {
        Ok(r) => r,
        Err(e) => return reply(502, e.to_string().into_bytes(), &[]),
    };
    let status = resp.status().as_u16();
    let mut extra: Vec<(&str, String)> = Vec::new();
    if let Some(t) = resp.headers().get("content-type").and_then(|v| v.to_str().ok()) {
        extra.push(("Content-Type", t.to_string()));
    }
    if let Some(r) = resp.headers().get("content-range").and_then(|v| v.to_str().ok()) {
        extra.push(("Content-Range", r.to_string()));
    }
    match resp.bytes().await {
        Ok(b) => reply(status, b.to_vec(), &extra),
        Err(e) => reply(502, e.to_string().into_bytes(), &[]),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let http = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(25))
        .build()
        .expect("http client");
    tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("vanta", move |_ctx, request, responder| {
            let http = http.clone();
            tauri::async_runtime::spawn(async move {
                responder.respond(proxy(http, request).await);
            });
        })
        .manage(Mutex::new(InnerTube::new()))
        .manage(oauth::OAuthLoop::default())
        .manage(Arc::new(discord::Presence::default()))
        .setup(|app| {
            let dir = app.path().app_local_data_dir().unwrap_or_else(|_| std::env::temp_dir()).join("bin");
            app.manage(ytdlp::YtDlp::new(dir));
            // Download or update yt-dlp in the background so the first song isn't waiting on it.
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let _ = handle.state::<ytdlp::YtDlp>().ready().await;
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            search,
            stream_url,
            stream_options,
            lyrics,
            import_playlist,
            set_stream_clients,
            set_fallback,
            oauth_begin,
            oauth_finish,
            oauth_cancel,
            open_url,
            discord_set
        ])
        .run(tauri::generate_context!())
        .expect("failed to start Vanta");
}
