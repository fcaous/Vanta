use anyhow::Result;
use serde::Deserialize;

use crate::provider::{LyricLine, Track};

#[derive(Clone)]
pub struct Lyrics {
    pub source: &'static str,
    pub synced: Vec<LyricLine>,
    pub plain: Option<String>,
}

#[derive(Deserialize)]
struct Hit {
    duration: Option<f64>,
    #[serde(rename = "syncedLyrics")]
    synced: Option<String>,
    #[serde(rename = "plainLyrics")]
    plain: Option<String>,
}

pub struct LrcLib {
    http: reqwest::Client,
}

impl LrcLib {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .user_agent("Vanta/0.1")
            .build()
            .unwrap();
        Self { http }
    }

    pub async fn fetch(&self, t: &Track) -> Result<Option<Lyrics>> {
        let artist = t.artists.first().cloned().unwrap_or_default();
        let title = clean(&t.title);
        let secs = (t.duration_ms / 1000) as f64;

        let exact = self
            .http
            .get("https://lrclib.net/api/get")
            .query(&[
                ("artist_name", artist.as_str()),
                ("track_name", title.as_str()),
                ("duration", &(secs as u64).to_string()),
            ])
            .send()
            .await?;

        if exact.status().is_success() {
            let hit: Hit = exact.json().await?;
            if let Some(l) = build(hit, t.duration_ms) {
                return Ok(Some(l));
            }
        }

        let hits: Vec<Hit> = self
            .http
            .get("https://lrclib.net/api/search")
            .query(&[("track_name", title.as_str()), ("artist_name", artist.as_str())])
            .send()
            .await?
            .json()
            .await?;

        let best = hits
            .into_iter()
            .filter(|h| h.synced.is_some() || h.plain.is_some())
            .min_by(|a, b| {
                let da = (a.duration.unwrap_or(f64::MAX) - secs).abs();
                let db = (b.duration.unwrap_or(f64::MAX) - secs).abs();
                da.partial_cmp(&db).unwrap()
            });

        Ok(best.and_then(|h| build(h, t.duration_ms)))
    }
}

fn build(h: Hit, total_ms: u64) -> Option<Lyrics> {
    let synced = h.synced.as_deref().map(|s| parse_lrc(s, total_ms)).unwrap_or_default();
    if synced.is_empty() && h.plain.is_none() {
        return None;
    }
    Some(Lyrics { source: "lrclib", synced, plain: h.plain })
}

fn clean(title: &str) -> String {
    let mut end = title.len();
    for m in [" (", " [", " - ", " | "] {
        if let Some(i) = title.find(m) {
            end = end.min(i);
        }
    }
    title[..end].trim().to_string()
}

pub fn parse_lrc(raw: &str, total_ms: u64) -> Vec<LyricLine> {
    let mut rows: Vec<(u64, String)> = raw
        .lines()
        .filter_map(|l| {
            let l = l.trim();
            let close = l.find(']')?;
            let (m, s) = l.get(1..close)?.split_once(':')?;
            let ms = (m.parse::<f64>().ok()? * 60_000.0 + s.parse::<f64>().ok()? * 1000.0) as u64;
            Some((ms, l[close + 1..].trim().to_string()))
        })
        .filter(|(_, t)| !t.is_empty())
        .collect();
    rows.sort_by_key(|r| r.0);
    let last_start = rows.last().map(|r| r.0).unwrap_or(0);
    let last_end = total_ms.max(last_start + 4000).min(last_start + 8000);
    let ends: Vec<u64> = rows.iter().skip(1).map(|r| r.0).chain([last_end]).collect();
    rows.into_iter()
        .zip(ends)
        .map(|((start_ms, text), end_ms)| LyricLine { start_ms, end_ms, text })
        .collect()
}
