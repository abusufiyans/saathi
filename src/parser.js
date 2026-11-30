/*
 * Saathi parser: turns one spoken (or typed) sentence into visit fields.
 * Every function here is pure: no DOM, no storage, no clock. "today" is always
 * passed in, so each function can be tested on its own with node.
 */
(function (root) {
  "use strict";

  const Data = typeof module !== "undefined" && module.exports ? require("./data.js") : root.SaathiData;

  /* ===================== Text basics ===================== */

  /* Lowercase, trim, Devanagari digits -> ASCII, collapse spaces.
     Also drops nukta dots and zero-width joiners, which recognisers use inconsistently. */
  function normalize(text) {
    return String(text == null ? "" : text)
      .normalize("NFD").replace(/[़‌‍]/g, "").normalize("NFC")
      .toLowerCase()
      .replace(/[०-९]/g, (digit) => String(Data.DEVANAGARI_DIGITS.indexOf(digit)))
      .replace(/\s+/g, " ")
      .trim();
  }

  const ORDINAL_SUFFIX = "(?:st|nd|rd|th|वां|वें|व्या|वा|वी|वे)";

  /* Split into words and numbers. "7महिने" -> ["7", "महिने"], but "7th" stays whole. */
  function tokenize(text) {
    const spaced = normalize(text)
      .replace(/['’]/g, "")
      .replace(new RegExp(`(\\d)(?!${ORDINAL_SUFFIX}(?![\\p{L}\\p{M}]))(?=\\p{L})`, "gu"), "$1 ")
      .replace(/([\p{L}\p{M}])(?=\d)/gu, "$1 ");
    return spaced.match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  }

  /* Dictionary words must be normalised the same way as the input. */
  const toSet = (list) => new Set(list.map(normalize));

  const SETS = {
    month: toSet(Data.MONTH_WORDS),
    dayPlain: toSet(Data.DAY_WORDS.plain),
    dayLater: toSet(Data.DAY_WORDS.later),
    weekPlain: toSet(Data.WEEK_WORDS.plain),
    weekLater: toSet(Data.WEEK_WORDS.later),
    cueBefore: toSet(Data.DATE_CUES.before),
    cueAfter: toSet(Data.DATE_CUES.after),
    joiner: toSet(Data.DATE_CUES.joiner),
    forWords: toSet(Data.DATE_CUES.forWords),
    durationBefore: toSet(Data.DATE_CUES.durationBefore),
    durationAfter: toSet(Data.DATE_CUES.durationAfter),
    tomorrow: toSet(Data.TOMORROW_WORDS),
    past: toSet(Data.PAST_WORDS),
    nextWord: toSet(Data.NEXT_WORDS),
    nextWeekUnit: toSet(Data.NEXT_WEEK_UNITS),
    skip: toSet(Data.SKIP_WORDS),
    yes: toSet(Data.YES_WORDS),
    no: toSet(Data.NO_WORDS),
    cancel: toSet(Data.CANCEL_WORDS),
    replyFiller: toSet(Data.REPLY_FILLERS),
    stop: toSet(Data.STOP_WORDS)
  };

  function buildNumberMap(table) {
    const map = new Map();
    Object.keys(table).forEach((value) => {
      table[value].forEach((word) => map.set(normalize(word), Number(value)));
    });
    return map;
  }
  const CARDINALS = buildNumberMap(Data.NUMBER_WORDS);
  const ORDINALS = buildNumberMap(Data.ORDINAL_WORDS);
  /* weekday word -> JavaScript day number */
  const WEEKDAY_NUMBERS = buildNumberMap(Data.WEEKDAY_WORDS);

  /* "7", "7th", "seven", "सात", "seventh" -> 7. Anything else -> null. */
  function numberValue(token) {
    if (!token) return null;
    const digits = token.match(new RegExp(`^(\\d{1,3})${ORDINAL_SUFFIX}?$`, "u"));
    if (digits) return Number(digits[1]);
    if (CARDINALS.has(token)) return CARDINALS.get(token);
    if (ORDINALS.has(token)) return ORDINALS.get(token);
    return null;
  }

  const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  /* Whole-word pattern for a dictionary term. Latin terms may take a plural "s";
     Devanagari terms may take a Marathi case ending. */
  function termPattern(term) {
    const clean = normalize(term);
    const body = escapeRegex(clean).replace(/ /g, "\\s+");
    const ending = /[ऀ-ॿ]/.test(clean)
      ? `(?:${Data.DEVANAGARI_SUFFIXES.map(normalize).join("|")})?`
      : "s?";
    return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${body}${ending}(?![\\p{L}\\p{M}\\p{N}])`, "gu");
  }

  const CATEGORY_PATTERNS = Object.entries(Data.CATEGORY_KEYWORDS)
    .map(([category, terms]) => ({ category, patterns: terms.map(termPattern) }));

  const MEDICINE_PATTERNS = Data.MEDICINES
    .map((med) => ({ canonical: med.canonical, patterns: med.variants.map(termPattern) }));

  /* ===================== Blood pressure ===================== */

  const BP_SEPARATOR = `(?:\\s*[/\\\\]\\s*|\\s*(?:${Data.BP_SEPARATORS.map(normalize).join("|")})\\s*)`;
  const BP_WEAK_SEPARATOR = `\\s+(?:${Data.BP_WEAK_SEPARATORS.map(normalize).join("|")})\\s+`;
  const BP_KEYWORD = `(?<![\\p{L}\\p{M}])(?:${Data.BP_KEYWORDS.map((k) => escapeRegex(normalize(k))).join("|")})` +
    `\\s*(?:is|hai|aahe|ahe|है|आहे|:|-)?\\s*`;

  const BP_PATTERNS = [
    /* After the word "BP", short values are kept too, so validate() can reject them. */
    new RegExp(`${BP_KEYWORD}(\\d{1,3})(?:${BP_SEPARATOR}|${BP_WEAK_SEPARATOR})(\\d{1,3})(?!\\d)`, "u"),
    /* "BP 120 80" or "BP 120, 80" */
    new RegExp(`${BP_KEYWORD}(\\d{2,3})(?:\\s*[,-]\\s*|\\s+)(\\d{2,3})(?!\\d)`, "u"),
    /* "120/80", "120 over 80" without the word BP. The guards skip dates like 12/11/2026. */
    new RegExp(`(?<![\\d/])(\\d{2,3})${BP_SEPARATOR}(\\d{2,3})(?![\\d/])`, "u")
  ];

  const BARE_WEAK_PAIR = new RegExp(`(?<![\\d/])(\\d{2,3})${BP_WEAK_SEPARATOR}(\\d{2,3})(?![\\d/])`, "gu");

  const readingOf = (found) => ({ sys: Number(found[1]), dia: Number(found[2]) });

  function extractBP(text) {
    const clean = normalize(text);
    for (const pattern of BP_PATTERNS) {
      const found = clean.match(pattern);
      if (found) return readingOf(found);
    }
    /* "130 se 85" without "BP": must be believable and not "90 se 60 din". */
    for (const found of clean.matchAll(BARE_WEAK_PAIR)) {
      const next = tokenize(clean.slice(found.index + found[0].length))[0];
      const isTime = UNIT_SETS.some((set) => set.has(next));
      if (!isTime && validate({ bp: readingOf(found) }).length === 0) return readingOf(found);
    }
    return null;
  }

  /* ===================== Month ===================== */

  /* True for "after 2 months" or "2 महीने बाद": that is a delay, not the pregnancy month. */
  function isFutureMonth(tokens, i) {
    if (SETS.cueAfter.has(tokens[i + 1])) return true;
    if (SETS.joiner.has(tokens[i + 1]) && SETS.cueAfter.has(tokens[i + 2])) return true;
    if (tokens[i - 2] === "after") return true;
    return tokens[i - 2] === "in" && tokens[i] === "months" && tokens[i + 1] !== "pregnant";
  }

  /* A number next to a month word. Returns 1..12 or null. */
  function extractMonth(text) {
    const tokens = tokenize(text);
    for (let i = 0; i < tokens.length; i += 1) {
      if (!SETS.month.has(tokens[i]) || isFutureMonth(tokens, i)) continue;
      let value = numberValue(tokens[i - 1]); // "7 months", "seventh month"
      if (value === null) value = numberValue(tokens[i + 1]); // "month 7"
      if (value >= 1 && value <= 12) return value;
    }
    return null;
  }

  /* ===================== Medicines and category ===================== */

  /* Words allowed between a medicine and "not": "iron tablet nahi di". */
  const NEGATION_GAP = toSet(("tablet tablets goli goliyan गोली गोलियां गोळी गोळ्या diya diye di dili dilya " +
    "dile दी दिया दिए दिली दिल्या दिले was were vaccine tika लस टीका").split(" "));
  const NEGATION_AFTER = toSet("nahi nahin not नहीं नही नाही नाहीत".split(" "));

  function isNegated(clean, start, end) {
    if (/(?:^|\s)(?:no|not|without|not given|not give)\s+$/u.test(clean.slice(0, start))) return true;
    const after = tokenize(clean.slice(end));
    let i = 0;
    while (i < after.length && NEGATION_GAP.has(after[i])) i += 1;
    return NEGATION_AFTER.has(after[i]);
  }

  /* Every medicine mention, in spoken order, marked as given or not given. */
  function findMedicines(text) {
    const clean = normalize(text);
    const mentions = [];
    MEDICINE_PATTERNS.forEach(({ canonical, patterns }) => {
      let best = null;
      patterns.forEach((pattern) => {
        for (const hit of clean.matchAll(pattern)) {
          const mention = { canonical, at: hit.index, negated: isNegated(clean, hit.index, hit.index + hit[0].length) };
          if (!best || mention.at < best.at) best = mention;
        }
      });
      if (best) mentions.push(best);
    });
    return mentions.sort((a, b) => a.at - b.at);
  }

  /* Canonical names of medicines given. May return several. */
  function extractMedicine(text) {
    return findMedicines(text).filter((m) => !m.negated).map((m) => m.canonical);
  }

  /* Medicines she explicitly said were NOT given (used to remove them in a correction). */
  function extractNegatedMedicine(text) {
    return findMedicines(text).filter((m) => m.negated).map((m) => m.canonical);
  }

  function extractCategory(text) {
    const clean = normalize(text);
    const hit = CATEGORY_PATTERNS.find(({ patterns }) =>
      patterns.some((pattern) => clean.search(pattern) !== -1));
    return hit ? hit.category : null;
  }

  /* ===================== Next visit date ===================== */

  /* Accepts a Date or "YYYY-MM-DD". Maths is done in UTC so timezones cannot shift the day. */
  function dayParts(today) {
    if (typeof today === "string") return today.split("-").map(Number);
    return [today.getFullYear(), today.getMonth() + 1, today.getDate()];
  }

  function addDays(today, count) {
    const [y, m, d] = dayParts(today);
    return new Date(Date.UTC(y, m - 1, d + count)).toISOString().slice(0, 10);
  }

  function weekdayOf(today) {
    const [y, m, d] = dayParts(today);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }

  /* "in 10 days", "two weeks", "3 दिन बाद", "दोन आठवड्यांनी" -> number of days.
     A match with a cue (in / बाद / नंतर) wins over a bare "10 days".
     Lengths of time such as "for 30 days" are ignored. */
  function daysFromUnits(tokens) {
    let bare = null;
    for (let i = 1; i < tokens.length; i += 1) {
      const unit = tokens[i];
      const isDay = SETS.dayPlain.has(unit) || SETS.dayLater.has(unit);
      const isWeek = SETS.weekPlain.has(unit) || SETS.weekLater.has(unit);
      if (!isDay && !isWeek) continue;

      let count = numberValue(tokens[i - 1]);
      if (count === null && (tokens[i - 1] === "a" || tokens[i - 1] === "an")) count = 1;
      const total = count * (isWeek ? 7 : 1);
      if (count === null || total < 1 || total > 365) continue;

      const next = tokens[i + 1];
      const joined = SETS.joiner.has(next);
      const cued = SETS.dayLater.has(unit) || SETS.weekLater.has(unit) ||
        SETS.cueBefore.has(tokens[i - 2]) || SETS.cueAfter.has(next) ||
        (joined && SETS.cueAfter.has(tokens[i + 2]));
      if (cued) return total;

      const isDuration = SETS.durationBefore.has(tokens[i - 2]) || SETS.durationAfter.has(next) ||
        (joined && SETS.forWords.has(tokens[i + 2]));
      if (!isDuration && bare === null) bare = total;
    }
    return bare;
  }

  /* Returns "YYYY-MM-DD" or null. A weekday means its next occurrence after today.
     Order: a day count, tomorrow, a weekday, then plain "next week" (7 days). */
  function extractNextVisit(text, today) {
    const tokens = tokenize(text);
    const days = daysFromUnits(tokens);
    if (days !== null) return addDays(today, days);
    if (tokens.some((t) => SETS.tomorrow.has(t))) return addDays(today, 1);

    const named = tokens.find((t, i) => WEEKDAY_NUMBERS.has(t) && !SETS.past.has(tokens[i - 1]));
    if (named) return addDays(today, ((WEEKDAY_NUMBERS.get(named) - weekdayOf(today) + 7) % 7) || 7);

    const nextWeek = tokens.some((t, i) => SETS.nextWeekUnit.has(t) && SETS.nextWord.has(tokens[i - 1]));
    return nextWeek ? addDays(today, 7) : null;
  }

  /* ===================== Names ===================== */

  /* Matching thresholds. Similarity is 1 - (edit distance / longer length). */
  const TOKEN_MIN = 0.75;        // one word must be this similar to count (1 typo in 4+ letters)
  const FIRST_ONLY_WEIGHT = 0.8; // only the first name heard: an exact hit scores 0.80
  const CONFLICT_WEIGHT = 0.6;   // a DIFFERENT surname follows the first name: 0.80 -> 0.48
  const MATCH_MIN = 0.62;        // below this a person is not a candidate. A 4-letter first name
                                 // with one wrong letter (0.75 x 0.8 = 0.60) is not enough on its
                                 // own, or "bina" (without) would match "Meena"
  const MARGIN = 0.1;            // top two closer than this -> "ambiguous", we must ask

  const BP_WORDS = toSet(["bp", "blood", "pressure", "बीपी", "बिपी", "रक्तदाब", "बी", "पी",
    ...Data.BP_SEPARATORS, ...Data.BP_WEAK_SEPARATORS]);
  const UNIT_SETS = [SETS.month, SETS.dayPlain, SETS.dayLater, SETS.weekPlain, SETS.weekLater, SETS.nextWeekUnit];
  const OTHER_RESERVED = [SETS.yes, SETS.no, SETS.cancel, SETS.replyFiller, SETS.stop, SETS.tomorrow,
    SETS.nextWord, SETS.past, SETS.skip, BP_WORDS];

  /* Could this word be part of a name? Numbers, keywords and everyday words cannot. */
  function isNameToken(token) {
    if (token.length < 2 || /\d/.test(token) || numberValue(token) !== null) return false;
    if (WEEKDAY_NUMBERS.has(token)) return false;
    if (UNIT_SETS.some((set) => set.has(token)) || OTHER_RESERVED.some((set) => set.has(token))) return false;
    return extractCategory(token) === null && findMedicines(token).length === 0;
  }

  /* Fold common spelling differences: Pooja/Puja, Pawar/Pavar, सुनीता/सुनिता. */
  function soundKey(word) {
    return word.replace(/ee/g, "i").replace(/oo/g, "u").replace(/aa/g, "a").replace(/w/g, "v")
      .replace(/ी/g, "ि").replace(/ू/g, "ु");
  }

  function levenshtein(a, b) {
    const x = Array.from(a);
    const y = Array.from(b);
    let previous = y.map((_, j) => j + 1);
    previous.unshift(0);
    for (let i = 1; i <= x.length; i += 1) {
      const current = [i];
      for (let j = 1; j <= y.length; j += 1) {
        const cost = x[i - 1] === y[j - 1] ? 0 : 1;
        current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      }
      previous = current;
    }
    return previous[y.length];
  }

  function similarity(a, b) {
    const longest = Math.max(Array.from(a).length, Array.from(b).length);
    return longest === 0 ? 0 : 1 - levenshtein(a, b) / longest;
  }

  /* Words of the sentence, remembering which comma-separated part each came from. */
  function nameWords(text) {
    const result = [];
    normalize(text).split(/[,.;:!?।\n]+/).forEach((part, segment) => {
      tokenize(part).forEach((token) => {
        result.push({ key: soundKey(token), segment, isName: isNameToken(token) });
      });
    });
    return result;
  }

  /* Most similar usable word to "target", skipping index "skip". */
  function bestHit(heard, target, skip) {
    let best = { score: 0, index: -1 };
    heard.forEach((word, index) => {
      if (index === skip || !word.isName) return;
      const score = similarity(word.key, target);
      if (score > best.score) best = { score, index };
    });
    return best.score >= TOKEN_MIN ? best : { score: 0, index: -1 };
  }

  /* [first, last] sound keys for each script of a person's name. */
  function nameForms(person) {
    return [person.nameLatin, person.nameDevanagari].filter(Boolean).map((name) => {
      const parts = tokenize(name).map(soundKey);
      return { first: parts[0], last: parts.length > 1 ? parts[parts.length - 1] : null };
    });
  }

  /* A surname alone never matches: "Anjali Pawar" must not become "Sunita Pawar". */
  function scorePerson(person, heard) {
    return Math.max(0, ...nameForms(person).map(({ first, last }) => {
      const firstHit = bestHit(heard, first, -1);
      if (!firstHit.score) return 0;
      if (!last) return firstHit.score;
      const lastHit = bestHit(heard, last, firstHit.index);
      if (lastHit.score) return (firstHit.score + lastHit.score) / 2;
      const here = heard[firstHit.index];
      const after = heard[firstHit.index + 1];
      const conflict = Boolean(after && after.isName && after.segment === here.segment);
      return firstHit.score * FIRST_ONLY_WEIGHT * (conflict ? CONFLICT_WEIGHT : 1);
    }));
  }

  /* Returns {status: "match" | "ambiguous" | "none", candidates: [person + score]}. */
  function matchBeneficiary(text, list) {
    const heard = nameWords(text);
    const ranked = list
      .map((person) => ({ ...person, score: scorePerson(person, heard) }))
      .filter((person) => person.score >= MATCH_MIN)
      .sort((a, b) => b.score - a.score);
    if (!ranked.length) return { status: "none", candidates: [] };
    const close = ranked.filter((person) => ranked[0].score - person.score < MARGIN);
    return close.length > 1
      ? { status: "ambiguous", candidates: close }
      : { status: "match", candidates: [ranked[0]] };
  }

  /* Answer to "A or B?". Here the surname alone ("Patil") is enough. */
  function pickCandidate(text, candidates) {
    const heard = nameWords(text);
    const scored = candidates.map((person) => ({
      person,
      score: Math.max(...nameForms(person).map(({ first, last }) => {
        const firstHit = bestHit(heard, first, -1);
        const lastHit = last ? bestHit(heard, last, firstHit.index) : { score: 0 };
        return firstHit.score + lastHit.score;
      }))
    })).sort((a, b) => b.score - a.score);
    if (!scored.length || scored[0].score === 0) return null;
    if (scored.length > 1 && scored[0].score - scored[1].score < 0.05) return null;
    return scored[0].person;
  }

  /* The name "as spoken", for adding a new person. It must come first in the sentence,
     optionally after words like "aaj" or "name is". At most three words. */
  function extractSpokenName(text) {
    const parts = String(text || "").split(/[,.;:!?।\n]+/);
    for (const part of parts) {
      const raw = part.match(/[\p{L}\p{M}\p{N}]+/gu) || [];
      let i = 0;
      while (i < raw.length && SETS.stop.has(normalize(raw[i]))) i += 1;
      if (i === raw.length) continue;
      const name = [];
      while (i < raw.length && name.length < 3 && isNameToken(normalize(raw[i]))) {
        name.push(raw[i].charAt(0).toUpperCase() + raw[i].slice(1));
        i += 1;
      }
      return name.length ? name.join(" ") : null;
    }
    return null;
  }

  /* ===================== Short answers ===================== */

  const NUMBER_FILLERS = toSet(("month months mahina mahine महीना महीने महिना महिने ka ki cha chi का की चा ची " +
    "hai aahe ahe है आहे pregnant pregnancy it its is haan yes ho हो हां").split(" "));

  /* A reply that is only a number ("seven", "सातवा महिना"), else null. */
  function parseBareNumber(text) {
    const rest = tokenize(text).filter((t) => !NUMBER_FILLERS.has(t));
    return rest.length === 1 ? numberValue(rest[0]) : null;
  }

  const PAIR_FILLERS = new Set([...BP_WORDS, ...toSet("and aur और आणि hai aahe ahe है आहे is it its".split(" "))]);

  /* A reply to "What is the BP?" that is just two numbers, e.g. "130 90". */
  function parseNumberPair(text) {
    const rest = tokenize(text).filter((t) => !PAIR_FILLERS.has(t));
    if (rest.length !== 2 || !rest.every((t) => /^\d{2,3}$/.test(t))) return null;
    return { sys: Number(rest[0]), dia: Number(rest[1]) };
  }

  /* ===================== Replies ===================== */

  const isSoft = (t) => SETS.yes.has(t) || SETS.no.has(t) || SETS.cancel.has(t) || SETS.replyFiller.has(t);

  function stripLeadingNo(clean) {
    let rest = clean;
    for (;;) {
      const word = rest.match(/^[^\p{L}\p{N}]*([\p{L}\p{M}\p{N}]+)/u);
      if (!word || !SETS.no.has(word[1])) break;
      rest = rest.slice(word[0].length);
    }
    return rest.replace(/^[^\p{L}\p{N}]+/u, "");
  }

  /* Returns {type: "yes" | "no" | "cancel" | "other", rest}.
     "yes" is deliberately strict, because yes is the only thing that saves a record:
     the whole reply must be yes words and fillers. "ok but BP 130" is not a yes,
     and "सही नहीं है" (not correct) is a no. */
  function classifyReply(text) {
    const clean = normalize(text);
    const tokens = tokenize(clean);
    const reply = (type, rest = "") => ({ type, rest });
    if (!tokens.length) return reply("other");
    const allSoft = tokens.every(isSoft);
    if (allSoft && tokens.some((t) => SETS.cancel.has(t))) return reply("cancel");
    if (SETS.no.has(tokens[0])) {
      const rest = stripLeadingNo(clean);
      return reply("no", tokenize(rest).every(isSoft) ? "" : rest);
    }
    if (allSoft && tokens.some((t) => SETS.no.has(t))) return reply("no");
    if (allSoft && tokens.some((t) => SETS.yes.has(t))) return reply("yes");
    return reply("other");
  }

  /* "skip" as an answer to "When is the next visit?" */
  function isSkip(text) {
    const tokens = tokenize(text);
    return tokens.some((t) => SETS.skip.has(t)) &&
      tokens.every((t) => SETS.skip.has(t) || SETS.replyFiller.has(t));
  }

  /* ===================== Echo safeguard ===================== */

  /* The read-back ends in "Correct?" / "सही है?" / "बरोबर आहे का?", all yes words.
     These functions stop the app's own voice from counting as an answer. */
  const ECHO_OVERLAP = 0.5;      // more than this share of heard words also spoken -> echo
  const ECHO_GUARD_MS = 1200;    // anything arriving sooner after our speech is discarded
  const VOICE_YES_MAX_WORDS = 3;

  /* msSinceSpeech is null when the app has not spoken aloud. */
  const isTooSoon = (msSinceSpeech) => msSinceSpeech !== null && msSinceSpeech < ECHO_GUARD_MS;

  /* True if MORE than half of the heard words are in what the app last said. */
  function isEchoOf(heard, lastSpoken) {
    const words = tokenize(heard);
    const spoken = new Set(tokenize(lastSpoken));
    if (!words.length || !spoken.size) return false;
    return words.filter((word) => spoken.has(word)).length / words.length > ECHO_OVERLAP;
  }

  /* A spoken yes: 1 to 3 words, at least one yes word, everything else filler.
     "haan 10 days" and any long sentence containing "ho" are refused. */
  function acceptVoiceYes(text) {
    const words = tokenize(text);
    if (words.length < 1 || words.length > VOICE_YES_MAX_WORDS) return false;
    if (!words.some((w) => SETS.yes.has(w))) return false;
    return words.every((w) => SETS.yes.has(w) || (SETS.replyFiller.has(w) && !SETS.cancel.has(w)));
  }

  /* Does the reply give the open question a value the app did not itself say? */
  function answersWithNewValue(heard, lastSpoken, open) {
    const said = new Set(tokenize(lastSpoken).map(numberValue));
    if (open.field === "month") {
      const month = extractMonth(heard) ?? parseBareNumber(heard);
      return month !== null && !said.has(month);
    }
    if (open.field === "bp") {
      const bp = extractBP(heard) || parseNumberPair(heard);
      return Boolean(bp) && !(said.has(bp.sys) && said.has(bp.dia));
    }
    if (open.field === "nextVisit") {
      const anyDay = "2000-01-01"; // only whether a date is present matters here
      return extractNextVisit(heard, anyDay) !== null && extractNextVisit(lastSpoken, anyDay) === null;
    }
    if (open.candidates) { // "A or B?": the answer has to repeat one of our words
      return tokenize(heard).length <= VOICE_YES_MAX_WORDS && pickCandidate(heard, open.candidates) !== null;
    }
    return false;
  }

  /*
   * Should a voice result be thrown away as our own voice?
   * open = {field, candidates} describes the question being asked.
   *  - "no" and "cancel" always pass: neither can save anything.
   *  - Anything holding a yes word gets NO exception. It is also refused when
   *    every yes word in it is one we said ("सही हैं" after "सही है?").
   *  - Other replies over the 50% overlap are refused, unless they carry a new
   *    month, BP or date, or pick one of the names in "A or B?".
   */
  function isOwnVoice(heard, lastSpoken, open = {}) {
    const { type } = classifyReply(heard);
    if (type === "no" || type === "cancel") return false;
    const spoken = new Set(tokenize(lastSpoken));
    Data.SAME_YES_WORD.map((pair) => pair.map(normalize)).forEach((pair) => {
      if (pair.some((w) => spoken.has(w))) pair.forEach((w) => spoken.add(w));
    });
    const yesWords = tokenize(heard).filter((w) => SETS.yes.has(w));
    if (yesWords.length) return yesWords.every((w) => spoken.has(w)) || isEchoOf(heard, lastSpoken);
    return isEchoOf(heard, lastSpoken) && !answersWithNewValue(heard, lastSpoken, open);
  }

  /* ===================== Whole visit ===================== */

  /* All fields except the name. */
  function extractFields(text, today) {
    return {
      category: extractCategory(text),
      month: extractMonth(text),
      bp: extractBP(text),
      medicines: extractMedicine(text),
      nextVisit: extractNextVisit(text, today)
    };
  }

  /* Names of the fields whose values are impossible. */
  function validate(fields) {
    const invalid = [];
    if (fields.category === "pregnant" && fields.month != null && (fields.month < 1 || fields.month > 9)) {
      invalid.push("month");
    }
    if (fields.bp) {
      const { sys, dia } = fields.bp;
      if (sys < 70 || sys > 200 || dia < 40 || dia > 130 || sys <= dia) invalid.push("bp");
    }
    return invalid;
  }

  /* Required fields still empty, in the order we ask for them. */
  function missingFields(fields, hasName) {
    const missing = [];
    if (!hasName) missing.push("name");
    if (!fields.category) missing.push("category");
    if (fields.category === "pregnant") {
      if (fields.month == null) missing.push("month");
      if (!fields.bp) missing.push("bp");
    }
    return missing;
  }

  function parseVisit(text, list, today) {
    const nameMatch = matchBeneficiary(text, list);
    const fields = extractFields(text, today);
    const matched = nameMatch.status === "match" ? nameMatch.candidates[0] : null;
    /* Her stored category always wins. Spoken words only describe a NEW person. */
    if (matched && matched.category) fields.category = matched.category;
    return {
      nameMatch,
      spokenName: nameMatch.status === "none" ? extractSpokenName(text) : null,
      ...fields,
      missing: missingFields(fields, Boolean(matched)),
      invalid: validate(fields)
    };
  }

  /* ===================== Read-back sentence ===================== */

  const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => String(values[key]));

  /* "2026-12-09" -> "9 December" in the chosen language. */
  function formatDate(iso, lang) {
    const [, month, day] = iso.split("-").map(Number);
    return `${day} ${Data.I18N[lang].months[month - 1]}`;
  }

  function medicineLabel(canonical, lang) {
    const entry = Data.MEDICINES.find((med) => med.canonical === canonical);
    return entry ? entry.labels[lang] : canonical;
  }

  /* visit: {name, category, month, bp, medicines, nextVisit}. Empty fields are left out. */
  function buildReadback(visit, lang) {
    const strings = Data.I18N[lang];
    const t = strings.readback;
    const parts = [];
    if (visit.name) parts.push(fill(t.name, visit));
    if (visit.category) parts.push(t.category[visit.category]);
    if (visit.month != null) parts.push(fill(visit.month === 1 ? t.monthOne : t.month, visit));
    if (visit.bp) parts.push(fill(t.bp, visit.bp));
    if (visit.medicines && visit.medicines.length) {
      const medicine = visit.medicines.map((m) => medicineLabel(m, lang)).join(strings.listJoin);
      parts.push(fill(t.medicine, { medicine }));
    }
    if (visit.nextVisit) parts.push(fill(t.nextVisit, { date: formatDate(visit.nextVisit, lang) }));
    return `${parts.join(", ")}. ${t.question}`;
  }

  /* 120 -> "1 2 0", so a doubtful number is read out digit by digit. */
  const spellDigits = (number) => String(number).split("").join(" ");

  const SaathiParser = {
    normalize, tokenize, extractBP, extractMonth, extractMedicine, extractNegatedMedicine,
    extractCategory, extractNextVisit, similarity, matchBeneficiary, pickCandidate, extractSpokenName,
    parseBareNumber, parseNumberPair, classifyReply, isSkip, isTooSoon, isEchoOf, acceptVoiceYes,
    isOwnVoice, extractFields, validate, missingFields, parseVisit,
    fill, formatDate, medicineLabel, buildReadback, spellDigits
  };

  if (typeof module !== "undefined" && module.exports) module.exports = SaathiParser;
  if (root) root.SaathiParser = SaathiParser;
})(typeof window !== "undefined" ? window : null);
