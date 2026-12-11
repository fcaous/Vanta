use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{anyhow, Result};
use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::lyrics::LrcLib;
use crate::provider::{LyricLine, Provider, StreamInfo, StreamOption, Track};

const SONGS_FILTER: &str = "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D";

#[derive(Clone, Serialize, Deserialize)]
pub struct ClientProfile {
    pub name: String,
    pub version: String,
    pub name_id: u32,
    pub user_agent: String,
    #[serde(default)]
    pub extra: Value,
}

#[derive(Clone)]
pub struct Fallback {
    pub base: String,
    pub key: String,
}

pub fn default_stream_clients() -> Vec<ClientProfile> {
    vec![
        // Apple Vision Pro app. Returns plain stream URLs without a proof-of-origin token.
        // ANDROID_VR and IOS below now need that token for most videos, so they are only a backup.
        ClientProfile {
            name: "VISIONOS".into(),
            version: "1.02".into(),
            name_id: 101,
            user_agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15".into(),
            extra: json!({
                "deviceMake": "Apple",
                "deviceModel": "RealityDevice17,1",
                "osName": "visionOS",
                "osVersion": "26.5.23O471"
            }),
        },
        ClientProfile {
            name: "ANDROID_VR".into(),
            version: "1.65.10".into(),
            name_id: 28,
            user_agent: "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip".into(),
            extra: json!({
                "deviceMake": "Oculus",
                "deviceModel": "Quest 3",
                "osName": "Android",
                "osVersion": "12L",
                "androidSdkVersion": 32
            }),
        },
        ClientProfile {
            name: "IOS".into(),
            version: "20.10.4".into(),
            name_id: 5,
            user_agent: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)".into(),
            extra: json!({
                "deviceMake": "Apple",
                "deviceModel": "iPhone16,2",
                "osName": "iPhone",
                "osVersion": "18.3.2.22D82"
            }),
        },
    ]
}

pub fn default_music_client() -> ClientProfile {
    ClientProfile {
        name: "WEB_REMIX".into(),
        version: "1.20250310.01.00".into(),
        name_id: 67,
        user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0".into(),
        extra: json!({}),
    }
}

#[derive(Clone)]
pub struct InnerTube {
    http: reqwest::Client,
    stream_clients: Vec<ClientProfile>,
    music: ClientProfile,
    fallback: Option<Fallback>,
}

impl InnerTube {
    pub fn new() -> Self {
        Self {
            http: reqwest::Client::builder()
                .connect_timeout(Duration::from_secs(5))
                .timeout(Duration::from_secs(10))
                .build()
                .unwrap_or_else(|_| reqwest::Client::new()),
            stream_clients: default_stream_clients(),
            music: default_music_client(),
            fallback: None,
        }
    }

    pub fn set_stream_clients(&mut self, clients: Vec<ClientProfile>) {
        if !clients.is_empty() {
            self.stream_clients = clients;
        }
    }

    pub fn set_music_client(&mut self, client: ClientProfile) {
        self.music = client;
    }

    pub fn set_fallback(&mut self, base: String, key: String) {
        self.fallback = if base.is_empty() { None } else { Some(Fallback { base, key }) };
    }

    async fn post(&self, host: &str, endpoint: &str, c: &ClientProfile, mut body: Value) -> Result<Value> {
        body["context"] = context(c);
        let url = format!("https://{host}/youtubei/v1/{endpoint}?prettyPrint=false");
        let mut req = self
            .http
            .post(url)
            .header("User-Agent", &c.user_agent)
            .header("X-YouTube-Client-Name", c.name_id.to_string())
            .header("X-YouTube-Client-Version", &c.version);
        if host == "music.youtube.com" {
            req = req
                .header("Origin", "https://music.youtube.com")
                .header("Referer", "https://music.youtube.com/");
        }
        Ok(req.json(&body).send().await?.error_for_status()?.json().await?)
    }

    async fn probe(&self, url: &str, ua: &str, size: u64) -> bool {
        let (from, to) = if size > 3_000_000 { (2_500_000u64, 2_500_001u64) } else { (0, 1) };
        match self
            .http
            .get(url)
            .header("User-Agent", ua)
            .header("Range", format!("bytes={from}-{to}"))
            .timeout(Duration::from_secs(5))
            .send()
            .await
        {
            Ok(r) => r.status().is_success(),
            Err(_) => false,
        }
    }

    async fn try_options(&self, c: &ClientProfile, id: &str) -> Result<Vec<StreamOption>> {
        let body = json!({ "videoId": id, "contentCheckOk": true, "racyCheckOk": true });
        let v = self.post("youtubei.googleapis.com", "player", c, body).await?;
        let status = v["playabilityStatus"]["status"].as_str().unwrap_or("UNKNOWN");
        if status != "OK" {
            return Err(anyhow!("{} {}", c.name, status));
        }
        let mut options = options_from_player(&v, "youtube");
        for o in options.iter_mut() {
            o.user_agent = Some(c.user_agent.clone());
        }
        for o in options.iter().take(2) {
            if self.probe(&o.url, &c.user_agent, o.content_length.unwrap_or(0)).await {
                return Ok(options);
            }
        }
        Err(anyhow!("{}: streams rejected", c.name))
    }

    async fn try_client(&self, c: &ClientProfile, id: &str) -> Result<StreamInfo> {
        let body = json!({ "videoId": id, "contentCheckOk": true, "racyCheckOk": true });
        let v = self.post("youtubei.googleapis.com", "player", c, body).await?;
        let status = v["playabilityStatus"]["status"].as_str().unwrap_or("UNKNOWN");
        if status != "OK" {
            let reason = v["playabilityStatus"]["reason"].as_str().unwrap_or("");
            return Err(anyhow!("{} {}: {} {}", c.name, status, reason, ""));
        }
        let formats = v
            .pointer("/streamingData/adaptiveFormats")
            .and_then(Value::as_array)
            .ok_or_else(|| anyhow!("{}: no formats", c.name))?;
        let mut audio: Vec<&Value> = formats.iter().filter(|f| is_audio_with_url(f)).collect();
        audio.sort_by_key(|f| std::cmp::Reverse((is_mp4(f), f["bitrate"].as_u64().unwrap_or(0))));
        let ttl = v
            .pointer("/streamingData/expiresInSeconds")
            .and_then(Value::as_str)
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(21_000);
        for f in audio.into_iter().take(3) {
            let url = f["url"].as_str().unwrap_or_default();
            let size = f["contentLength"].as_str().and_then(|s| s.parse().ok()).unwrap_or(0);
            if self.probe(url, &c.user_agent, size).await {
                return Ok(StreamInfo {
                    url: url.to_string(),
                    codec: f["mimeType"].as_str().unwrap_or("audio").to_string(),
                    bitrate_kbps: (f["bitrate"].as_u64().unwrap_or(0) / 1000) as u32,
                    expires_at: Some(now() + ttl),
                });
            }
        }
        Err(anyhow!("{}: streams rejected", c.name))
    }
}

pub fn options_from_player(v: &Value, source: &str) -> Vec<StreamOption> {
    let loudness = v.pointer("/playerConfig/audioConfig/loudnessDb").and_then(Value::as_f64);
    let ttl = v
        .pointer("/streamingData/expiresInSeconds")
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(21_000);
    let expires = now() + ttl;
    let mut out: Vec<StreamOption> = v
        .pointer("/streamingData/adaptiveFormats")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter(|f| is_audio_with_url(f)).map(|f| {
            let mime = f["mimeType"].as_str().unwrap_or("");
            let container = mime.split(';').next().unwrap_or("").trim_start_matches("audio/").to_string();
            let codec = if mime.contains("opus") {
                "opus"
            } else if mime.contains("mp4a") {
                "aac"
            } else if mime.contains("vorbis") {
                "vorbis"
            } else if mime.contains("flac") {
                "flac"
            } else {
                "unknown"
            };
            let bitrate = f["averageBitrate"].as_u64().or(f["bitrate"].as_u64()).unwrap_or(0);
            StreamOption {
                url: f["url"].as_str().unwrap_or_default().to_string(),
                codec: codec.into(),
                container,
                bitrate_kbps: (bitrate / 1000) as u32,
                sample_rate: f["audioSampleRate"].as_str().and_then(|s| s.parse().ok()),
                bit_depth: None,
                lossless: codec == "flac",
                loudness_db: loudness,
                expires_at: Some(expires),
                content_length: f["contentLength"].as_str().and_then(|s| s.parse().ok()),
                user_agent: None,
                source: source.into(),
            }
        }).collect())
        .unwrap_or_default();
    out.sort_by_key(|o| std::cmp::Reverse((o.bitrate_kbps, o.container == "mp4")));
    out
}

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

fn context(c: &ClientProfile) -> Value {
    let mut client = json!({
        "clientName": c.name,
        "clientVersion": c.version,
        "hl": "en",
        "gl": "US"
    });
    if let (Some(dst), Some(src)) = (client.as_object_mut(), c.extra.as_object()) {
        for (k, v) in src {
            dst.insert(k.clone(), v.clone());
        }
    }
    json!({ "client": client })
}

fn is_audio_with_url(f: &Value) -> bool {
    f["mimeType"].as_str().map_or(false, |m| m.starts_with("audio/")) && f["url"].is_string()
}

fn is_mp4(f: &Value) -> bool {
    f["mimeType"].as_str().map_or(false, |m| m.starts_with("audio/mp4"))
}

pub fn parse_clock(s: &str) -> Option<u64> {
    let parts: Vec<&str> = s.trim().split(':').collect();
    if parts.len() < 2 || parts.len() > 3 {
        return None;
    }
    let mut total = 0u64;
    for p in parts {
        total = total * 60 + p.parse::<u64>().ok()?;
    }
    Some(total * 1000)
}

fn runs(r: &Value, col: usize) -> Vec<String> {
    r.get("flexColumns")
        .and_then(|c| c.get(col))
        .and_then(|c| c.pointer("/musicResponsiveListItemFlexColumnRenderer/text/runs"))
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|x| x["text"].as_str().map(String::from)).collect())
        .unwrap_or_default()
}

fn item(r: &Value) -> Option<Track> {
    let id = r
        .pointer("/playlistItemData/videoId")
        .and_then(Value::as_str)
        .or_else(|| {
            r.pointer("/overlay/musicItemThumbnailOverlayRenderer/content/musicPlayButtonRenderer/playNavigationEndpoint/watchEndpoint/videoId")
                .and_then(Value::as_str)
        })?;
    let title = runs(r, 0).into_iter().next()?;
    let mut meta: Vec<String> = runs(r, 1).into_iter().filter(|s| s.trim() != "\u{2022}").collect();
    if matches!(meta.first().map(String::as_str), Some("Song") | Some("Video")) {
        meta.remove(0);
    }
    let duration_ms = meta.last().and_then(|s| parse_clock(s)).unwrap_or(0);
    if duration_ms > 0 {
        meta.pop();
    }
    let artist = meta.first().cloned().unwrap_or_default();
    let album = meta.get(1).cloned();
    let cover = r
        .pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails")
        .and_then(Value::as_array)
        .and_then(|a| a.last())
        .and_then(|t| t["url"].as_str())
        .map(String::from);
    Some(Track { id: id.to_string(), title, artists: vec![artist], album, duration_ms, cover })
}

fn collect(v: &Value, out: &mut Vec<Track>) {
    match v {
        Value::Object(m) => {
            if let Some(r) = m.get("musicResponsiveListItemRenderer") {
                if let Some(t) = item(r) {
                    out.push(t);
                }
            }
            for x in m.values() {
                collect(x, out);
            }
        }
        Value::Array(a) => {
            for x in a {
                collect(x, out);
            }
        }
        _ => {}
    }
}

fn find_title(v: &Value) -> Option<String> {
    match v {
        Value::Object(m) => {
            for key in ["musicResponsiveHeaderRenderer", "musicDetailHeaderRenderer", "musicEditablePlaylistDetailHeaderRenderer"] {
                if let Some(t) = m.get(key).and_then(|h| h.pointer("/title/runs/0/text")).and_then(Value::as_str) {
                    return Some(t.to_string());
                }
            }
            m.values().find_map(find_title)
        }
        Value::Array(a) => a.iter().find_map(find_title),
        _ => None,
    }
}

fn playlist_id(url: &str) -> String {
    url.split(['?', '&'])
        .find_map(|p| p.strip_prefix("list="))
        .unwrap_or(url)
        .trim()
        .to_string()
}

#[async_trait]
impl Provider for InnerTube {
    fn id(&self) -> &'static str {
        "innertube"
    }

    async fn search(&self, query: &str) -> Result<Vec<Track>> {
        let v = self
            .post("music.youtube.com", "search", &self.music, json!({ "query": query, "params": SONGS_FILTER }))
            .await?;
        let mut out = Vec::new();
        collect(&v, &mut out);
        let mut seen = std::collections::HashSet::new();
        out.retain(|t| seen.insert(t.id.clone()));
        Ok(out)
    }

    async fn stream(&self, track_id: &str) -> Result<StreamInfo> {
        let mut last = String::new();
        for c in &self.stream_clients {
            match self.try_client(c, track_id).await {
                Ok(s) => return Ok(s),
                Err(e) => last = e.to_string(),
            }
        }
        if let Some(fb) = &self.fallback {
            return Ok(StreamInfo {
                url: format!("{}/stream/{}?key={}", fb.base.trim_end_matches('/'), track_id, fb.key),
                codec: "audio".into(),
                bitrate_kbps: 0,
                expires_at: None,
            });
        }
        Err(anyhow!("no playable stream: {last}"))
    }

    async fn stream_options(&self, track_id: &str) -> Result<Vec<StreamOption>> {
        let mut last = Vec::new();
        for c in &self.stream_clients {
            match self.try_options(c, track_id).await {
                Ok(o) => return Ok(o),
                Err(e) => last.push(e.to_string()),
            }
        }
        let last = last.join("; ");
        if let Some(fb) = &self.fallback {
            return Ok(vec![StreamOption {
                url: format!("{}/stream/{}?key={}", fb.base.trim_end_matches('/'), track_id, fb.key),
                codec: "unknown".into(),
                container: "unknown".into(),
                bitrate_kbps: 0,
                sample_rate: None,
                bit_depth: None,
                lossless: false,
                loudness_db: None,
                expires_at: None,
                content_length: None,
                user_agent: None,
                source: "fallback".into(),
            }]);
        }
        Err(anyhow!("no playable stream: {last}"))
    }

    async fn lyrics(&self, track: &Track) -> Result<Vec<LyricLine>> {
        Ok(LrcLib::new().fetch(track).await?.map(|l| l.synced).unwrap_or_default())
    }

    async fn import_playlist(&self, url: &str) -> Result<(String, Vec<Track>)> {
        let id = playlist_id(url);
        let browse = if id.starts_with("VL") { id } else { format!("VL{id}") };
        let v = self
            .post("music.youtube.com", "browse", &self.music, json!({ "browseId": browse }))
            .await?;
        let mut tracks = Vec::new();
        collect(&v, &mut tracks);
        let mut seen = std::collections::HashSet::new();
        tracks.retain(|t| seen.insert(t.id.clone()));
        Ok((find_title(&v).unwrap_or_else(|| "Imported playlist".into()), tracks))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clock() {
        assert_eq!(parse_clock("3:45"), Some(225_000));
        assert_eq!(parse_clock("1:02:03"), Some(3_723_000));
        assert_eq!(parse_clock("Mira Vale"), None);
    }

    #[test]
    fn playlist_ids() {
        assert_eq!(playlist_id("https://music.youtube.com/playlist?list=PL123abc&si=x"), "PL123abc");
        assert_eq!(playlist_id("PL123abc"), "PL123abc");
    }

    #[test]
    fn parses_song_row() {
        let v = json!({
            "contents": [{ "musicResponsiveListItemRenderer": {
                "playlistItemData": { "videoId": "abc12345678" },
                "thumbnail": { "musicThumbnailRenderer": { "thumbnail": { "thumbnails": [{ "url": "a" }, { "url": "b" }] } } },
                "flexColumns": [
                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Slow Hours" }] } } },
                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [
                        { "text": "Song" }, { "text": " \u{2022} " }, { "text": "Mira Vale" }, { "text": " \u{2022} " },
                        { "text": "Slow Hours" }, { "text": " \u{2022} " }, { "text": "3:34" }
                    ] } } }
                ]
            } }]
        });
        let mut out = Vec::new();
        collect(&v, &mut out);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].id, "abc12345678");
        assert_eq!(out[0].title, "Slow Hours");
        assert_eq!(out[0].artists[0], "Mira Vale");
        assert_eq!(out[0].album.as_deref(), Some("Slow Hours"));
        assert_eq!(out[0].duration_ms, 214_000);
        assert_eq!(out[0].cover.as_deref(), Some("b"));
    }

    #[test]
    fn player_formats_become_options() {
        let v = json!({
            "playerConfig": { "audioConfig": { "loudnessDb": 3.4 } },
            "streamingData": { "expiresInSeconds": "21540", "adaptiveFormats": [
                { "mimeType": "video/mp4; codecs=\"avc1.4d401f\"", "url": "v", "bitrate": 900000 },
                { "mimeType": "audio/mp4; codecs=\"mp4a.40.2\"", "url": "a1", "averageBitrate": 129000, "bitrate": 130000, "audioSampleRate": "44100", "contentLength": "3400000" },
                { "mimeType": "audio/webm; codecs=\"opus\"", "url": "a2", "averageBitrate": 135000, "bitrate": 160000, "audioSampleRate": "48000" },
                { "mimeType": "audio/webm; codecs=\"opus\"", "bitrate": 50000 }
            ] }
        });
        let o = options_from_player(&v, "youtube");
        assert_eq!(o.len(), 2);
        assert_eq!(o[0].url, "a2");
        assert_eq!(o[0].codec, "opus");
        assert_eq!(o[0].bitrate_kbps, 135);
        assert_eq!(o[0].sample_rate, Some(48000));
        assert_eq!(o[1].codec, "aac");
        assert_eq!(o[1].container, "mp4");
        assert_eq!(o[1].content_length, Some(3_400_000));
        assert_eq!(o[1].loudness_db, Some(3.4));
        assert!(!o[1].lossless);
    }

    #[test]
    fn context_merges_extra() {
        let c = &default_stream_clients()[0];
        let ctx = context(c);
        assert_eq!(ctx["client"]["clientName"], "ANDROID_VR");
        assert_eq!(ctx["client"]["androidSdkVersion"], 32);
    }
}
