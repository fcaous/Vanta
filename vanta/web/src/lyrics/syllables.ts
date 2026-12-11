const VOWELS = "aeiouy";
const DIGRAPHS = ["ch", "sh", "th", "ph", "wh", "gh"];

const OVERRIDES: Record<string, string[]> = {
  being: ["be", "ing"],
  heaven: ["heav", "en"],
  every: ["ev", "ery"],
  everything: ["ev", "ery", "thing"],
  different: ["dif", "ferent"],
  evening: ["eve", "ning"],
  family: ["fam", "i", "ly"],
  memory: ["mem", "o", "ry"],
  forever: ["for", "ev", "er"],
  beautiful: ["beau", "ti", "ful"],
  ocean: ["o", "cean"],
  idea: ["i", "de", "a"],
  create: ["cre", "ate"],
  poem: ["po", "em"],
  quiet: ["qui", "et"],
  diamond: ["dia", "mond"],
  radio: ["ra", "di", "o"],
  lion: ["li", "on"],
  gonna: ["gon", "na"],
  wanna: ["wan", "na"],
  gotta: ["got", "ta"],
  fire: ["fire"],
  hour: ["hour"],
  hours: ["hours"],
  our: ["our"],
  higher: ["high", "er"],
  tired: ["tired"],
  breathless: ["breath", "less"],
  people: ["peo", "ple"],
  somebody: ["some", "bod", "y"],
  anybody: ["an", "y", "bod", "y"],
  nobody: ["no", "bod", "y"],
  maybe: ["may", "be"],
  baby: ["ba", "by"],
  crazy: ["cra", "zy"],
  lonely: ["lone", "ly"],
};

const isVowelAt = (w: string, i: number) => {
  const c = w[i];
  if (!VOWELS.includes(c)) return false;
  if (c === "u" && i > 0 && w[i - 1] === "q") return false;
  if (c === "y" && (i === 0 ? VOWELS.includes(w[i + 1] ?? "") : false)) return false;
  return true;
};

function split(clean: string): number[] {
  const v: boolean[] = [...clean].map((_, i) => isVowelAt(clean, i));
  const groups: [number, number][] = [];
  for (let i = 0; i < clean.length; i++) {
    if (!v[i]) continue;
    let j = i;
    while (j + 1 < clean.length && v[j + 1]) j++;
    groups.push([i, j]);
    i = j;
  }
  if (groups.length <= 1) return [];

  const last = groups[groups.length - 1];
  const tail = clean.slice(last[0]);
  const consBeforeLast = last[0] > 0 ? clean[last[0] - 1] : "";
  const syllabicLe = consBeforeLast === "l" && last[0] >= 2 && !v[last[0] - 2];
  if (last[1] === clean.length - 1 && tail === "e" && consBeforeLast && !syllabicLe) {
    groups.pop();
  } else if (tail === "es" && "sxzc".includes(consBeforeLast) === false && !clean.endsWith("ches") && !clean.endsWith("shes")) {
    groups.pop();
  } else if (tail === "ed" && !"td".includes(consBeforeLast)) {
    groups.pop();
  }
  if (groups.length <= 1) return [];

  const cuts: number[] = [];
  for (let g = 0; g < groups.length - 1; g++) {
    const from = groups[g][1] + 1;
    const to = groups[g + 1][0];
    const n = to - from;
    if (n <= 0) {
      continue;
    }
    const cluster = clean.slice(from, to);
    let cut = from;
    if (n === 1) {
      cut = from;
    } else if (n === 2) {
      cut = DIGRAPHS.includes(cluster) ? from : from + 1;
    } else if (n === 3) {
      cut = DIGRAPHS.includes(cluster.slice(0, 2)) ? from + 2 : from + 1;
    } else {
      cut = from + 2;
    }
    if (g + 1 === groups.length - 1 && syllabicLe && clean.endsWith("le") && n >= 2) {
      cut = groups[g + 1][0] - 2;
    }
    cuts.push(cut);
  }
  return cuts;
}

const isLatin = (s: string) => /[a-z]/i.test(s) && !/[^\u0000-\u024f'’\-.,!?;:"()\s]/.test(s);

export function syllabify(word: string): string[] {
  const m = word.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u);
  const pre = m?.[1] ?? "";
  const core = m?.[2] ?? word;
  const post = m?.[3] ?? "";
  if (!core) return [word];

  if (!isLatin(core)) {
    const chars = [...core];
    if (chars.length > 1 && chars.every((c) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(c))) {
      return chars.map((c, i) => (i === 0 ? pre : "") + c + (i === chars.length - 1 ? post : ""));
    }
    return [word];
  }

  const idx: number[] = [];
  let clean = "";
  for (let i = 0; i < core.length; i++) {
    if (core[i] === "'" || core[i] === "\u2019") continue;
    idx.push(i);
    clean += core[i].toLowerCase();
  }
  if (!clean) return [word];

  let cuts: number[];
  const ov = OVERRIDES[clean];
  if (ov && ov.join("") === clean) {
    cuts = [];
    let p = 0;
    for (let i = 0; i < ov.length - 1; i++) {
      p += ov[i].length;
      cuts.push(p);
    }
  } else {
    cuts = split(clean);
  }

  const bounds = [0, ...cuts.map((c) => idx[c]), core.length];
  const out: string[] = [];
  for (let i = 0; i < bounds.length - 1; i++) out.push(core.slice(bounds[i], bounds[i + 1]));
  out[0] = pre + out[0];
  out[out.length - 1] += post;
  return out;
}
