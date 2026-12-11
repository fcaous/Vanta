use async_trait::async_trait;
use serde::{Deserialize, Serialize};

#[derive(Clone, Serialize, Deserialize)]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artists: Vec<String>,
    pub album: Option<String>,
    pub duration_ms: u64,
    pub cover: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct StreamInfo {
    pub url: String,
    pub codec: String,
    pub bitrate_kbps: u32,
    pub expires_at: Option<i64>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct StreamOption {
    pub url: String,
    pub codec: String,
    pub container: String,
    pub bitrate_kbps: u32,
    #[serde(default)]
    pub sample_rate: Option<u32>,
    #[serde(default)]
    pub bit_depth: Option<u32>,
    #[serde(default)]
    pub lossless: bool,
    #[serde(default)]
    pub loudness_db: Option<f64>,
    #[serde(default)]
    pub expires_at: Option<i64>,
    #[serde(default)]
    pub content_length: Option<u64>,
    /// User-Agent the URL was issued for; the player must send the same one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub user_agent: Option<String>,
    pub source: String,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct LyricLine {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

#[async_trait]
pub trait Provider: Send + Sync {
    fn id(&self) -> &'static str;
    async fn search(&self, query: &str) -> anyhow::Result<Vec<Track>>;
    async fn stream(&self, track_id: &str) -> anyhow::Result<StreamInfo>;
    async fn stream_options(&self, track_id: &str) -> anyhow::Result<Vec<StreamOption>> {
        let s = self.stream(track_id).await?;
        Ok(vec![StreamOption {
            url: s.url,
            codec: s.codec,
            container: "unknown".into(),
            bitrate_kbps: s.bitrate_kbps,
            sample_rate: None,
            bit_depth: None,
            lossless: false,
            loudness_db: None,
            expires_at: s.expires_at,
            content_length: None,
            user_agent: None,
            source: self.id().into(),
        }])
    }
    async fn lyrics(&self, track: &Track) -> anyhow::Result<Vec<LyricLine>>;
    async fn import_playlist(&self, url: &str) -> anyhow::Result<(String, Vec<Track>)>;
}
