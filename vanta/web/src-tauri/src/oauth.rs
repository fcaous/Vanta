//! One-shot loopback listener for "Sign in with Google".
//!
//! The app opens the system browser, Google/Supabase redirect back to
//! `http://127.0.0.1:<port>/callback?code=...`, and this module catches that single request,
//! shows a "you can close this tab" page, and hands the request target back to the UI.
//! The code is useless without the PKCE verifier that never leaves the app.

use std::sync::Arc;
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::{Mutex, Notify};

#[derive(Default)]
pub struct OAuthLoop {
    listener: Mutex<Option<TcpListener>>,
    cancel: Arc<Notify>,
}

const PAGE: &str = "<!doctype html><html><head><meta charset=utf-8><title>Vanta</title>\
<meta name=viewport content='width=device-width,initial-scale=1'></head>\
<body style=\"margin:0;min-height:100vh;display:grid;place-items:center;background:#07070a;color:#fff;font-family:system-ui,'Segoe UI',sans-serif;text-align:center\">\
<div><div style='letter-spacing:.28em;font-weight:800;font-size:15px'>VANTA</div>\
<h1 style='font-size:26px;margin:22px 0 8px'>You're signed in</h1>\
<p style='color:#a6a6b3;margin:0'>You can close this tab and go back to Vanta.</p></div></body></html>";

fn http(status: &str, body: &str) -> String {
    format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

/// `GET /callback?code=x HTTP/1.1` -> `/callback?code=x`
fn target(head: &str) -> Option<&str> {
    let line = head.lines().next()?;
    let mut it = line.split_whitespace();
    if it.next()? != "GET" {
        return None;
    }
    it.next()
}

impl OAuthLoop {
    /// Binds a free port on the loopback interface only and returns it.
    pub async fn begin(&self) -> Result<u16, String> {
        let l = TcpListener::bind(("127.0.0.1", 0)).await.map_err(|e| e.to_string())?;
        let port = l.local_addr().map_err(|e| e.to_string())?.port();
        *self.listener.lock().await = Some(l); // replaces (and closes) any earlier attempt
        Ok(port)
    }

    /// Waits for the browser to come back. Returns the request target, e.g. `/callback?code=...`.
    pub async fn finish(&self, wait: Duration) -> Result<String, String> {
        let l = self.listener.lock().await.take().ok_or("no sign-in in progress")?;
        let cancel = self.cancel.clone();
        let run = async {
            loop {
                let (mut s, _) = l.accept().await.map_err(|e| e.to_string())?;
                let mut buf = vec![0u8; 8192];
                let n = match tokio::time::timeout(Duration::from_secs(5), s.read(&mut buf)).await {
                    Ok(Ok(n)) => n,
                    _ => continue,
                };
                let head = String::from_utf8_lossy(&buf[..n]).into_owned();
                match target(&head) {
                    Some(t) if t.starts_with("/callback") && (t.contains("code=") || t.contains("error")) => {
                        let _ = s.write_all(http("200 OK", PAGE).as_bytes()).await;
                        let _ = s.shutdown().await;
                        return Ok::<String, String>(t.to_string());
                    }
                    _ => {
                        // favicon requests, port scanners, anything else
                        let _ = s.write_all(http("404 Not Found", "Not found").as_bytes()).await;
                    }
                }
            }
        };
        tokio::select! {
            r = run => r,
            _ = tokio::time::sleep(wait) => Err("Sign-in timed out. Try again.".into()),
            _ = cancel.notified() => Err("cancelled".into()),
        }
    }

    pub fn cancel(&self) {
        self.cancel.notify_waiters();
    }
}

/// Opens an http(s) link in the user's default browser.
pub fn open_url(url: &str) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://127.0.0.1")) {
        return Err("refusing to open that link".into());
    }
    #[cfg(target_os = "windows")]
    let r = {
        use std::os::windows::process::CommandExt;
        // rundll32 takes the URL as one argument, so `&` in OAuth URLs is not treated as a command separator.
        std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).creation_flags(0x0800_0000).spawn()
    };
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(url).spawn();
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(url).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}
