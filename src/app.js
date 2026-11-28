/*
 * Saathi app: screen rendering and the conversation state machine.
 *
 * States: idle -> listening -> (askingDisambiguation | askingNewPerson | askingMissing)*
 *         -> confirming -> saved
 * "listening" is temporary: app.resumeState remembers which question is open.
 * Typed (demo) text and spoken text both enter through handleInput().
 * Only save() writes a visit, and it is reached only by an explicit yes.
 */
(function () {
  "use strict";

  const Data = window.SaathiData;
  const P = window.SaathiParser;
  const Speech = window.SaathiSpeech;

  const VISITS_KEY = "saathi.visits";
  const PEOPLE_KEY = "saathi.beneficiaries"; // people added by the worker
  const MAX_FAILURES = 2;    // after this many misses we stop re-listening and show buttons
  const REOPEN_MIC_MS = 400; // gap so the mic does not hear the end of our own "Correct?"

  const WAITING_STATES = ["askingMissing", "askingDisambiguation", "askingNewPerson", "confirming"];
  const ASK_KEYS = { name: "askName", category: "askCategory", month: "askMonth", bp: "askBp" };
  const NAME_CUE = /(^|\s)(name|naam|nav|नाम|नाव)(\s|$)/u;

  const app = {
    lang: Data.DEFAULT_LANG,
    state: "idle",
    resumeState: "idle",
    record: null,        // the visit being built, not yet saved
    savedRecord: null,   // the visit just saved, shown with a green border
    askingField: null,
    invalid: null,       // {field, value} while re-asking an impossible value
    invalidCount: 0,
    awaitingCorrection: false,
    otherReplies: 0,
    failures: 0,
    showTaps: false,
    voiceTurn: false,    // last input was spoken, so reopen the mic after our question
    turn: 0,             // bumps on every new prompt or action; stale callbacks check it
    session: null,       // active listening session
    recognitionOverride: null,
    offerHindi: false,
    transcript: "",
    keypad: { sys: "", dia: "", part: "sys" },
    message: () => t("statusIdle")
  };

  const el = (id) => document.getElementById(id);
  const t = (key) => Data.I18N[app.lang][key];
  /* The state that matters for the conversation, looking through "listening". */
  const current = () => (app.state === "listening" ? app.resumeState : app.state);
  const isWaiting = () => WAITING_STATES.includes(current());
  const speechLang = () => Data.LANGS[app.lang].recognition;
  const recognitionLang = () => app.recognitionOverride || speechLang();
  const displayName = (person) => (app.lang === "en" ? person.nameLatin : person.nameDevanagari);

  /* ===================== Storage ===================== */

  function loadList(key) {
    try {
      const list = JSON.parse(window.localStorage.getItem(key) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (error) {
      return [];
    }
  }

  /* Throws if storage is full or blocked, so we never claim "Saved" falsely. */
  function appendToList(key, item) {
    const list = loadList(key);
    list.push(item);
    window.localStorage.setItem(key, JSON.stringify(list));
  }

  const people = () => Data.BENEFICIARIES.concat(loadList(PEOPLE_KEY));

  /* ===================== The record ===================== */

  function newRecord() {
    return {
      person: null, candidates: [], spokenName: null,
      category: null, categorySpoken: false,
      month: null, bp: null, medicines: [], nextVisit: null
    };
  }

  function setCategory(category) {
    app.record.category = category;
    app.record.categorySpoken = true;
  }

  /* A spoken category wins; otherwise it comes from the chosen beneficiary. */
  function setPerson(person) {
    const record = app.record;
    record.person = person;
    record.candidates = [];
    record.spokenName = null;
    if (!record.categorySpoken) record.category = person.category || null;
  }

  function setUnknownName(spokenName, candidates) {
    app.record.person = null;
    app.record.spokenName = spokenName;
    app.record.candidates = candidates;
  }

  /* Works out who the text is about. False if it holds nothing like a name. */
  function resolveName(text) {
    const match = P.matchBeneficiary(text, people());
    if (match.status === "match") setPerson(match.candidates[0]);
    else if (match.status === "ambiguous") setUnknownName(null, match.candidates);
    else {
      const spoken = P.extractSpokenName(text);
      if (!spoken) return false;
      setUnknownName(spoken, []);
    }
    return true;
  }

  /* Copies every field found in the text into the record. True if any was found.
     With replaceMedicines, newly named medicines replace the old list. */
  function mergeText(text, replaceMedicines = false) {
    const record = app.record;
    const found = P.extractFields(text, new Date());
    const negated = P.extractNegatedMedicine(text);
    let changed = false;

    if (found.category) { setCategory(found.category); changed = true; }
    ["month", "bp", "nextVisit"].forEach((key) => {
      if (found[key] !== null) { record[key] = found[key]; changed = true; }
    });
    if (found.medicines.length) {
      const base = replaceMedicines ? [] : record.medicines;
      record.medicines = [...new Set(base.concat(found.medicines))];
      changed = true;
    }
    if (negated.some((m) => record.medicines.includes(m))) {
      record.medicines = record.medicines.filter((m) => !negated.includes(m));
      changed = true;
    }
    return changed;
  }

  /* "nahi, 10 days": change only what the correction mentions. */
  function applyCorrection(text) {
    const record = app.record;
    const oldCategory = record.category;
    const match = P.matchBeneficiary(text, people());
    let nameChanged = true;

    if (match.status === "match" && match.candidates[0].id !== record.person.id) {
      setPerson(match.candidates[0]);
    } else if (match.status === "ambiguous") {
      setUnknownName(null, match.candidates);
    } else if (match.status === "none" && NAME_CUE.test(P.normalize(text)) && P.extractSpokenName(text)) {
      setUnknownName(P.extractSpokenName(text), []);
    } else {
      nameChanged = false;
    }

    let fieldsChanged = mergeText(text, true);
    const pair = P.extractBP(text) ? null : P.parseNumberPair(text);
    if (pair) { record.bp = pair; fieldsChanged = true; }

    /* A pregnancy month means something else once the visit type changes. */
    const typeFlipped = oldCategory !== record.category && [oldCategory, record.category].includes("pregnant");
    if (typeFlipped && P.extractMonth(text) === null) record.month = null;

    return nameChanged || fieldsChanged;
  }

  /* Fields in the shape the read-back and the screen need. */
  function viewOf(record) {
    let name = record.spokenName;
    if (record.person) name = displayName(record.person);
    else if (record.candidates.length) name = `${record.candidates.map(displayName).join(" / ")} ?`;
    return {
      name,
      category: record.category,
      month: record.month,
      bp: record.bp,
      medicines: record.medicines,
      nextVisit: record.nextVisit
    };
  }

  /* ===================== Prompts and speaking ===================== */

  /* The open question, in the current language. */
  function question() {
    const record = app.record;
    switch (current()) {
      case "askingDisambiguation":
        return P.fill(t("disambiguate"), { options: record.candidates.map(displayName).join(` ${t("or")} `) });
      case "askingNewPerson":
        return P.fill(t("newPerson"), { name: record.spokenName });
      case "askingMissing": {
        const bad = app.invalid;
        if (!bad || bad.field !== app.askingField) return t(ASK_KEYS[app.askingField]);
        if (bad.field === "month") return P.fill(t("invalidMonth"), { value: P.spellDigits(bad.value) });
        return P.fill(t("invalidBp"), { sys: P.spellDigits(bad.value.sys), dia: P.spellDigits(bad.value.dia) });
      }
      case "confirming":
        return app.awaitingCorrection ? t("askChange") : P.buildReadback(viewOf(record), app.lang);
      default:
        return t("statusIdle");
    }
  }

  /* Show and speak a message. "build" is a function so a language switch can redraw it. */
  function say(build) {
    app.message = build;
    app.turn += 1;
    const turn = app.turn;
    render();
    revealPrompt();
    Speech.speak(build(), speechLang(), () => {
      window.setTimeout(() => {
        const loop = app.voiceTurn && !app.showTaps && Speech.isSupported() && isWaiting();
        if (turn === app.turn && loop) startListening();
      }, REOPEN_MIC_MS);
    });
  }

  function ask(state, field = null) {
    app.state = state;
    app.askingField = field;
    say(question);
  }

  /* ===================== Conversation flow ===================== */

  /* Decide the next step. Order: who, impossible values, missing values, confirm. */
  function advance(keepTaps = false) {
    const record = app.record;
    app.failures = 0;
    app.otherReplies = 0;
    app.awaitingCorrection = false;
    app.showTaps = keepTaps;
    app.keypad = { sys: "", dia: "", part: "sys" };

    if (!record.person) {
      if (record.candidates.length) return ask("askingDisambiguation");
      if (record.spokenName) return ask("askingNewPerson");
      return ask("askingMissing", "name");
    }

    const bad = P.validate(record)[0];
    if (bad) {
      app.invalid = { field: bad, value: record[bad] };
      record[bad] = null; // an impossible value is never kept
      app.invalidCount += 1;
      if (app.invalidCount >= MAX_FAILURES) { app.showTaps = true; app.voiceTurn = false; }
      return ask("askingMissing", bad);
    }
    /* Keep re-asking a rejected value until she gives it or says "no". */
    if (app.invalid && record[app.invalid.field] === null &&
        !(app.invalid.field === "month" && record.category !== "pregnant")) {
      return ask("askingMissing", app.invalid.field);
    }
    app.invalid = null;
    app.invalidCount = 0;

    const missing = P.missingFields(record, true)[0];
    if (missing) return ask("askingMissing", missing);
    return ask("confirming");
  }

  /* A reply we could not use. After two in a row, switch to tap buttons. */
  function fail(reasonKey = "retry") {
    app.failures += 1;
    const giveUp = app.failures >= MAX_FAILURES;
    if (giveUp) { app.showTaps = true; app.voiceTurn = false; }
    say(() => {
      const reason = giveUp && reasonKey === "retry" ? "" : t(reasonKey);
      const hint = giveUp ? t("tapBelow") : "";
      const next = isWaiting() ? question() : "";
      return [reason, hint, next].filter(Boolean).join(" ") || t("statusIdle");
    });
    return false;
  }

  function resetConversation() {
    Object.assign(app, {
      record: null, askingField: null, invalid: null, invalidCount: 0,
      awaitingCorrection: false, otherReplies: 0, failures: 0, showTaps: false,
      keypad: { sys: "", dia: "", part: "sys" }
    });
  }

  function beginRecord() {
    resetConversation();
    app.savedRecord = null;
    app.record = newRecord();
    app.state = "idle";
  }

  /* The first sentence of a visit. */
  function startVisit(text) {
    if (P.classifyReply(text).type !== "other") {
      app.voiceTurn = false;
      say(() => t("nothingToConfirm"));
      return true;
    }
    const parsed = P.parseVisit(text, people(), new Date());
    const hasName = parsed.nameMatch.status !== "none" || parsed.spokenName;
    const hasFields = parsed.category || parsed.month !== null || parsed.bp ||
      parsed.medicines.length || parsed.nextVisit;
    if (!hasName && !hasFields) return fail();

    beginRecord();
    resolveName(text);
    mergeText(text);
    advance();
    return true;
  }

  function handleConfirm(text) {
    const reply = P.classifyReply(text);
    if (reply.type === "cancel") { discard(); return true; }
    if (reply.type === "yes") { save(); return true; }

    if (reply.type === "no") {
      if (reply.rest && applyCorrection(reply.rest)) { advance(); return true; }
      app.awaitingCorrection = true;
      app.failures = 0;
      app.otherReplies = 0;
      app.showTaps = false;
      say(question);
      return true;
    }
    if (app.awaitingCorrection && applyCorrection(text)) { advance(); return true; }

    /* Anything else: repeat once, then offer to cancel and stop re-listening. */
    app.otherReplies += 1;
    if (app.otherReplies === 1) {
      say(question);
    } else {
      app.voiceTurn = false;
      app.showTaps = true;
      say(() => t("offerCancel"));
    }
    return false;
  }

  function handleMissing(text) {
    const field = app.askingField;
    const reply = P.classifyReply(text);
    if (reply.type === "cancel") { discard(); return true; }

    /* "no" skips a rejected value only when the field is not required. */
    const required = P.missingFields(app.record, Boolean(app.record.person)).includes(field);
    if (reply.type === "no" && !reply.rest && !required) {
      app.invalid = null;
      advance();
      return true;
    }
    const content = reply.type === "no" ? reply.rest : text;

    if (field === "name") {
      const named = resolveName(content);
      const extra = mergeText(content);
      if (!named && !extra) return fail();
      advance();
      return true;
    }

    let value = null;
    if (field === "category") value = P.extractCategory(content);
    if (field === "month") value = P.extractMonth(content) ?? P.parseBareNumber(content);
    if (field === "bp") value = P.extractBP(content) || P.parseNumberPair(content);
    const extra = mergeText(content);
    if (value === null && !extra) return fail();
    if (value !== null) {
      if (field === "category") setCategory(value);
      else app.record[field] = value;
    }
    advance();
    return true;
  }

  /* "Sunita Pawar or Sunita Patil?" */
  function handleDisambiguation(text) {
    const reply = P.classifyReply(text);
    if (reply.type === "cancel") { discard(); return true; }
    const content = reply.type === "no" ? reply.rest : text;

    let chosen = P.pickCandidate(content, app.record.candidates);
    if (!chosen) {
      const other = P.matchBeneficiary(content, people());
      if (other.status === "match") chosen = other.candidates[0];
    }
    if (chosen) {
      setPerson(chosen);
      mergeText(content);
      advance();
      return true;
    }
    if (reply.type === "no") { // neither of them
      setUnknownName(P.extractSpokenName(content), []);
      mergeText(content);
      advance();
      return true;
    }
    if (mergeText(content)) { advance(); return true; }
    return fail();
  }

  function addNewPerson() {
    const name = app.record.spokenName;
    /* Stored only if the visit is saved, so cancelling leaves nothing behind. */
    setPerson({ id: `NEW-${Date.now()}`, nameLatin: name, nameDevanagari: name, category: null, isNew: true });
  }

  function handleNewPerson(text) {
    const reply = P.classifyReply(text);
    if (reply.type === "cancel") { discard(); return true; }
    if (reply.type === "yes") {
      addNewPerson();
      advance();
      return true;
    }
    if (reply.type === "no") {
      setUnknownName(null, []);
      if (reply.rest) {
        resolveName(reply.rest);
        mergeText(reply.rest);
      }
      advance();
      return true;
    }
    if (P.matchBeneficiary(text, people()).status !== "none") {
      resolveName(text);
      mergeText(text);
      advance();
      return true;
    }
    if (mergeText(text)) { advance(); return true; }
    return fail();
  }

  /* One door for spoken and typed text. Returns false if the text was not usable. */
  function handleInput(raw, source) {
    const text = raw.trim();
    if (!text) return false;
    app.transcript = text;
    app.voiceTurn = source === "voice";
    switch (app.state) {
      case "confirming": return handleConfirm(text);
      case "askingMissing": return handleMissing(text);
      case "askingDisambiguation": return handleDisambiguation(text);
      case "askingNewPerson": return handleNewPerson(text);
      default: return startVisit(text);
    }
  }

  /* Reached only from an explicit yes (spoken, typed or tapped). */
  function save() {
    const record = app.record;
    if (app.state !== "confirming" || !record) return;
    if (!record.person || P.missingFields(record, true).length || P.validate(record).length) {
      advance(); // last guard: never store an incomplete or impossible visit
      return;
    }
    const { person } = record;
    const now = new Date();
    app.voiceTurn = false;
    try {
      appendToList(VISITS_KEY, {
        id: `V-${now.getTime()}`,
        savedAt: now.toISOString(),
        beneficiaryId: person.id,
        nameLatin: person.nameLatin,
        nameDevanagari: person.nameDevanagari,
        category: record.category,
        month: record.month,
        bp: record.bp,
        medicines: record.medicines,
        nextVisit: record.nextVisit
      });
    } catch (error) {
      say(() => t("saveFailed")); // stay in confirming; the record is not lost
      return;
    }
    if (person.isNew) {
      try {
        appendToList(PEOPLE_KEY, {
          id: person.id, nameLatin: person.nameLatin,
          nameDevanagari: person.nameDevanagari, category: record.category
        });
      } catch (error) {
        console.warn("Visit saved, but the new name could not be remembered.", error);
      }
    }
    resetConversation();
    app.savedRecord = record;
    app.state = "saved";
    const offline = navigator.onLine === false;
    say(() => t(offline ? "savedOffline" : "saved"));
  }

  function discard() {
    resetConversation();
    app.savedRecord = null;
    app.state = "idle";
    app.voiceTurn = false;
    say(() => t("cancelled"));
  }

  /* ===================== Listening ===================== */

  function startListening() {
    if (!Speech.isSupported() || app.state === "listening") return;
    Speech.cancelSpeech();
    app.turn += 1;
    app.resumeState = app.state;
    app.state = "listening";
    app.transcript = "";
    if (!isWaiting()) app.message = () => t("listening"); // else keep the question on screen

    const lang = recognitionLang();
    const endListening = () => {
      app.state = app.resumeState;
      app.session = null;
    };
    app.session = Speech.listen({
      lang,
      onInterim: (text) => {
        app.transcript = text;
        renderTranscript();
      },
      onResult: (text) => {
        endListening();
        const useful = handleInput(text, "voice");
        offerFallback(Speech.reportOutcome(lang, useful));
      },
      onError: (code) => {
        endListening();
        handleSpeechError(code, lang);
      }
    });
    render();
  }

  function handleSpeechError(code, lang) {
    if (code === "aborted") {
      app.message = isWaiting() ? question : () => t("statusIdle");
      render();
      return;
    }
    if (Speech.isFatal(code)) { // listening again cannot help
      app.voiceTurn = false;
      app.showTaps = true;
      if (code === "language-not-supported" && lang === "mr-IN") offerFallback("hi-IN");
      say(() => [t(Speech.errorKey(code)), isWaiting() ? question() : ""].join(" ").trim());
      return;
    }
    app.voiceTurn = true;
    fail(Speech.errorKey(code));
    offerFallback(Speech.reportOutcome(lang, false));
  }

  function offerFallback(suggested) {
    if (!suggested || app.lang !== "mr" || app.recognitionOverride) return;
    app.offerHindi = true;
    render();
  }

  /* Stop talking and listening before handling a new action. */
  function interrupt() {
    app.turn += 1;
    Speech.cancelSpeech();
    if (app.state !== "listening") return;
    if (app.session) app.session.abort();
    app.session = null;
    app.state = app.resumeState;
    app.message = isWaiting() ? question : () => t("statusIdle");
  }

  /* ===================== Tap buttons ===================== */

  function onTap(action) {
    interrupt();
    app.voiceTurn = false;
    app.failures = 0;
    action();
  }

  /* A tapped value. Buttons stay up for the next question, since she is tapping. */
  function tapValue(field, value) {
    if (!app.record) beginRecord();
    if (field === "name") setPerson(value);
    else if (field === "category") setCategory(value);
    else app.record[field] = value;
    advance(true);
  }

  function button(label, className, action) {
    const node = document.createElement("button");
    node.type = "button";
    node.className = `choice ${className}`;
    node.textContent = label;
    node.addEventListener("click", () => onTap(action));
    return node;
  }

  function group(className, children) {
    const node = document.createElement("div");
    node.className = `choice-group ${className}`;
    node.append(...children);
    return node;
  }

  const nameButtons = (list) => group("names", list.map((person) =>
    button(displayName(person), "option", () => tapValue("name", person))));

  const categoryButtons = () => group("stack", Object.keys(Data.CATEGORY_KEYWORDS).map((category) =>
    button(t("categories")[category], "option", () => tapValue("category", category))));

  const monthButtons = () => group("grid", [1, 2, 3, 4, 5, 6, 7, 8, 9].map((month) =>
    button(String(month), "option number", () => tapValue("month", month))));

  /* Number pad for BP. Nothing is pre-filled, so no value is saved that she did not enter. */
  function bpKeypad() {
    const pad = app.keypad;
    const redraw = () => { app.showTaps = true; render(); };
    const slot = (part, label) => button(`${label}: ${pad[part] || "___"}`,
      pad.part === part ? "slot active" : "slot", () => { pad.part = part; redraw(); });
    const press = (digit) => button(String(digit), "option number", () => {
      if (pad[pad.part].length < 3) pad[pad.part] += digit;
      if (pad.part === "sys" && pad.sys.length === 3) pad.part = "dia";
      redraw();
    });
    const erase = button(t("btnErase"), "plain", () => {
      pad[pad.part] = pad[pad.part].slice(0, -1);
      redraw();
    });
    const complete = pad.sys.length >= 2 && pad.dia.length >= 2;
    const next = button(t(complete ? "btnDone" : "btnNext"), "primary", () => {
      if (complete) tapValue("bp", { sys: Number(pad.sys), dia: Number(pad.dia) });
      else { pad.part = pad.sys.length >= 2 ? "dia" : "sys"; redraw(); }
    });
    next.disabled = !complete && pad[pad.part].length < 2;
    return group("keypad", [
      group("slots", [slot("sys", t("bpSys")), slot("dia", t("bpDia"))]),
      group("grid", [...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(press), erase, press(0), next])
    ]);
  }

  function choiceNodes() {
    const state = current();
    const cancel = () => button(t("btnCancel"), "danger", discard);
    if (state === "confirming") {
      return [group("answers", [
        button(t("btnYes"), "primary", save),
        button(t("btnNo"), "plain", () => handleConfirm("no")),
        cancel()
      ])];
    }
    if (state === "askingNewPerson") {
      return [group("answers", [
        button(t("btnYesAdd"), "primary", () => { addNewPerson(); advance(true); }),
        button(t("btnNo"), "plain", () => handleNewPerson("no")),
        cancel()
      ])];
    }
    if (state === "askingDisambiguation") return [nameButtons(app.record.candidates), cancel()];
    if (state === "askingMissing") {
      const makers = {
        name: () => nameButtons(people()),
        category: categoryButtons,
        month: monthButtons,
        bp: bpKeypad
      };
      return app.showTaps ? [makers[app.askingField](), cancel()] : [cancel()];
    }
    return app.showTaps ? [nameButtons(people())] : [];
  }

  /* ===================== Rendering ===================== */

  function renderTranscript() {
    el("transcript").textContent = app.transcript || t("transcriptEmpty");
    el("transcript").classList.toggle("empty", !app.transcript);
  }

  function fieldRows(view) {
    const labels = t("fields");
    return [
      ["name", view.name],
      ["category", view.category && t("categories")[view.category]],
      ["month", view.month],
      ["bp", view.bp && `${view.bp.sys} / ${view.bp.dia}`],
      ["medicine", view.medicines.map((m) => P.medicineLabel(m, app.lang)).join(", ")],
      ["nextVisit", view.nextVisit && P.formatDate(view.nextVisit, app.lang)]
    ].map(([key, value]) => ({ key, label: labels[key], value }));
  }

  function renderReadback() {
    const record = app.savedRecord || app.record;
    const card = el("readback-card");
    card.hidden = !record;
    if (!record) return;

    const saved = Boolean(app.savedRecord);
    card.classList.toggle("confirmed", saved);
    el("badge").textContent = t(saved ? "badgeSaved" : "badgeCheck");

    const required = saved ? [] : P.missingFields(record, Boolean(record.person));
    const list = el("fields");
    list.replaceChildren();
    fieldRows(viewOf(record)).forEach(({ key, label, value }) => {
      const wanted = required.includes(key) || (!saved && app.askingField === key);
      if (!value && !wanted) return;
      const term = document.createElement("dt");
      term.textContent = label;
      const detail = document.createElement("dd");
      detail.textContent = value || "—";
      if (!value) detail.className = "missing";
      list.append(term, detail);
    });
  }

  function renderSaved() {
    const visits = loadList(VISITS_KEY).slice().reverse(); // newest first
    el("saved-empty").hidden = visits.length > 0;
    el("saved-list").replaceChildren(...visits.map((visit) => {
      const view = { ...visit, name: displayName(visit), medicines: visit.medicines || [] };
      const item = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = view.name;
      const details = document.createElement("span");
      details.textContent = fieldRows(view)
        .filter((row) => row.key !== "name" && row.value)
        .map((row) => `${row.label}: ${row.value}`)
        .join(" · ");
      const when = document.createElement("small");
      const day = new Date(visit.savedAt);
      when.textContent = `${t("savedOn")}: ${day.getDate()} ${t("months")[day.getMonth()]}`;
      item.append(title, details, when);
      return item;
    }));
  }

  function renderChoices() {
    el("choices").replaceChildren(...choiceNodes());
  }

  /* On small screens: put the question at the top so it can be read in full.
     When she is tapping instead of speaking, bring the buttons into view. */
  function revealPrompt() {
    if (app.showTaps && current() !== "confirming") el("choices").scrollIntoView({ block: "nearest" });
    else el("status").scrollIntoView({ block: isWaiting() ? "start" : "nearest" });
  }

  function render() {
    const listening = app.state === "listening";
    document.documentElement.lang = app.lang;
    document.body.dataset.state = app.state;
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    document.querySelectorAll("[data-lang]").forEach((node) => {
      node.setAttribute("aria-pressed", String(node.dataset.lang === app.lang));
    });
    el("lang-toggle").setAttribute("aria-label", t("langGroup"));
    el("demo-input").placeholder = t("demoPlaceholder");
    el("banner").hidden = Speech.isSupported();

    const mic = el("mic-btn");
    mic.classList.toggle("listening", listening);
    mic.classList.toggle("unsupported", !Speech.isSupported());
    mic.setAttribute("aria-label", t("micLabel"));
    mic.setAttribute("aria-pressed", String(listening));
    el("mic-hint").textContent = t(listening ? "micStop" : "micStart");

    el("status").textContent = app.message();
    el("offer").hidden = !app.offerHindi;
    renderTranscript();
    renderReadback();
    renderChoices();
    renderSaved();
  }

  /* ===================== Wiring ===================== */

  function setLanguage(lang) {
    interrupt();
    app.lang = lang;
    app.voiceTurn = false;
    app.recognitionOverride = null;
    app.offerHindi = false;
    Speech.resetOutcomes();
    render();
  }

  el("mic-btn").addEventListener("click", () => {
    if (!Speech.isSupported()) {
      app.message = () => t("banner");
      render();
      el("demo-input").focus();
      return;
    }
    if (app.state === "listening") {
      app.session.stop(); // keep what was heard
      return;
    }
    app.voiceTurn = true;
    startListening();
  });

  el("demo-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = el("demo-input");
    const text = input.value;
    if (!text.trim()) return;
    input.value = "";
    interrupt();
    handleInput(text, "typed");
  });

  document.querySelectorAll("[data-lang]").forEach((node) => {
    node.addEventListener("click", () => setLanguage(node.dataset.lang));
  });

  el("offer-btn").addEventListener("click", () => {
    app.recognitionOverride = "hi-IN";
    app.offerHindi = false;
    render();
  });

  /* Leaving the page: close the mic and stop talking. */
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    interrupt();
    app.voiceTurn = false;
    render();
  });

  render();
})();
