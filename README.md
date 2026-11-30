# Saathi

A voice-first visit logger for ASHA health workers in Maharashtra, India. The worker says one sentence about a visit. Saathi picks out the fields, reads them back, and saves only after she says yes.

Marathi (default), Hindi and English. Plain HTML, CSS and JavaScript, served by nginx in Docker. No npm, no build tools, no frameworks, no CDN links, no `.env` file and no secret keys.

All beneficiary names in the app are **mock data**, not real people.

## Run

```
docker compose up --build
```

Then open http://localhost:3000

Stop it with `docker compose down`.

## How it works

1. Tap the mic and say the visit.
2. If the name could be two people, or is new, Saathi asks. If a required field is missing, it asks for one field at a time. Every visit needs a name and type; a pregnancy visit also needs month and BP.
3. A known beneficiary keeps her **stored visit type**. A type said aloud ("vaccine", "newborn") is used only for a new person. The type is shown on screen and said in the read-back.
4. Impossible values (BP outside 70-200 / 40-130, upper not above lower, pregnancy month outside 1-9) are rejected, read out digit by digit and asked again.
5. If it did not catch a next-visit date, it asks **once**: "When is the next visit?" Say a day, or say **skip**. An empty date never blocks saving.
6. Saathi reads the record back. **Yes** saves, **no** plus a correction changes only those fields, **cancel** discards. Nothing is saved without a yes. Big Yes / No / Cancel buttons stay at the bottom of the screen.
7. After two misses in a row it stops re-opening the mic and waits for a tap.

Visits are stored in the browser's `localStorage` (`saathi.visits`) on that device only.

## Echo safeguard

The read-back ends with "Correct?", "सही है?" or "बरोबर आहे का?", and these contain yes words. So that the app cannot confirm its own question:

- Recognition is stopped before the app speaks.
- The mic opens only after speech has ended, plus 900 ms. If the browser never reports the end, a time limit based on the text length is used and speech is cut off first. The mic button pulses only when the mic is really open.
- Anything that arrives within 1200 ms after speech ended is discarded.
- A result is discarded if more than half of its words are in what the app just said.
- A spoken yes counts only if it is 1 to 3 words, contains a yes word and nothing else meaningful. A yes word the app has just said does not count.

**What this means in use:** after the read-back, say **हो**, **हाँ** or **yes**, or tap the green button. Repeating the question ("सही है", "बरोबर आहे", "correct") is ignored, and the screen says why.

**Exceptions to the "more than half" rule.** Some real answers repeat the app's words. These are let through; none of them can save a visit: "no" and "cancel"; a name that answers "A or B?"; and a month, BP or next-visit date that the app did not itself say. Nothing containing a yes word gets an exception. Spoken prompts are also worded so that they contain no yes word (apart from the closing question) and no example answer.

## Demo with the example chips (no microphone needed)

Under the **Demo mode** box are three **Try an example** chips: English, हिन्दी and मराठी.

1. Tap a chip. It fills the box with a full visit sentence. Nothing is sent yet.
2. Press **Send**. Saathi reads the record back.
3. Tap the green **Yes** button (or type `yes`, `haan` or `ho` and send).

| Chip | Beneficiary | Also shows |
|---|---|---|
| English | Sunita Pawar | "next checkup in two weeks" |
| हिन्दी | कविता जाधव | BP said as "110 से 70", a Hindi weekday, two medicines |
| मराठी | पूजा शिंदे | Devanagari digits, "वर" for BP, "पुढच्या आठवड्यात" |

The chips work whatever screen language is selected. They are hidden while a visit is in progress.

## More demos to type

Tap **English**, then type each line and press **Send**.

Two similar names, the next-visit question, then a correction:

```
Sunita, 7 months, BP 120 by 80
Patil
skip
nahi, 10 days
yes
```

New person and a rejected value:

```
Lakshmi Wagh
yes
pregnant
10
7
50 over 90
110 70
next week
yes
```

Marathi (tap **मराठी** first):

```
सुनीता पवार, सात महिने, बीपी १२० बाय ८०, लोहाच्या गोळ्या दिल्या, दोन आठवड्यांनी
हो
```

To see the tap buttons, type `Pooja Shinde`, then type `hmm hmm` twice.

Typed text skips the echo checks, since typing cannot be an echo. To clear saved data, use your browser's "clear site data" for localhost.

## Tests

The parser and the echo word checks have no dependencies and run in plain Node (the tests are not copied into the Docker image):

```
node tests/parser.test.js
```

## Files

| File | What it holds |
|---|---|
| `src/data.js` | Mock beneficiaries, keyword dictionaries, example sentences, text in three languages |
| `src/parser.js` | Pure functions: text to fields, name matching, validation, echo checks, read-back |
| `src/speech.js` | Speech recognition and speech output, including the echo timing rules |
| `src/app.js` | Screen and conversation state machine |

To add a medicine or vaccine, add one entry to `MEDICINES` in `src/data.js`. When editing spoken text, keep yes words out of it; a test checks this.

## Known limits

- **No sync.** Visits are saved on this device only. There is no server, no backup and no way to send data anywhere.
- **Voice input needs Chrome.** Where speech recognition is missing (such as Firefox and some in-app browsers), a banner says so and demo mode still works.
- **Speech recognition needs internet.** Chrome sends audio to the browser vendor's service. The rest of the app uses no external service.
- **Phones need HTTPS.** `http://localhost:3000` works on the computer itself. Opening `http://<computer-ip>:3000` on a phone will not get microphone access.
- **The echo safeguard is not proof against every case.** If leaked audio were misheard as a different yes word after the timing guards, the word checks could not tell. It has not been tested with a real speaker and microphone.
- **No service worker.** Once loaded, the page keeps working offline, but it cannot be reloaded without reaching the server.
- **Spoken replies depend on installed voices.** Many devices have no Marathi voice; Saathi then tries a Hindi voice, then any voice. With no voice, the text is only shown.
- **The parser is rule-based.** BP and day counts must arrive as digits (only 1-12 are understood as words). A new person's name must come first in the sentence. A similar-sounding name can match the wrong beneficiary, so check the read-back.
- **A stored visit type cannot be changed** in the app, for example when a pregnancy ends or a visit is really for a vaccination.
- **Saved visits are not encrypted** and cannot be edited or deleted inside the app. Do not enter real patient data in this prototype.
