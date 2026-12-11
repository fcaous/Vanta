import type { RawLine } from "../lyrics/parse";

export type Line = RawLine;

const text = [
  "The city hums below the window",
  "I count the lights that stay awake",
  "Nothing here is moving fast tonight (not tonight)",
  "Just the clock and the way you breathe",
  "Stay a little longer in the slow hours",
  "(Stay with me, stay with me)",
  "Let the dark be gentle with us",
  "We don't need a reason to be here",
  "Only that the night is wide and warm (wide and warm)",
  "Fold the day up, set it by the door",
  "Say my name like it's a quiet song",
  "(Say it slow)",
  "Every minute stretches out like water",
  "Hold the evening a little while",
  "Stay a little longer in the slow hours",
  "(Stay with me, stay with me)",
  "When the morning comes we'll know it",
  "By the way the window turns to gold",
  "Until then, nothing has to end",
  "Just the slow hours, and you",
];

export function lyricsFor(_trackId: string, duration: number): Line[] {
  const step = Math.min(9, (duration - 20) / text.length);
  return text.map((t, i) => ({
    text: t,
    start: 10 + i * step,
    end: i === text.length - 1 ? duration - 4 : 10 + (i + 1) * step,
  }));
}
