//! Discord Rich Presence for the desktop app.
//!
//! Talks to the Discord client already running on this PC over its local IPC pipe.
//! If Discord isn't running, `set` returns an error and the frontend retries later.

use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use discord_rich_presence::{
    activity::{Activity, Assets, Button, Timestamps},
    DiscordIpc, DiscordIpcClient,
};
use serde::Deserialize;

#[derive(Deserialize)]
pub struct Payload {
    pub client_id: String,
    pub title: String,
    pub artist: String,
    pub position_s: f64,
    pub duration_s: f64,
    pub playing: bool,
    pub button_label: String,
    pub button_url: String,
    pub large_image: String,
    pub large_text: String,
}

#[derive(Default)]
pub struct Presence {
    inner: Mutex<Option<(String, DiscordIpcClient)>>,
}

fn clip(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}

fn now_s() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

impl Presence {
    /// `None` clears the activity. `Some` shows the song, elapsed time and the join button.
    pub fn set(&self, payload: Option<Payload>) -> Result<(), String> {
        let mut guard = self.inner.lock().map_err(|_| "presence lock poisoned".to_string())?;
        let Some(p) = payload else {
            if let Some((_, client)) = guard.as_mut() {
                let _ = client.clear_activity();
            }
            return Ok(());
        };

        let id = p.client_id.trim().to_string();
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
            return Err("Discord application ID is missing".into());
        }

        let reconnect = match guard.as_ref() {
            Some((current, _)) => current != &id,
            None => true,
        };
        if reconnect {
            if let Some((_, mut old)) = guard.take() {
                let _ = old.close();
            }
            let mut client = DiscordIpcClient::new(&id).map_err(|e| e.to_string())?;
            client.connect().map_err(|_| "Discord is not running".to_string())?;
            *guard = Some((id.clone(), client));
        }

        let title = clip(&p.title, 128);
        let by = clip(&format!("by {}", p.artist), 128);
        let paused = clip(&format!("Paused · {}", p.artist), 128);
        let label = clip(&p.button_label, 32);
        let url = p.button_url.trim().to_string();
        let large_image = p.large_image.trim().to_string();
        let large_text = clip(&p.large_text, 128);

        let mut act = Activity::new().details(&title);
        act = if p.playing && p.duration_s > 0.0 {
            // Discord draws the elapsed/remaining bar from these two timestamps.
            let start = now_s() - p.position_s.max(0.0) as i64;
            let end = start + p.duration_s as i64;
            act.state(&by).timestamps(Timestamps::new().start(start).end(end))
        } else {
            act.state(&paused)
        };

        if !large_image.is_empty() {
            act = act.assets(Assets::new().large_image(&large_image).large_text(&large_text));
        }
        // Discord allows at most two buttons, and only http(s) links.
        if !label.is_empty() && (url.starts_with("https://") || url.starts_with("http://")) {
            act = act.buttons(vec![Button::new(&label, &url)]);
        }

        let (_, client) = guard.as_mut().ok_or("Discord is not connected")?;
        client.set_activity(act).map_err(|_| "Discord rejected the status".to_string())
    }
}
