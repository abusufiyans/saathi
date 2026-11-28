/*
 * Saathi speech: thin wrappers around the browser's SpeechRecognition (listening)
 * and speechSynthesis (speaking). No app state and no page changes happen here.
 */
(function (root) {
  "use strict";

  const Recognition = root.SpeechRecognition || root.webkitSpeechRecognition || null;
  const synth = root.speechSynthesis || null;

  const SILENCE_MS = 2000;       // stop this long after the last words
  const FIRST_WORD_MS = 8000;    // stop if nothing at all is heard once the mic is open
  const MIC_OPEN_MS = 20000;     // longer limit while the permission prompt may be showing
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
   * Returns {stop, abort}: stop() keeps what was heard, abort() throws it away.
   */
  function listen({ lang, onInterim, onResult, onError }) {
    if (activeSession) activeSession.abort();

    const recognition = new Recognition();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = true; // we decide when she has finished
    recognition.maxAlternatives = 1;

    let heard = "";
    let errorCode = null;
    let finished = false;
    let timer = null;

    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (activeSession === session) activeSession = null;
      const harmless = !errorCode || errorCode === "no-speech" || errorCode === "aborted";
      if (heard && harmless) onResult(heard);
      else onError(errorCode || "no-speech");
    }

    function stop() {
      if (finished) return;
      clearTimeout(timer);
      timer = setTimeout(finish, STOP_GRACE_MS);
      try { recognition.stop(); } catch (error) { finish(); }
    }

    function abort() {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (activeSession === session) activeSession = null;
      try { recognition.abort(); } catch (error) { /* already stopped */ }
    }

    function waitForSilence(ms) {
      clearTimeout(timer);
      timer = setTimeout(stop, ms);
    }

    recognition.onresult = (event) => {
      if (finished) return;
      let finalText = "";
      let interimText = "";
      for (let i = 0; i < event.results.length; i += 1) {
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
    try {
      recognition.start();
      waitForSilence(MIC_OPEN_MS);
    } catch (error) {
      errorCode = "start-failed";
      setTimeout(finish, 0);
    }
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

  function cancelSpeech() {
    speakTicket += 1; // pending "done" callbacks are now stale
    clearTimeout(speakTimer);
    if (synth) synth.cancel();
  }

  /*
   * Say "text", cancelling anything already being said. onDone() runs once when
   * speech ends. With no voice available it runs after a short reading pause, so
   * the caller can simply keep the text on screen. Returns true if audio started.
   */
  function speak(text, lang, onDone) {
    cancelSpeech();
    const ticket = speakTicket;
    let done = false;
    const finish = () => {
      if (done || ticket !== speakTicket) return;
      done = true;
      clearTimeout(speakTimer);
      if (onDone) onDone();
    };

    const voice = root.SpeechSynthesisUtterance ? pickVoice(lang) : null;
    if (!voice) {
      speakTimer = setTimeout(finish, 1500 + text.length * 40);
      return false;
    }

    currentUtterance = new root.SpeechSynthesisUtterance(text);
    currentUtterance.voice = voice;
    currentUtterance.lang = voice.lang;
    currentUtterance.rate = 0.95;
    currentUtterance.onend = finish;
    currentUtterance.onerror = finish;
    synth.speak(currentUtterance);

    /* Safety net if "onend" never fires. Waits while the voice is still talking,
       so the microphone does not open on top of our own speech. */
    const watchdog = (waits) => {
      if (synth.speaking && waits > 0) speakTimer = setTimeout(() => watchdog(waits - 1), 1000);
      else finish();
    };
    speakTimer = setTimeout(() => watchdog(15), 3000 + text.length * 100);
    return true;
  }

  /* Voices load late in Chrome; asking once early makes them ready for the first prompt. */
  if (synth) synth.getVoices();

  root.SaathiSpeech = {
    isSupported, isFatal, errorKey, listen, reportOutcome, resetOutcomes, speak, cancelSpeech
  };
})(window);
