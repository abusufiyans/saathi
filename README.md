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
3. Impossible values (BP outside 70-200 / 40-130, upper not above lower, pregnancy month outside 1-9) are rejected, read out digit by digit and asked again.
4. Saathi reads the record back. **Yes** saves, **no** plus a correction changes only those fields, **cancel** discards. Nothing is saved without a yes.
5. After two misses in a row it stops re-opening the mic and shows large tap buttons.

Visits are stored in the browser's `localStorage` (`saathi.visits`) on that device.

## Demo with the text box (no microphone needed)

The **Demo mode** box at the bottom goes through the same steps as speech. Tap **English**, then type each line and press **Send**.

Full visit, then save:

```
Sunita Pawar, seven months pregnant, BP 120 by 80, iron tablets diye, next checkup in two weeks
haan
```

Two similar names, then a correction:

```
Sunita, 7 months, BP 120 by 80
Patil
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
yes
```

Marathi (tap **मराठी** first):

```
सुनीता पवार, सात महिने, बीपी १२० बाय ८०, लोहाच्या गोळ्या दिल्या, दोन आठवड्यांनी
हो
```

To see the tap buttons, type `Pooja Shinde`, then type `hmm hmm` twice.

To clear saved data, use your browser's "clear site data" for localhost.

## Tests

The parser has no dependencies and runs in plain Node (the tests are not copied into the Docker image):

```
node tests/parser.test.js
```

## Files

| File | What it holds |
|---|---|
| `src/data.js` | Mock beneficiaries, keyword dictionaries, text in three languages |
| `src/parser.js` | Pure functions: text to fields, name matching, validation, read-back |
| `src/speech.js` | Wrappers for the browser's speech recognition and speech output |
| `src/app.js` | Screen and conversation state machine |

To add a medicine or vaccine, add one entry to `MEDICINES` in `src/data.js`.

## Known limits

- **Voice input needs Chrome.** Where speech recognition is missing (such as Firefox and some in-app browsers), a banner says so and demo mode still works.
- **Speech recognition needs internet** in Chrome, which sends audio to the browser vendor's service. The rest of the app uses no external service.
- **The microphone needs a secure page.** `http://localhost:3000` works. Opening the app from a phone at `http://<computer-ip>:3000` will not get mic access; that needs HTTPS.
- **There is no sync.** Visits stay on the device. The offline message "will sync later" describes planned behaviour; no server or sync code exists yet.
- **No service worker.** Once loaded, the page keeps working offline, but it cannot be reloaded without reaching the server.
- **Spoken replies depend on installed voices.** Many devices have no Marathi voice; Saathi then tries a Hindi voice, then any voice. With no voice, the text is only shown.
- **The parser is rule-based.** BP and day counts must arrive as digits (only 1-12 are understood as words). Weekday names are understood in English only. Name matching expects the name at the start of the sentence for a new person.
- **Saved visits are not encrypted** and cannot be edited or deleted inside the app. Do not enter real patient data in this prototype.
