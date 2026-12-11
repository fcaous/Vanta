const codecOf = (a) => {
  const c = String(a ?? "").toLowerCase();
  if (c.startsWith("opus")) return "opus";
  if (c.startsWith("mp4a")) return "aac";
  if (c.startsWith("vorbis")) return "vorbis";
  if (c.startsWith("flac")) return "flac";
  if (c.startsWith("alac")) return "alac";
  if (c.startsWith("mp3") || c.startsWith("mp4a.40.34")) return "mp3";
  return "unknown";
};

export function toOptions(info) {
  const loudness = typeof info.loudness === "number" ? info.loudness : null;
  return (info.formats ?? [])
    .filter((f) => f.acodec && f.acodec !== "none" && (!f.vcodec || f.vcodec === "none") && f.format_id)
    .map((f) => {
      const codec = codecOf(f.acodec);
      return {
        itag: String(f.format_id),
        codec,
        container: f.ext === "m4a" ? "mp4" : (f.ext ?? "unknown"),
        bitrate_kbps: Math.round(f.abr ?? f.tbr ?? 0),
        sample_rate: f.asr ?? null,
        lossless: codec === "flac" || codec === "alac",
        loudness_db: loudness,
      };
    })
    .sort((a, b) => b.bitrate_kbps - a.bitrate_kbps);
}
