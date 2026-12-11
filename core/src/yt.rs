use anyhow::{anyhow, Result};
use async_trait::async_trait;
use serde_json::Value;
use tokio::process::Command;

use crate::provider::*;

pub struct YtProvider;

impl YtProvider {
    pub fn new() -> Self {
        Self
    }
}

async fn ytdlp(args: &[&str]) -> Result<Value> {
    let out = Command::new("yt-dlp").args(args).output().await?;
    if !out.status.success() {
        return Err(anyhow!(String::from_utf8_lossy(&out.stderr).into_owned()));
    }
    Ok(serde_json::from_slice(&out.stdout)?)
}

fn to_track(e: &Value) -> Option<Track> {
    let artist = e["artist"]
        .as_str()
        .or(e["uploader"].as_str())
        .or(e["channel"].as_str())
        .unwrap_or("")
        .trim_end_matches(" - Topic")
        .to_string();
    Some(Track {
        id: e["id"].as_str()?.to_string(),
        title: e["title"].as_str()?.to_string(),
        artists: vec![artist],
        album: e["album"].as_str().map(String::from),
        duration_ms: (e["duration"].as_f64().unwrap_or(0.0) * 1000.0) as u64,
        cover: e["thumbnails"]
            .as_array()
            .and_then(|t| t.last())
            .and_then(|t| t["url"].as_str())
            .map(String::from),
    })
}

#[async_trait]
impl Provider for YtProvider {
    fn id(&self) -> &'static str {
        "ytmusic"
    }

    async fn search(&self, query: &str) -> Result<Vec<Track>> {
        let q = format!("ytsearch20:{query}");
        let v = ytdlp(&["-J", "--flat-playlist", &q]).await?;
        Ok(v["entries"]
            .as_array()
            .map(|a| a.iter().filter_map(to_track).collect())
            .unwrap_or_default())
    }

    async fn stream(&self, track_id: &str) -> Result<StreamInfo> {
        let url = format!("https://music.youtube.com/watch?v={track_id}");
        let v = ytdlp(&["-J", "--no-playlist", "-f", "bestaudio", &url]).await?;
        Ok(StreamInfo {
            url: v["url"].as_str().ok_or_else(|| anyhow!("no stream"))?.to_string(),
            codec: v["acodec"].as_str().unwrap_or("unknown").to_string(),
            bitrate_kbps: v["abr"].as_f64().unwrap_or(0.0) as u32,
            expires_at: None,
        })
    }

    async fn lyrics(&self, track: &Track) -> Result<Vec<LyricLine>> {
        Ok(crate::lyrics::LrcLib::new()
            .fetch(track)
            .await?
            .map(|l| l.synced)
            .unwrap_or_default())
    }

    async fn import_playlist(&self, url: &str) -> Result<(String, Vec<Track>)> {
        let v = ytdlp(&["-J", "--flat-playlist", url]).await?;
        let name = v["title"].as_str().unwrap_or("Imported").to_string();
        let tracks = v["entries"]
            .as_array()
            .map(|a| a.iter().filter_map(to_track).collect())
            .unwrap_or_default();
        Ok((name, tracks))
    }
}
