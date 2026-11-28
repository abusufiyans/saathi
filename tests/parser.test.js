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
