/*
 * Saathi speech: thin wrappers around the browser's SpeechRecognition (listening)
 * and speechSynthesis (speaking). No app state and no page changes happen here.
 *
 * Echo safeguard (the timing half; the word checks are in parser.js):
 *  - recognition is stopped before any speech starts;
 *  - the microphone stays shut until our speech has ended, plus MIC_REOPEN_MS;
 *  - results arriving too soon after our speech are thrown away;
 *  - the last text spoken aloud is remembered, so replies can be compared with it.
 */
(function (root) {
  "use strict";

  const Recognition = root.SpeechRecognition || root.webkitSpeechRecognition || null;
  const synth = root.speechSynthesis || null;

  const SILENCE_MS = 2000;       // stop this long after the last words
  const FIRST_WORD_MS = 8000;    // stop if nothing at all is heard once the mic is open
  const MIC_OPEN_MS = 20000;     // longer limit while the permission prompt may be showing
  const MIC_REOPEN_MS = 900;     // quiet gap between the end of our speech and listening
  const STOP_GRACE_MS = 3000;    // some webviews never fire "end" after stop()
  const MISSES_BEFORE_OFFER = 2; // Marathi failures before we offer Hindi

  /* Errors where listening again cannot help. */
  const FATAL_ERRORS = ["not-allowed", "service-not-allowed", "network", "audio-capture", "language-not-supported"];

  const ERROR_KEYS = {
    "no-speech": "errNoSpeech",
    "not-allowed": "errNotAllowed",
    "service-not-allowed": "errNotAllowed",
    network: "errNetwork",
    "audio-capture": "errAudio"
  };

  const isSupported = () => Boolean(Recognition);
  const isFatal = (code) => FATAL_ERRORS.includes(code);
  const errorKey = (code) => ERROR_KEYS[code] || "errGeneric";

  /* ===================== Listening ===================== */

  let activeSession = null;

  /*
   * Listen for one utterance. Exactly one of onResult(text) or onError(code) is
   * called, unless the session is aborted, in which case neither is.
   * The mic may open a little later; onOpen() says when it really has.
   * The error "echo" means only too-early (discarded) sound was heard.
   * Returns {stop, abort}: stop() keeps what was heard, abort() throws it away.
   */
  function listen({ lang, onOpen, onInterim, onResult, onError }) {
    if (activeSession) activeSession.abort();
    cancelSpeech(); // never listen while we are talking

    const recognition = new Recognition();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = true; // we decide when she has finished
    recognition.maxAlternatives = 1;

    let heard = "";
    let errorCode = null;
    let finished = false;
    let timer = null;
    let openTimer = null;
    let started = false;
    let discarded = 0; // how many leading results arrived too soon after our speech

    function close() {
      finished = true;
      clearTimeout(timer);
      clearTimeout(openTimer);
      if (activeSession === session) activeSession = null;
    }

    function shutMic() {
      try { recognition.abort(); } catch (error) { /* already stopped */ }
    }

    function finish() {
      if (finished) return;
      close();
      shutMic(); // fully stopped, even if "end" never fired
      const harmless = !errorCode || errorCode === "no-speech" || errorCode === "aborted";
      if (heard && harmless) onResult(heard);
      else if (discarded && harmless) onError("echo");
      else onError(errorCode || "no-speech");
    }

    function stop() {
      if (finished) return;
      if (!started) { // tapped again before the mic had opened
        close();
        onError("aborted");
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(finish, STOP_GRACE_MS);
      try { recognition.stop(); } catch (error) { finish(); }
    }

    function abort() {
      if (finished) return;
      close();
      if (started) shutMic();
    }

    function waitForSilence(ms) {
      clearTimeout(timer);
      timer = setTimeout(stop, ms);
    }

    recognition.onresult = (event) => {
      if (finished) return;
      if (root.SaathiParser.isTooSoon(msSinceSpeech())) {
        discarded = event.results.length;
        waitForSilence(SILENCE_MS);
        return;
      }
      if (event.results.length <= discarded) return;
      let finalText = "";
      let interimText = "";
      for (let i = discarded; i < event.results.length; i += 1) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalText += `${piece} `;
        else interimText += `${piece} `;
      }
      heard = `${finalText}${interimText}`.replace(/\s+/g, " ").trim();
      onInterim(heard);
      waitForSilence(SILENCE_MS);
    };
    recognition.onaudiostart = () => {
      if (!finished && !heard) waitForSilence(FIRST_WORD_MS);
    };
    recognition.onerror = (event) => { errorCode = event.error || "unknown"; };
    recognition.onend = finish;

    const session = { stop, abort };
    activeSession = session;

    function open() {
      if (finished) return;
      try {
        recognition.start();
        started = true;
        waitForSilence(MIC_OPEN_MS);
        onOpen();
      } catch (error) {
        errorCode = "start-failed";
        setTimeout(finish, 0);
      }
    }

    /* Open at once when it is safe (this keeps the user's tap), otherwise wait. */
    const since = msSinceSpeech();
    const delay = since === null ? 0 : Math.max(0, MIC_REOPEN_MS - since);
    if (delay) openTimer = setTimeout(open, delay);
    else open();
    return session;
  }

  /* ===================== Language fallback ===================== */

  let marathiMisses = 0;

  /* Call after every voice attempt. Returns "hi-IN" when Hindi should be offered. */
  function reportOutcome(recognitionLang, useful) {
    if (recognitionLang !== "mr-IN") return null;
    marathiMisses = useful ? 0 : marathiMisses + 1;
    if (marathiMisses < MISSES_BEFORE_OFFER) return null;
    marathiMisses = 0;
    return "hi-IN";
  }

  const resetOutcomes = () => { marathiMisses = 0; };

  /* ===================== Speaking ===================== */

  let speakTicket = 0;
  let speakTimer = null;
  let currentUtterance = null; // Chrome can drop "onend" if the utterance is garbage-collected

  const voiceLang = (voice) => voice.lang.toLowerCase().replace("_", "-");

  /* Best voice: exact language, same language, Hindi for Marathi (same script), then any. */
  function pickVoice(lang) {
    const voices = synth ? synth.getVoices() : [];
    if (!voices.length) return null;
    const wanted = lang.toLowerCase();
    const base = wanted.split("-")[0];
    return voices.find((v) => voiceLang(v) === wanted) ||
      voices.find((v) => voiceLang(v).split("-")[0] === base) ||
      (base === "mr" && voices.find((v) => voiceLang(v).startsWith("hi"))) ||
      voices.find((v) => v.default) ||
      voices[0];
  }

  let speakingNow = false;   // audio of ours may be playing
  let speechEndedAt = null;  // when it last stopped
  let lastSpokenText = "";

  /* 0 while we are talking, null if we have never spoken aloud. */
  function msSinceSpeech() {
    if (speakingNow) return 0;
    return speechEndedAt === null ? null : Date.now() - speechEndedAt;
  }

  function markSpeechEnded() {
    if (!speakingNow) return;
    speakingNow = false;
    speechEndedAt = Date.now();
  }

  const lastSpoken = () => lastSpokenText;

  function cancelSpeech() {
    speakTicket += 1; // pending "done" callbacks are now stale
    clearTimeout(speakTimer);
    if (synth) synth.cancel();
    markSpeechEnded();
  }

  /*
   * Say "text", cancelling anything already being said. Recognition is stopped
   * first. onDone() runs once when speech ends. With no voice available it runs
   * after a short reading pause, so the caller can simply keep the text on
   * screen. Returns true if audio started.
   */
  function speak(text, lang, onDone) {
    if (activeSession) activeSession.abort(); // the mic is closed before we make any sound
    cancelSpeech();
    const ticket = speakTicket;
    let done = false;
    const finish = () => {
      if (done || ticket !== speakTicket) return;
      done = true;
      clearTimeout(speakTimer);
      markSpeechEnded();
      if (onDone) onDone();
    };

    const voice = root.SpeechSynthesisUtterance ? pickVoice(lang) : null;
    if (!voice) {
      lastSpokenText = ""; // nothing audible, so nothing can echo
      speakTimer = setTimeout(finish, 1500 + text.length * 40);
      return false;
    }
    speakingNow = true;
    lastSpokenText = text;

    currentUtterance = new root.SpeechSynthesisUtterance(text);
    currentUtterance.voice = voice;
    currentUtterance.lang = voice.lang;
    currentUtterance.rate = 0.95;
    currentUtterance.onend = finish;
    currentUtterance.onerror = finish;
    synth.speak(currentUtterance);

    /* Fallback if "onend" never fires: a time limit based on the text length.
       It waits (at most 15 s more) while the voice is still talking, then
       forces silence before reporting that speech has ended. */
    const watchdog = (waits) => {
      if (synth.speaking && waits > 0) {
        speakTimer = setTimeout(() => watchdog(waits - 1), 1000);
        return;
      }
      synth.cancel();
      finish();
    };
    speakTimer = setTimeout(() => watchdog(15), 3000 + text.length * 100);
    return true;
  }

  /* Voices load late in Chrome; asking once early makes them ready for the first prompt. */
  if (synth) synth.getVoices();

  root.SaathiSpeech = {
    isSupported, isFatal, errorKey, listen, reportOutcome, resetOutcomes, speak, cancelSpeech,
    lastSpoken
  };
})(window);
