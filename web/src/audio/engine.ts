import { probeUrl, type Probed } from "./probe";
import { describe, netClass, normGain, pickStream, tierBelow, tierForKbps, type Picked, type QualityId, type StreamOption, type TierId } from "./quality";

export type TrackRef = { id: string; title?: string; artist?: string; duration?: number };
export type EngineState = "idle" | "loading" | "playing" | "paused" | "buffering" | "error";

export type Delivered = {
  option: StreamOption;
  probed: Probed | null;
  requested: QualityId;
  degraded: boolean;
  reason?: string;
  label: string;
  lossless: boolean;
  kbps: number;
  verified: boolean;
};

export type ResolveFn = (track: TrackRef, ctx: { quality: QualityId; attempt: number }) => Promise<StreamOption[]>;

type Events = {
  time: (t: number, d: number) => void;
  state: (s: EngineState) => void;
  quality: (d: Delivered) => void;
  advance: (id: string) => void;
  ended: () => void;
  needNext: () => void;
  error: (msg: string) => void;
};

class Deck {
  track: TrackRef | null = null;
  options: StreamOption[] = [];
  pick: Picked | null = null;
  delivered: Delivered | null = null;
  ready = false;
  failures = 0;
  bad = new Set<string>();
  constructor(public el: HTMLAudioElement) {}
  reset() {
    this.track = null;
    this.options = [];
    this.pick = null;
    this.delivered = null;
    this.ready = false;
    this.failures = 0;
    this.bad.clear();
    this.el.pause();
    this.el.removeAttribute("src");
    this.el.load();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// Tauri rejects with plain strings, so read those too instead of hiding the real reason.
const errText = (e: unknown): string => {
  if (e instanceof Error) return e.message;
  if (typeof e === "string" && e) return e;
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" && m ? m : "could not load";
};

function waitReady(el: HTMLAudioElement, level: number, ms = 9000) {
  return new Promise<void>((resolve, reject) => {
    if (el.readyState >= level) return resolve();
    const done = (err?: Error) => {
      clearTimeout(timer);
      el.removeEventListener(level >= 3 ? "canplay" : "loadeddata", ok);
      el.removeEventListener("error", bad);
      err ? reject(err) : resolve();
    };
    const ok = () => done();
    const bad = () => done(new Error(`media error ${el.error?.code ?? ""}`));
    const timer = setTimeout(() => done(new Error("timeout")), ms);
    el.addEventListener(level >= 3 ? "canplay" : "loadeddata", ok);
    el.addEventListener("error", bad);
  });
}

export class AudioEngine {
  private decks: [Deck, Deck];
  private active = 0;
  private listeners: { [K in keyof Events]?: Set<Events[K]> } = {};
  private state: EngineState = "idle";
  private timer: ReturnType<typeof setInterval> | null = null;
  private token = 0;
  private lastTime = 0;
  private neededNext = false;
  private fade: { from: Deck; to: Deck; start: number; dur: number; swap: boolean } | null = null;
  private stalls: number[] = [];
  private cap: TierId | undefined;
  private wantPlaying = false;
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private swapping = false;
  quality: QualityId = "auto";
  crossfade = 0;
  normalize = true;
  volume = 1;

  constructor(
    private resolve: ResolveFn,
    private env: { createAudio?: () => HTMLAudioElement; now?: () => number } = {},
  ) {
    const make = () => {
      const el = this.env.createAudio ? this.env.createAudio() : new Audio();
      el.preload = "auto";
      return new Deck(el);
    };
    this.decks = [make(), make()];
    this.decks.forEach((d) => this.wire(d));
    this.timer = setInterval(() => this.tick(), 25);
  }

  private now() {
    return this.env.now ? this.env.now() : performance.now();
  }

  on<K extends keyof Events>(k: K, fn: Events[K]) {
    (this.listeners[k] ??= new Set<Events[K]>() as never).add(fn as never);
    return () => (this.listeners[k] as Set<Events[K]>).delete(fn);
  }

  private emit<K extends keyof Events>(k: K, ...a: Parameters<Events[K]>) {
    (this.listeners[k] as Set<(...x: unknown[]) => void> | undefined)?.forEach((f) => f(...(a as unknown[])));
  }

  private setState(s: EngineState) {
    if (this.state === s) return;
    this.state = s;
    this.emit("state", s);
  }

  private get deck() {
    return this.decks[this.active];
  }
  private get standby() {
    return this.decks[1 - this.active];
  }

  get currentId() {
    return this.deck.track?.id ?? null;
  }
  get preloadedId() {
    return this.standby.ready ? (this.standby.track?.id ?? null) : null;
  }
  get delivered() {
    return this.deck.delivered;
  }
  get isPlaying() {
    return this.state === "playing" || this.state === "buffering";
  }

  snapshot() {
    const d = this.deck;
    const s = this.standby;
    return {
      state: this.state,
      active: d.track?.id ?? null,
      time: d.el.currentTime,
      duration: d.el.duration,
      activeVol: d.el.volume,
      standby: s.track?.id ?? null,
      standbyPlaying: !s.el.paused,
      standbyVol: s.el.volume,
      fading: !!this.fade,
      cap: this.cap ?? null,
    };
  }

  setQuality(q: QualityId) {
    this.quality = q;
    if (q !== "auto") this.cap = undefined;
  }
  setCrossfade(s: number) {
    this.crossfade = clamp(s, 0, 12);
  }
  setNormalize(on: boolean) {
    this.normalize = on;
    this.decks.forEach((d) => this.applyVolume(d));
  }
  setVolume(v: number) {
    this.volume = clamp(v);
    this.decks.forEach((d) => this.applyVolume(d));
  }

  private applyVolume(d: Deck, extra = 1) {
    d.el.volume = clamp(this.volume * (this.normalize ? normGain(d.pick?.option.loudness_db) : 1) * extra);
  }

  private wire(d: Deck) {
    const el = d.el;
    el.addEventListener("waiting", () => {
      if (d !== this.deck || this.swapping) return;
      if (this.waitTimer) clearTimeout(this.waitTimer);
      this.waitTimer = setTimeout(() => {
        if (el.readyState < 3 && !el.paused) {
          this.stalls = [...this.stalls.filter((t) => this.now() - t < 30000), this.now()];
          this.setState("buffering");
          void this.maybeDownshift();
        }
      }, 250);
    });
    el.addEventListener("playing", () => {
      if (this.waitTimer) clearTimeout(this.waitTimer);
      if (d === this.deck && this.wantPlaying) this.setState("playing");
    });
    el.addEventListener("ended", () => {
      if (d !== this.deck || this.fade) return;
      if (this.standby.ready && this.standby.track) {
        this.startFade(d, this.standby, 0.02, false);
        return;
      }
      this.wantPlaying = false;
      this.setState("idle");
      this.emit("ended");
    });
    el.addEventListener("error", () => {
      if (d === this.deck && d.track && d.el.getAttribute("src")) void this.recover(d);
    });
  }

  private build(pick: Picked, probed: Probed | null): Delivered {
    const claimed = pick.option;
    let degraded = pick.degraded;
    let reason = pick.reason;
    const merged = {
      codec: probed?.codec ?? claimed.codec,
      bitrate_kbps: probed?.bitrate_kbps ?? claimed.bitrate_kbps,
      sample_rate: probed?.sample_rate ?? claimed.sample_rate,
      bit_depth: probed?.bit_depth ?? claimed.bit_depth,
      lossless: probed ? probed.lossless : claimed.lossless,
      vbr: probed?.vbr,
    };
    if (probed) {
      if (claimed.lossless && !probed.lossless) {
        degraded = true;
        reason = "This source said lossless but the file is not";
      } else if (!claimed.lossless && claimed.bitrate_kbps && probed.bitrate_kbps && Math.abs(probed.bitrate_kbps - claimed.bitrate_kbps) / claimed.bitrate_kbps > 0.15 && !probed.vbr) {
        degraded = degraded || probed.bitrate_kbps < claimed.bitrate_kbps;
        reason = reason ?? `Listed as ${claimed.bitrate_kbps} kbps, the file is ${probed.bitrate_kbps} kbps`;
      }
    }
    return { option: claimed, probed, requested: this.quality, degraded, reason, label: describe(merged), lossless: merged.lossless, kbps: merged.lossless ? 0 : merged.bitrate_kbps, verified: !!probed };
  }

  private async prepare(d: Deck, track: TrackRef, level: number, attempt: number, capOverride?: TierId) {
    const again = d.track?.id === track.id && d.options.some((o) => !d.bad.has(o.url));
    d.track = track;
    d.ready = false;
    if (!again) d.options = await this.resolve(track, { quality: this.quality, attempt });
    const pool = d.options.filter((o) => !d.bad.has(o.url));
    const pick = pickStream(pool.length ? pool : d.options, this.quality, netClass(), capOverride ?? this.cap);
    if (!pick) throw new Error("no streams");
    d.pick = pick;
    d.el.src = pick.option.url;
    d.el.load();
    this.applyVolume(d);
    await waitReady(d.el, level);
    d.ready = true;
    d.delivered = this.build(pick, null);
    void probeUrl(pick.option.url).then((p) => {
      if (!p || d.pick !== pick) return;
      d.delivered = this.build(pick, p);
      if (d === this.deck) this.emit("quality", d.delivered);
    });
  }

  private async prepareRetry(d: Deck, track: TrackRef, level: number, token: number, startAttempt = 0) {
    let lastErr: unknown;
    for (let attempt = startAttempt; attempt < startAttempt + 3; attempt++) {
      if (token !== this.token) return false;
      try {
        const lower = attempt >= startAttempt + 2 ? tierBelow(d.delivered?.lossless ? "lossless" : tierForKbps(d.delivered?.kbps ?? 0, false)) ?? undefined : undefined;
        await this.prepare(d, track, level, attempt, lower ?? undefined);
        return true;
      } catch (e) {
        lastErr = e;
        if (d.pick) d.bad.add(d.pick.option.url);
        await sleep(200 * 2 ** (attempt - startAttempt) + Math.random() * 120);
      }
    }
    throw new Error(errText(lastErr));
  }

  async load(track: TrackRef, opts: { autoplay?: boolean; at?: number } = {}) {
    const { autoplay = true, at = 0 } = opts;
    const token = ++this.token;
    this.cancelFade();
    this.wantPlaying = autoplay;
    this.neededNext = false;
    this.stalls = [];
    this.lastTime = 0;
    if (this.standby.ready && this.standby.track?.id === track.id) {
      const old = this.deck;
      this.active = 1 - this.active;
      old.reset();
      const d = this.deck;
      d.failures = 0;
      this.applyVolume(d);
      if (at > 0) d.el.currentTime = at;
      if (d.delivered) this.emit("quality", d.delivered);
      if (autoplay) await this.safePlay(d);
      this.setState(autoplay ? "playing" : "paused");
      return;
    }
    this.standby.reset();
    const d = this.deck;
    d.reset();
    this.setState("loading");
    try {
      const ok = await this.prepareRetry(d, track, 3, token);
      if (!ok || token !== this.token) return;
    } catch (e) {
      if (token === this.token) {
        this.setState("error");
        this.emit("error", errText(e));
      }
      return;
    }
    if (at > 0) d.el.currentTime = at;
    if (d.delivered) this.emit("quality", d.delivered);
    if (autoplay) await this.safePlay(d);
    this.setState(autoplay ? "playing" : "paused");
  }

  async preload(track: TrackRef) {
    if (this.standby.track?.id === track.id && this.standby.ready) return;
    const d = this.standby;
    d.reset();
    const token = this.token;
    try {
      await this.prepareRetry(d, track, 2, token);
      d.el.pause();
      d.el.currentTime = 0;
      d.el.volume = 0;
    } catch {
      d.reset();
    }
  }

  private async safePlay(d: Deck) {
    try {
      await d.el.play();
    } catch (e) {
      if ((e as DOMException)?.name === "NotAllowedError") this.setState("paused");
    }
  }

  async play() {
    this.wantPlaying = true;
    await this.refreshIfExpired(this.deck);
    await this.safePlay(this.deck);
    if (this.fade) await this.safePlay(this.fade.to);
    this.setState(this.deck.el.readyState >= 3 ? "playing" : "buffering");
  }

  pause() {
    this.wantPlaying = false;
    this.decks.forEach((d) => d.el.pause());
    this.setState("paused");
  }

  seek(t: number) {
    this.cancelFade();
    const d = this.deck;
    const dur = isFinite(d.el.duration) ? d.el.duration : t;
    d.el.currentTime = clamp(t, 0, Math.max(0, dur - 0.05));
    this.lastTime = 0;
  }

  getTime() {
    return this.deck.el.currentTime;
  }
  getDuration() {
    return isFinite(this.deck.el.duration) ? this.deck.el.duration : (this.deck.track?.duration ?? 0);
  }

  private async refreshIfExpired(d: Deck) {
    const exp = d.pick?.option.expires_at;
    if (!exp || !d.track || Date.now() / 1000 < exp - 90) return;
    const at = d.el.currentTime;
    const token = this.token;
    try {
      d.bad.clear();
      d.options = [];
      await this.prepareRetry(d, d.track, 3, token, 0);
      d.el.currentTime = at;
    } catch {}
  }

  private async recover(d: Deck) {
    const track = d.track;
    if (!track) return;
    const at = d.el.currentTime;
    d.failures++;
    if (d.pick) d.bad.add(d.pick.option.url);
    if (d.failures > 3) {
      this.setState("error");
      this.emit("error", "Playback failed");
      return;
    }
    this.setState("buffering");
    const token = this.token;
    await sleep(250 * 2 ** (d.failures - 1) + Math.random() * 150);
    try {
      const ok = await this.prepareRetry(d, track, 3, token, d.failures);
      if (!ok || token !== this.token) return;
      d.el.currentTime = at;
      if (d.delivered) this.emit("quality", d.delivered);
      if (this.wantPlaying) await this.safePlay(d);
    } catch {
      this.setState("error");
      this.emit("error", "Playback failed");
    }
  }

  private async maybeDownshift() {
    if (this.quality !== "auto" || this.swapping || this.fade) return;
    if (this.stalls.length < 2) return;
    const d = this.deck;
    if (!d.delivered || !d.track) return;
    const current = d.delivered.lossless ? "lossless" : tierForKbps(d.delivered.kbps, false);
    const lower = tierBelow(current);
    if (!lower) return;
    this.cap = lower;
    this.stalls = [];
    await this.swapQuality(lower);
  }

  async refreshQuality() {
    if (!this.deck.track || this.swapping || this.fade || this.state === "loading") return;
    await this.swapQuality(this.quality === "auto" ? this.cap : undefined);
  }

  private async swapQuality(cap: TierId | undefined) {
    const from = this.deck;
    const to = this.standby;
    const track = from.track;
    if (!track) return;
    this.swapping = true;
    const token = this.token;
    try {
      to.reset();
      await this.prepare(to, track, 3, 0, cap);
      if (token !== this.token) return;
      if (!this.wantPlaying) {
        to.el.currentTime = from.el.currentTime;
        this.active = this.decks.indexOf(to);
        from.reset();
        this.applyVolume(to);
        if (to.delivered) this.emit("quality", to.delivered);
        return;
      }
      to.el.currentTime = from.el.currentTime + 0.4;
      to.el.volume = 0;
      await this.safePlay(to);
      this.startFade(from, to, 0.3, true);
    } catch {
      to.reset();
    } finally {
      this.swapping = false;
    }
  }

  private startFade(from: Deck, to: Deck, dur: number, swap: boolean) {
    if (!swap) {
      to.el.currentTime = 0;
      to.el.volume = 0;
      void this.safePlay(to);
    }
    this.fade = { from, to, start: this.now(), dur: Math.max(0.02, dur) * 1000, swap };
  }

  private cancelFade() {
    if (!this.fade) return;
    const { from, to } = this.fade;
    this.fade = null;
    if (to !== this.deck) {
      to.el.pause();
      to.reset();
    }
    this.applyVolume(from);
  }

  private tick() {
    const d = this.deck;
    if (!d.track) return;
    const t = d.el.currentTime;
    const dur = d.el.duration;

    if (this.fade) {
      const f = this.fade;
      const x = clamp((this.now() - f.start) / f.dur);
      this.applyVolume(f.from, Math.cos((x * Math.PI) / 2));
      this.applyVolume(f.to, Math.sin((x * Math.PI) / 2));
      if (x >= 1) {
        this.fade = null;
        f.from.reset();
        this.active = this.decks.indexOf(f.to);
        this.applyVolume(f.to);
        this.neededNext = false;
        if (f.to.delivered) this.emit("quality", f.to.delivered);
        if (!f.swap && f.to.track) this.emit("advance", f.to.track.id);
        if (this.wantPlaying) this.setState("playing");
      }
    }

    const nowMs = this.now();
    if (nowMs - this.lastTime > 200) {
      this.lastTime = nowMs;
      this.emit("time", this.deck.el.currentTime, isFinite(this.deck.el.duration) ? this.deck.el.duration : 0);
    }

    if (this.fade || !isFinite(dur) || dur <= 0 || d.el.paused) return;
    const remaining = dur - t;
    if (!this.neededNext && (remaining < 25 || t / dur > 0.6)) {
      this.neededNext = true;
      this.emit("needNext");
    }
    const s = this.standby;
    if (s.ready && s.track && s.track.id !== d.track.id && !this.swapping) {
      const cf = Math.min(this.crossfade, dur / 3);
      const lead = cf > 0 ? cf : 0.09;
      if (remaining <= lead + 0.03) this.startFade(d, s, cf > 0 ? cf : 0.06, false);
    }
  }

  destroy() {
    if (this.timer) clearInterval(this.timer);
    this.token++;
    this.decks.forEach((d) => d.reset());
  }
}
