/*
 * Parser tests. Plain node, no npm:  node tests/parser.test.js
 */
"use strict";

const assert = require("node:assert/strict");
const Data = require("../src/data.js");
const P = require("../src/parser.js");

const PEOPLE = Data.BENEFICIARIES;
const TODAY = "2026-11-25"; // a Wednesday, fixed so dates are predictable

const results = [];
function test(name, body) {
  try {
    body();
    results.push({ name, ok: true });
  } catch (error) {
    results.push({ name, ok: false, error });
  }
}

/* Checks a full "Sunita Pawar, 7 months, BP, iron, 2 weeks" sentence in any language. */
function assertFullVisit(text) {
  const visit = P.parseVisit(text, PEOPLE, TODAY);
  assert.equal(visit.nameMatch.status, "match");
  assert.equal(visit.nameMatch.candidates[0].id, "B01");
  assert.equal(visit.category, "pregnant");
  assert.equal(visit.month, 7);
  assert.deepEqual(visit.bp, { sys: 120, dia: 80 });
  assert.deepEqual(visit.medicines, ["iron"]);
  assert.equal(visit.nextVisit, "2026-12-09");
  assert.deepEqual(visit.missing, []);
  assert.deepEqual(visit.invalid, []);
}

/* ---------- Whole sentences ---------- */

test("English sentence extracts every field", () => {
  assertFullVisit("Sunita Pawar, seven months pregnant, BP 120 by 80, iron tablets diye, next checkup in two weeks");
});

test("Hindi sentence extracts every field", () => {
  assertFullVisit("सुनीता पवार, सात महीने की गर्भवती, बीपी 120 बटा 80, आयरन की गोली दी, अगली जाँच दो हफ्ते बाद");
});

test("Marathi sentence with Devanagari digits extracts every field", () => {
  assertFullVisit("सुनिता पवार, ७ महिन्यांची गरोदर, बीपी १२० बाय ८०, लोहाच्या गोळ्या दिल्या, पुढची तपासणी दोन आठवड्यांनी");
});

test("sentence without commas still works", () => {
  assertFullVisit("sunita pawar seven months pregnant bp 120 80 iron diya two weeks baad");
});

/* ---------- Individual extractors ---------- */

test("normalize lowercases, trims, converts digits, collapses spaces", () => {
  assert.equal(P.normalize("  BP   १२०  "), "bp 120");
});

test("BP in every supported spoken form", () => {
  const forms = ["BP 120 by 80", "120/80", "120 over 80", "120 bata 80", "१२० बाय ८०", "120 बटा 80", "बीपी 120/80"];
  forms.forEach((form) => assert.deepEqual(P.extractBP(form), { sys: 120, dia: 80 }, form));
  assert.equal(P.extractBP("seven months, iron given"), null);
  assert.equal(P.extractBP("visit on 12/11/2026"), null);
});

test("month from digits, words, ordinals and three languages", () => {
  ["7 months", "seven months", "सात महिने", "7 mahine", "seventh month", "7th month", "७ महीने", "सातव्या महिन्यात"]
    .forEach((form) => assert.equal(P.extractMonth(form), 7, form));
  assert.equal(P.extractMonth("come after 2 months"), null);
  assert.equal(P.extractMonth("BP 120 by 80"), null);
});

test("number words 1 to 12 in English, Hindi and Marathi", () => {
  const rows = [
    "one two three four five six seven eight nine ten eleven twelve",
    "ek do teen char paanch chhah saat aath nau das gyarah barah",
    "एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह",
    "ek don teen char paach saha saat aath nau daha akra bara",
    "एक दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा"
  ];
  rows.forEach((row) => row.split(" ").forEach((word, i) => {
    assert.equal(P.extractMonth(`${word} month`), i + 1, word);
  }));
});

test("medicines map to canonical names and may be several", () => {
  assert.deepEqual(P.extractMedicine("IFA and कैल्शियम diya"), ["iron", "calcium"]);
  assert.deepEqual(P.extractMedicine("बाळाला बीसीजी आणि पोलिओची लस दिली"), ["BCG", "polio"]);
  assert.deepEqual(P.extractMedicine("गोवर, pentavalent"), ["measles", "pentavalent"]);
  assert.deepEqual(P.extractMedicine("लोहार आडनाव"), [], "Lohar is a surname, not iron");
});

test("a medicine said as not given is not recorded", () => {
  assert.deepEqual(P.extractMedicine("iron nahi diya, calcium diya"), ["calcium"]);
  assert.deepEqual(P.extractNegatedMedicine("iron nahi diya, calcium diya"), ["iron"]);
  assert.deepEqual(P.extractMedicine("लोहाच्या गोळ्या दिल्या नाहीत"), []);
});

test("category keywords", () => {
  assert.equal(P.extractCategory("ती गरोदर आहे"), "pregnant");
  assert.equal(P.extractCategory("बाळाला पाहिले"), "newborn");
  assert.equal(P.extractCategory("newborn vaccine"), "newborn");
  assert.equal(P.extractCategory("टीका लगाया"), "vaccination");
  assert.equal(P.extractCategory("BP checked"), null);
});

/* ---------- Dates ---------- */

test("tomorrow in English, Hindi and Marathi", () => {
  ["tomorrow", "kal aaungi", "कल", "उद्या"].forEach((form) => {
    assert.equal(P.extractNextVisit(form, TODAY), "2026-11-26", form);
  });
});

test("next Monday is the next Monday after today", () => {
  assert.equal(P.extractNextVisit("next visit next Monday", TODAY), "2026-11-30");
  assert.equal(P.extractNextVisit("monday", "2026-11-30"), "2026-12-07", "said on a Monday");
});

test("days and weeks in three languages, across a year end", () => {
  assert.equal(P.extractNextVisit("in 10 days", TODAY), "2026-12-05");
  assert.equal(P.extractNextVisit("3 weeks", TODAY), "2026-12-16");
  assert.equal(P.extractNextVisit("5 दिन बाद", TODAY), "2026-11-30");
  assert.equal(P.extractNextVisit("10 दिवसांनी", TODAY), "2026-12-05");
  assert.equal(P.extractNextVisit("एक हफ्ते के बाद", TODAY), "2026-12-02");
  assert.equal(P.extractNextVisit("in two weeks", "2026-12-25"), "2027-01-08");
});

test("a medicine course length is not mistaken for the next visit", () => {
  assert.equal(P.extractNextVisit("iron for 30 days", TODAY), null);
  assert.equal(P.extractNextVisit("iron for 30 days, come in 10 days", TODAY), "2026-12-05");
});

test("BP with se, वर, aani and आणि", () => {
  const forms = ["130 se 85", "130 से 85", "130 वर 85", "130 aani 85", "130 आणि 85", "बीपी १३० वर ८५",
    "BP 130 se 85", "सात महिने आणि बीपी 130 आणि 85"];
  forms.forEach((form) => assert.deepEqual(P.extractBP(form), { sys: 130, dia: 85 }, form));
  assert.deepEqual(P.extractBP("BP 50 se 90"), { sys: 50, dia: 90 }, "kept so validate() can reject it");
});

test("'10 se 15 din' and similar are not read as BP", () => {
  ["10 se 15 din baad", "90 se 60 din", "2 आणि 3 दिवस", "12 आणि 15 तारीख"].forEach((form) => {
    assert.equal(P.extractBP(form), null, form);
  });
});

test("Hindi weekdays, in Devanagari and Latin letters", () => {
  /* TODAY is Wednesday 2026-11-25 */
  const days = [
    ["सोमवार", "somwar", "2026-11-30"], ["मंगलवार", "mangalwar", "2026-12-01"],
    ["बुधवार", "budhwar", "2026-12-02"], ["गुरुवार", "guruwar", "2026-11-26"],
    ["शुक्रवार", "shukrawar", "2026-11-27"], ["शनिवार", "shaniwar", "2026-11-28"],
    ["रविवार", "raviwar", "2026-11-29"]
  ];
  days.forEach(([hindi, latin, date]) => {
    assert.equal(P.extractNextVisit(`अगली विज़िट ${hindi} को`, TODAY), date, hindi);
    assert.equal(P.extractNextVisit(latin, TODAY), date, latin);
  });
});

test("Marathi weekday forms, and a past weekday is ignored", () => {
  const forms = { "सोमवारी": "2026-11-30", "मंगळवारी": "2026-12-01", "बुधवारी": "2026-12-02",
    "गुरुवारी": "2026-11-26", "शुक्रवारी": "2026-11-27", "शनिवारी": "2026-11-28", "रविवारी": "2026-11-29" };
  Object.entries(forms).forEach(([form, date]) => assert.equal(P.extractNextVisit(`पुढची भेट ${form}`, TODAY), date, form));
  assert.equal(P.extractNextVisit("गेल्या सोमवारी आली होती", TODAY), null);
  assert.equal(P.extractNextVisit("came last Monday", TODAY), null);
});

test("next week in three languages", () => {
  ["next week", "अगले हफ्ते", "अगले हफ़्ते", "agle hafte", "पुढच्या आठवड्यात", "pudhchya athavdyat"].forEach((form) => {
    assert.equal(P.extractNextVisit(form, TODAY), "2026-12-02", form);
  });
  assert.equal(P.extractNextVisit("next week Friday", TODAY), "2026-11-27", "a named day is more exact");
  assert.equal(P.extractNextVisit("पिछले हफ्ते", TODAY), null);
});

test("skip leaves the next visit empty", () => {
  ["skip", "Skip it", "स्किप", "छोड़ें", "छोड़ दो", "सोडा"].forEach((form) => assert.equal(P.isSkip(form), true, form));
  ["next week", "skip BP", "", "हो"].forEach((form) => assert.equal(P.isSkip(form), false, form));
  assert.deepEqual(P.missingFields({ category: "newborn", nextVisit: null }, true), [], "never blocks saving");
});

/* ---------- Names ---------- */

test("only 'Sunita' is ambiguous between Pawar and Patil", () => {
  ["Sunita", "सुनीता, 7 महीने"].forEach((form) => {
    const result = P.matchBeneficiary(form, PEOPLE);
    assert.equal(result.status, "ambiguous", form);
    assert.deepEqual(result.candidates.map((c) => c.id).sort(), ["B01", "B02"]);
  });
});

test("full names resolve, including small recognition errors", () => {
  const expect = { "Sunita Patil": "B02", "Suneeta Pavar": "B01", "सुनिता पाटिल": "B02", "Puja Shinde": "B04", "kavita": "B03" };
  Object.entries(expect).forEach(([spoken, id]) => {
    const result = P.matchBeneficiary(spoken, PEOPLE);
    assert.equal(result.status, "match", spoken);
    assert.equal(result.candidates[0].id, id, spoken);
  });
});

test("unknown names do not silently match someone else", () => {
  ["Lakshmi Wagh, 5 months pregnant", "Pooja Kamat", "Anjali Pawar", "लक्ष्मी वाघ", "bina"].forEach((form) => {
    assert.equal(P.matchBeneficiary(form, PEOPLE).status, "none", form);
  });
  const visit = P.parseVisit("Lakshmi Wagh, 5 months pregnant", PEOPLE, TODAY);
  assert.equal(visit.spokenName, "Lakshmi Wagh");
  assert.deepEqual(visit.missing, ["name", "bp"]);
});

test("a sentence with no name gives no spoken name", () => {
  assert.equal(P.extractSpokenName("7 months pregnant, BP 120 by 80"), null);
  assert.equal(P.extractSpokenName("iron tablets diye"), null);
  assert.equal(P.extractSpokenName("आज रमा वाघ, सात महिने"), "रमा वाघ");
});

test("'A or B?' accepts a surname or full name, not the shared first name", () => {
  const pair = [PEOPLE[0], PEOPLE[1]];
  assert.equal(P.pickCandidate("Patil", pair).id, "B02");
  assert.equal(P.pickCandidate("सुनीता पवार", pair).id, "B01");
  assert.equal(P.pickCandidate("Sunita", pair), null);
  assert.equal(P.pickCandidate("haan", pair), null);
});

/* ---------- Validation and missing fields ---------- */

test("BP 50 over 90 is invalid", () => {
  const visit = P.parseVisit("Sunita Pawar, 7 months pregnant, BP 50 over 90", PEOPLE, TODAY);
  assert.deepEqual(visit.bp, { sys: 50, dia: 90 });
  assert.deepEqual(visit.invalid, ["bp"]);
});

test("BP limits, and upper must exceed lower", () => {
  const bad = [[201, 90], [69, 50], [150, 131], [100, 39], [90, 90]];
  bad.forEach(([sys, dia]) => assert.deepEqual(P.validate({ bp: { sys, dia } }), ["bp"], `${sys}/${dia}`));
  [[70, 40], [200, 130]].forEach(([sys, dia]) => assert.deepEqual(P.validate({ bp: { sys, dia } }), []));
});

test("month 10 is invalid for pregnant but fine for a child", () => {
  const visit = P.parseVisit("Sunita Pawar, 10 months pregnant, BP 120/80", PEOPLE, TODAY);
  assert.equal(visit.month, 10);
  assert.deepEqual(visit.invalid, ["month"]);
  assert.deepEqual(P.validate({ category: "vaccination", month: 10 }), []);
});

test("category comes from the beneficiary and drives required fields", () => {
  const pregnant = P.parseVisit("Sunita Pawar", PEOPLE, TODAY);
  assert.equal(pregnant.category, "pregnant");
  assert.deepEqual(pregnant.missing, ["month", "bp"]);
  const child = P.parseVisit("Rekha Gaikwad polio", PEOPLE, TODAY);
  assert.equal(child.category, "newborn");
  assert.deepEqual(child.missing, []);
});

test("an existing beneficiary's stored category beats spoken words", () => {
  const cases = {
    "Sunita Pawar, TT vaccine diya": "pregnant",
    "सुनीता पवार, टीका लगाया": "pregnant",
    "Rekha Gaikwad pregnant": "newborn",
    "Archana More, baby": "vaccination"
  };
  Object.entries(cases).forEach(([text, category]) => {
    assert.equal(P.parseVisit(text, PEOPLE, TODAY).category, category, text);
  });
  /* still true for a person the worker added earlier */
  const added = { id: "NEW-1", nameLatin: "Lakshmi Wagh", nameDevanagari: "Lakshmi Wagh", category: "newborn" };
  assert.equal(P.parseVisit("Lakshmi Wagh vaccine", [...PEOPLE, added], TODAY).category, "newborn");
});

test("spoken category is used for a new person", () => {
  assert.equal(P.parseVisit("Lakshmi Wagh, newborn", PEOPLE, TODAY).category, "newborn");
  assert.equal(P.parseVisit("लक्ष्मी वाघ, गरोदर", PEOPLE, TODAY).category, "pregnant");
  assert.equal(P.parseVisit("Lakshmi Wagh", PEOPLE, TODAY).category, null);
});

test("short answers: bare number and number pair", () => {
  assert.equal(P.parseBareNumber("सातवा महिना"), 7);
  assert.equal(P.parseBareNumber("do"), 2);
  assert.equal(P.parseBareNumber("120 by 80"), null);
  assert.deepEqual(P.parseNumberPair("130 90"), { sys: 130, dia: 90 });
  assert.equal(P.parseNumberPair("2 weeks"), null);
});

/* ---------- Replies ---------- */

function assertReplies(type, replies) {
  replies.forEach((text) => assert.equal(P.classifyReply(text).type, type, text));
}

test("yes in English, Hindi and Marathi", () => {
  assertReplies("yes", ["yes", "OK", "correct", "haan", "haan ji", "sahi hai", "हाँ", "सही है", "ho", "hoy", "हो बरोबर आहे", "होय."]);
});

test("no in English, Hindi and Marathi", () => {
  assertReplies("no", ["no", "wrong", "nahi", "नहीं", "nako", "नाही", "नको", "सही नहीं है", "बरोबर नाही", "not correct"]);
});

test("cancel in English, Hindi and Marathi", () => {
  assertReplies("cancel", ["cancel", "cancel it", "raddh karo", "रद्द करें", "band karo", "बंद", "रद्द करा", "nahi, cancel"]);
});

test("anything doubtful is never treated as yes", () => {
  assertReplies("other", ["ok but BP 130 by 80", "haan 10 days", "ho gaya", "", "BP 130 by 90", "yesterday"]);
});

test("'nahi, 10 days' is a no with a correction", () => {
  const reply = P.classifyReply("nahi, 10 days");
  assert.deepEqual(reply, { type: "no", rest: "10 days" });
  assert.equal(P.extractNextVisit(reply.rest, TODAY), "2026-12-05");
  assert.equal(P.extractMonth(reply.rest), null);
  assert.equal(P.extractBP(reply.rest), null);
  assert.equal(P.matchBeneficiary(reply.rest, PEOPLE).status, "none");
});

/* ---------- Echo safeguard ---------- */

const FULL_VISIT = { month: 7, bp: { sys: 120, dia: 80 }, medicines: ["iron"], nextVisit: "2026-12-09" };

function readback(lang, category = "pregnant") {
  const name = lang === "en" ? "Sunita Pawar" : "सुनीता पवार";
  return P.buildReadback({ ...FULL_VISIT, name, category }, lang);
}

/* Every unbroken run of words inside a sentence: what a leaked echo could sound like. */
function fragments(sentence) {
  const words = P.tokenize(sentence);
  const all = [];
  for (let from = 0; from < words.length; from += 1) {
    for (let to = from + 1; to <= words.length; to += 1) all.push(words.slice(from, to).join(" "));
  }
  return all;
}

/* The same two checks the app makes before a voice reply can save. */
const wouldSave = (heard, spoken) => !P.isOwnVoice(heard, spoken) &&
  P.classifyReply(heard).type === "yes" && P.acceptVoiceYes(heard);

test("echo: the closing question is recognised as our own voice", () => {
  assert.equal(P.isEchoOf("Correct?", readback("en")), true);
  assert.equal(P.isEchoOf("सही है", readback("hi")), true);
  assert.equal(P.isEchoOf("बरोबर आहे का", readback("mr")), true);
  assert.equal(P.isEchoOf("BP 120 over 80 iron given", readback("en")), true);
});

test("echo: overlap must be MORE than 50 percent", () => {
  assert.equal(P.isEchoOf("correct thanks", "Correct?"), false, "exactly half");
  assert.equal(P.isEchoOf("correct correct thanks", "Correct?"), true);
  assert.equal(P.isEchoOf("हो", readback("mr")), false);
  assert.equal(P.isEchoOf("", readback("en")), false);
  assert.equal(P.isEchoOf("correct", ""), false, "nothing was spoken aloud");
});

test("echo: no fragment of any read-back can save", () => {
  ["en", "hi", "mr"].forEach((lang) => {
    ["pregnant", "newborn", "vaccination"].forEach((category) => {
      const spoken = readback(lang, category);
      fragments(spoken).forEach((piece) => assert.equal(wouldSave(piece, spoken), false, `${lang}: ${piece}`));
    });
  });
});

test("echo: a slightly misheard closing question still cannot save", () => {
  const misheard = { hi: ["सही हैं", "सही है जी", "सही"], mr: ["बरोबर आहेत", "बरोबर ahe", "बरोबर"], en: ["correct ji", "correct it is"] };
  Object.entries(misheard).forEach(([lang, list]) => {
    list.forEach((heard) => assert.equal(wouldSave(heard, readback(lang)), false, heard));
  });
});

test("echo: our closing question written in the other script cannot save", () => {
  ["sahi", "sahi hai", "sahi hain ji"].forEach((heard) => {
    assert.equal(wouldSave(heard, readback("hi")), false, heard);
  });
  ["barobar", "barobar ahe"].forEach((heard) => assert.equal(wouldSave(heard, readback("mr")), false, heard));
});

test("echo: a short real yes in each language still saves", () => {
  const real = { en: ["yes", "yes save", "ok"], hi: ["हाँ", "हां जी", "haan"], mr: ["हो", "होय", "ho"] };
  Object.entries(real).forEach(([lang, list]) => {
    list.forEach((heard) => assert.equal(wouldSave(heard, readback(lang)), true, heard));
  });
});

test("voice yes: only 1 to 3 words with nothing else meaningful", () => {
  ["yes", "haan ji", "हो बरोबर आहे", "सही है", "ok save it"].forEach((text) => {
    assert.equal(P.acceptVoiceYes(text), true, text);
  });
  ["", "yes that is correct", "ho ho ho ho", "wo ho gaya tha", "haan 10 days", "ho BP 130",
    "kal haan bolungi usse", "haan nahi", "ok cancel", "सही नहीं", "sunita ho"].forEach((text) => {
    assert.equal(P.acceptVoiceYes(text), false, text);
  });
});

test("echo: no spoken text holds a yes word except the closing question", () => {
  const spokenKeys = ["statusIdle", "listening", "retry", "askName", "askCategory", "askMonth", "askBp",
    "askNextVisit", "newPerson", "invalidMonth", "invalidBp", "askChange", "offerCancel", "saved",
    "cancelled", "saveFailed", "nothingToConfirm", "tapBelow", "errNoSpeech", "errNotAllowed",
    "errNetwork", "errAudio", "errGeneric"];
  const yes = new Set(Data.YES_WORDS.map(P.normalize));
  Object.entries(Data.I18N).forEach(([lang, strings]) => {
    const { question, category, ...parts } = strings.readback;
    const spoken = [...spokenKeys.map((key) => strings[key]), ...Object.values(parts), ...Object.values(category)];
    spoken.forEach((text) => {
      assert.deepEqual(P.tokenize(text).filter((word) => yes.has(word)), [], `${lang}: ${text}`);
    });
  });
});

test("echo: no fragment of any question can save or answer it", () => {
  const lakshmi = { name: "Lakshmi Wagh" };
  Object.values(Data.I18N).forEach((t) => {
    const prompts = [P.fill(t.newPerson, lakshmi), t.offerCancel, t.askChange, t.askNextVisit, t.askBp, t.askMonth];
    prompts.forEach((spoken) => fragments(spoken).forEach((piece) => {
      assert.equal(wouldSave(piece, spoken), false, piece);
    }));
    fragments(t.askBp).forEach((piece) => assert.equal(P.extractBP(piece), null, `no example BP: ${piece}`));
    fragments(t.askNextVisit).forEach((piece) => {
      assert.equal(P.isOwnVoice(piece, t.askNextVisit, { field: "nextVisit" }), true, piece);
    });
  });
});

test("echo: real answers that repeat our words are let through", () => {
  const { en, hi, mr } = Data.I18N;
  const pass = (heard, spoken, open) => assert.equal(P.isOwnVoice(heard, spoken, open), false, heard);
  pass("Sunita Patil", "Sunita Pawar or Sunita Patil?", { candidates: [PEOPLE[0], PEOPLE[1]] });
  pass("सुनीता पवार", "सुनीता पवार की सुनीता पाटील?", { candidates: [PEOPLE[0], PEOPLE[1]] });
  pass("next visit Monday", en.askNextVisit, { field: "nextVisit" });
  pass("पुढची भेट सोमवारी", mr.askNextVisit, { field: "nextVisit" });
  pass("महीना 7", hi.askMonth, { field: "month" });
  pass("cancel", en.offerCancel);
  pass("रद्द", mr.offerCancel);
  pass("नाही, बीपी 130 बाय 80", readback("mr"));
  pass("सही नहीं है", readback("hi"));
  pass("हो", P.fill(mr.newPerson, lakshmi()));
  pass("yes", P.fill(en.newPerson, lakshmi()));
  function lakshmi() { return { name: "Lakshmi Wagh" }; }
});

test("echo: the full 'A or B?' question picks nobody", () => {
  const pair = [PEOPLE[0], PEOPLE[1]];
  const spoken = "Sunita Pawar or Sunita Patil?";
  assert.equal(P.isOwnVoice(spoken, spoken, { candidates: pair }), true);
});

test("echo: results sooner than 1200 ms after speech are discarded", () => {
  assert.equal(P.isTooSoon(0), true);
  assert.equal(P.isTooSoon(1199), true);
  assert.equal(P.isTooSoon(1200), false);
  assert.equal(P.isTooSoon(null), false, "nothing was spoken aloud");
});

/* ---------- Example chips ---------- */

test("each example sentence completes a visit for a seeded beneficiary", () => {
  assert.deepEqual(Data.EXAMPLES.map((e) => e.lang), ["en", "hi", "mr"]);
  const expected = { en: "B01", hi: "B03", mr: "B04" };
  Data.EXAMPLES.forEach(({ lang, text }) => {
    const visit = P.parseVisit(text, PEOPLE, TODAY);
    assert.equal(visit.nameMatch.status, "match", lang);
    assert.equal(visit.nameMatch.candidates[0].id, expected[lang]);
    assert.deepEqual(visit.missing, [], lang);
    assert.deepEqual(visit.invalid, [], lang);
    assert.ok(visit.medicines.length && visit.nextVisit && visit.bp && visit.month, lang);
  });
});

/* ---------- Read-back ---------- */

test("read-back follows the template in all three languages", () => {
  const visit = { name: "Sunita Pawar", month: 7, bp: { sys: 120, dia: 80 }, medicines: ["iron"], nextVisit: "2026-12-09" };
  assert.equal(P.buildReadback(visit, "en"),
    "Sunita Pawar, 7 months, BP 120 over 80, iron given, next visit 9 December. Correct?");
  assert.equal(P.buildReadback({ ...visit, name: "सुनीता पवार" }, "hi"),
    "सुनीता पवार, 7 महीने, बीपी 120 बटा 80, आयरन दी गई, अगली विज़िट 9 दिसंबर. सही है?");
  assert.equal(P.buildReadback({ ...visit, name: "सुनीता पवार" }, "mr"),
    "सुनीता पवार, 7 महिने, बीपी 120 बाय 80, आयर्न दिली, पुढची भेट 9 डिसेंबर. बरोबर आहे का?");
});

test("read-back leaves out fields that were not given", () => {
  assert.equal(P.buildReadback({ name: "Rekha Gaikwad", medicines: [] }, "en"), "Rekha Gaikwad. Correct?");
});

test("read-back says the visit category in all three languages", () => {
  assert.equal(P.buildReadback({ name: "Sunita Pawar", category: "pregnant", month: 7, medicines: [] }, "en"),
    "Sunita Pawar, pregnancy visit, 7 months. Correct?");
  assert.equal(P.buildReadback({ name: "रेखा गायकवाड", category: "newborn", medicines: [] }, "hi"),
    "रेखा गायकवाड, नवजात विज़िट. सही है?");
  assert.equal(P.buildReadback({ name: "अर्चना मोरे", category: "vaccination", medicines: [] }, "mr"),
    "अर्चना मोरे, लसीकरण भेट. बरोबर आहे का?");
});

/* ---------- Honest wording ---------- */

test("saved message says this phone, and nothing mentions syncing", () => {
  assert.equal(Data.I18N.en.saved, "Saved on this phone.");
  Object.values(Data.I18N).forEach((strings) => {
    assert.equal(strings.savedOffline, undefined);
    assert.doesNotMatch(JSON.stringify(strings), /sync|सिंक/i);
  });
});

/* ---------- Data sanity ---------- */

test("15 unique mock beneficiaries, and every language has the same strings", () => {
  assert.equal(PEOPLE.length, 15);
  assert.equal(new Set(PEOPLE.map((p) => p.id)).size, 15);
  const keys = (lang) => Object.keys(Data.I18N[lang]).sort();
  assert.deepEqual(keys("mr"), keys("en"));
  assert.deepEqual(keys("hi"), keys("en"));
});

test("every beneficiary's own name matches only themselves", () => {
  PEOPLE.forEach((person) => {
    [person.nameLatin, person.nameDevanagari].forEach((name) => {
      const result = P.matchBeneficiary(name, PEOPLE);
      assert.equal(result.status, "match", name);
      assert.equal(result.candidates[0].id, person.id, name);
    });
  });
});

/* ---------- Report ---------- */

const failed = results.filter((r) => !r.ok);
failed.forEach((r) => console.log(`FAIL: ${r.name}\n  ${r.error.message}\n`));
console.log(`${results.length - failed.length} of ${results.length} passed`);
process.exitCode = failed.length ? 1 : 0;
