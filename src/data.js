/*
 * Saathi data: mock beneficiaries, keyword dictionaries and all UI text.
 * Plain data only. No DOM access, so node can load it for the parser tests.
 */
(function (root) {
  "use strict";

  /* MOCK DATA. These names are invented for the demo and are not real people.
     "Sunita Pawar" and "Sunita Patil" are deliberately similar. */
  const BENEFICIARIES = [
    { id: "B01", nameLatin: "Sunita Pawar", nameDevanagari: "सुनीता पवार", category: "pregnant" },
    { id: "B02", nameLatin: "Sunita Patil", nameDevanagari: "सुनीता पाटील", category: "pregnant" },
    { id: "B03", nameLatin: "Kavita Jadhav", nameDevanagari: "कविता जाधव", category: "pregnant" },
    { id: "B04", nameLatin: "Pooja Shinde", nameDevanagari: "पूजा शिंदे", category: "pregnant" },
    { id: "B05", nameLatin: "Rekha Gaikwad", nameDevanagari: "रेखा गायकवाड", category: "newborn" },
    { id: "B06", nameLatin: "Meena Kamble", nameDevanagari: "मीना कांबळे", category: "newborn" },
    { id: "B07", nameLatin: "Archana More", nameDevanagari: "अर्चना मोरे", category: "vaccination" },
    { id: "B08", nameLatin: "Anita Deshmukh", nameDevanagari: "अनिता देशमुख", category: "pregnant" },
    { id: "B09", nameLatin: "Jyoti Bhosale", nameDevanagari: "ज्योती भोसले", category: "vaccination" },
    { id: "B10", nameLatin: "Priya Kulkarni", nameDevanagari: "प्रिया कुलकर्णी", category: "newborn" },
    { id: "B11", nameLatin: "Vaishali Chavan", nameDevanagari: "वैशाली चव्हाण", category: "pregnant" },
    { id: "B12", nameLatin: "Manisha Salunkhe", nameDevanagari: "मनीषा साळुंखे", category: "vaccination" },
    { id: "B13", nameLatin: "Ujwala Mane", nameDevanagari: "उज्वला माने", category: "newborn" },
    { id: "B14", nameLatin: "Shobha Kale", nameDevanagari: "शोभा काळे", category: "vaccination" },
    { id: "B15", nameLatin: "Rupali Thorat", nameDevanagari: "रुपाली थोरात", category: "pregnant" }
  ];

  const LANGS = {
    mr: { code: "mr", recognition: "mr-IN", label: "मराठी" },
    hi: { code: "hi", recognition: "hi-IN", label: "हिन्दी" },
    en: { code: "en", recognition: "en-IN", label: "English" }
  };
  const DEFAULT_LANG = "mr";

  /* Small helper: "a b c" -> ["a", "b", "c"]. Keeps the word lists readable. */
  const words = (text) => text.trim().split(/\s+/);

  /* ---------- Numbers ---------- */

  /* Each row: all spellings (English, Hindi, Marathi) of one value. */
  const NUMBER_WORDS = {
    1: words("one ek एक एका"),
    2: words("two do don दो दोन"),
    3: words("three teen tin तीन"),
    4: words("four char chaar चार"),
    5: words("five paanch panch paach पांच पाँच पाच"),
    6: words("six chhah chhe saha छह छः सहा"),
    7: words("seven saat सात"),
    8: words("eight aath आठ"),
    9: words("nine nau नौ नऊ"),
    10: words("ten das daha दस दहा"),
    11: words("eleven gyarah akra ग्यारह अकरा"),
    12: words("twelve barah bara बारह बारा")
  };

  /* "seventh month", "सातवा महीना", "सातव्या महिन्यात" */
  const ORDINAL_WORDS = {
    1: words("first pehla pahila पहला पहले पहिला पहिल्या"),
    2: words("second dusra doosra दूसरा दूसरे दुसरा दुसऱ्या"),
    3: words("third tisra teesra तीसरा तीसरे तिसरा तिसऱ्या"),
    4: words("fourth chautha चौथा चौथे चौथ्या"),
    5: words("fifth paanchva pachva पांचवां पांचवा पांचवें पाचवा पाचव्या"),
    6: words("sixth chhatha sahava छठा छठे सहावा सहाव्या"),
    7: words("seventh saatva satva सातवां सातवा सातवें सातव्या"),
    8: words("eighth aathva आठवां आठवा आठवें आठव्या"),
    9: words("ninth nauva navva नौवां नौवा नौवें नववा नवव्या"),
    10: words("tenth dasva dahava दसवां दसवा दसवें दहावा दहाव्या"),
    11: words("eleventh ग्यारहवां अकरावा"),
    12: words("twelfth बारहवां बारावा")
  };

  const DEVANAGARI_DIGITS = "०१२३४५६७८९";

  /* ---------- Time units and dates ---------- */

  const MONTH_WORDS = words(`month months mahina mahine mahino mahinyat mahinyachi mahinyacha
    mahinyanchi महीने महीना महीनों महिने महिना महिन्यात महिन्याची महिन्याचा महिन्याचे महिन्याच्या
    महिन्यांची महिन्यांचा महिन्यांचे महिन्यांच्या महिन्याला`);

  /* "plain" units need a cue like "in" or "बाद". "later" units already mean "after N". */
  const DAY_WORDS = {
    plain: words("day days din dino divas दिन दिनों दिवस दिवसात"),
    later: words("divsani divasani divsanni divasanni दिवसांनी दिवसानी दिवसाने दिवसांनंतर दिवसानंतर")
  };
  const WEEK_WORDS = {
    plain: words("week weeks hafta hafte hapte hafton athavda aathavda athavde हफ्ता हफ्ते हफ्तों सप्ताह आठवडा आठवडे आठवड्यात"),
    later: words("athavdyani aathavdyani athvadyani athavdyanni आठवड्यांनी आठवड्यानी आठवड्याने आठवड्यानंतर आठवड्यांनंतर")
  };

  const DATE_CUES = {
    before: words("in after"),
    after: words("later after baad bad nantar बाद नंतर"),
    joiner: words("ke के"),
    forWords: words("liye लिए"),
    /* these mark a length of time ("iron for 30 days"), not a next visit */
    durationBefore: words("for since last past pichle पिछले गेल्या"),
    durationAfter: words("ka ki का की साठी sathi saathi पासून pasun से se ago पहले pehle आधी पूर्वी")
  };

  const TOMORROW_WORDS = words("tomorrow kal udya उद्या कल");

  /* index = JavaScript day number (0 = Sunday). English, Hindi, then Marathi forms
     (सोमवारी = "on Monday"), plus the usual Latin spellings. */
  const WEEKDAY_WORDS = [
    words("sunday ravivar raviwar ravivari raviwari रविवार रविवारी रविवारला इतवार"),
    words("monday somvar somwar somvari somwari सोमवार सोमवारी सोमवारला"),
    words("tuesday mangalvar mangalwar mangalvari mangalwari मंगलवार मंगळवार मंगळवारी मंगळवारला"),
    words("wednesday budhvar budhwar budhvari budhwari बुधवार बुधवारी बुधवारला"),
    words("thursday guruvar guruwar guruvari guruwari गुरुवार गुरूवार गुरुवारी गुरूवारी गुरुवारला"),
    words("friday shukravar shukrawar shukravari shukrawari शुक्रवार शुक्रवारी शुक्रवारला"),
    words("saturday shanivar shaniwar shanivari shaniwari शनिवार शनीवार शनिवारी शनिवारला")
  ];
  /* "last Monday" is history, not the next visit. */
  const PAST_WORDS = words("last past pichle पिछले गेल्या मागच्या");

  /* "next week", "अगले हफ्ते", "पुढच्या आठवड्यात": one of NEXT_WORDS, then a week word. */
  const NEXT_WORDS = words("next agle agla अगले अगला पुढच्या पुढील pudhchya pudhil");
  const NEXT_WEEK_UNITS = words("week hafte hafta hapte हफ्ते हफ्ता सप्ताह आठवड्यात आठवड्याला athavdyat aathavdyat athvadyat");

  /* Answers to "When is the next visit?" that leave it empty. */
  const SKIP_WORDS = words("skip स्किप chhod chhodo chodo छोड़ छोड़ो छोड़ें छोड़िए वगळा सोडा");

  /* ---------- Blood pressure ---------- */

  const BP_KEYWORDS = ["blood pressure", "b.p.", "b p", "bp", "बी.पी.", "बी पी", "बीपी", "बिपी", "रक्तदाब"];
  const BP_SEPARATORS = words("by over bata batta upon baay bay बाय बटा बट्टा ओवर ओव्हर");
  /* These also mean "to", "on" or "and". Without the word BP they only count
     when the two numbers make a believable reading ("10 se 15 din" does not). */
  const BP_WEAK_SEPARATORS = words("se से वर aani आणि");

  /* ---------- Replies ---------- */

  const YES_WORDS = words("yes yeah ok okay correct haan han ha ho hoy barobar sahi हो होय हां हाँ बरोबर सही");
  /* Yes words from our closing questions, in both scripts. If we said one
     spelling, hearing the other is still our own voice. */
  const SAME_YES_WORD = [["सही", "sahi"], ["बरोबर", "barobar"]];
  const NO_WORDS = words("no not nahi nahin nako wrong galat नाही नाहीत नहीं नही नको गलत");
  const CANCEL_WORDS = words("cancel raddh radd band रद्द बंद");

  /* Words that may surround a yes / no / cancel without changing its meaning. */
  const REPLY_FILLERS = words(`hai है हैं aahe ahe आहे ji जी that thats is it its this right all bilkul
    बिलकुल ekdam एकदम save karo करो kara करा kar कर karein करें do दो de दे dya द्या please प्लीज
    add jodo joda जोड़ो जोडा ye yeh यह ये he हे entry visit the sir madam tai ताई na ना`);

  /* Everyday words that are never part of a person's name. */
  const STOP_WORDS = words(`today aaj आज visit name naam nav नाव नाम mrs smt श्रीमती सौ ko ka ki ke ne se
    la cha chi che को का की के ने से ला चा ची चे च्या आणि ani and aur और is are was the a an for of in
    on at after next came has have had her she we i with to check checkup followup follow up given gave
    give took diya diye di dili dilya dile दी दिया दिए दिली दिल्या दिले hai hain है हैं aahe ahe आहे आहेत
    tai ताई bai बाई didi दीदी ji जी devi madam sir tablet tablets goli goliyan गोळी गोळ्या गोली गोलियां
    blood pressure b p agli agla अगली अगला pudhchi pudhcha पुढची पुढचा पुढील later baad bad बाद नंतर
    nantar bhet भेट aali आली aayi आई gayi गई hello namaste नमस्ते नमस्कार new person नवीन नया change
    please this that it ka लिए liye साठी sathi since last past`);

  /* ---------- Category and medicine dictionaries ---------- */

  /* Listed in priority order: "newborn vaccine" is a newborn visit. */
  const CATEGORY_KEYWORDS = {
    pregnant: words("pregnant pregnancy garbhvati garbhwati garodar गर्भवती गरोदर"),
    newborn: words("newborn baby navjat बाळ नवजात"),
    vaccination: words("vaccine vaccination tika लस लसीकरण टीका टीकाकरण")
  };

  /* To add a medicine or vaccine: add one entry here. Nothing else changes. */
  const MEDICINES = [
    {
      canonical: "iron",
      variants: ["iron tablet", "iron", "ifa", "आयरन", "आयर्न", "लोहाच्या गोळ्या", "लोह"],
      labels: { en: "iron", hi: "आयरन", mr: "आयर्न" }
    },
    {
      canonical: "calcium",
      variants: ["calcium", "कॅल्शियम", "कैल्शियम"],
      labels: { en: "calcium", hi: "कैल्शियम", mr: "कॅल्शियम" }
    },
    {
      canonical: "BCG",
      variants: ["bcg", "b c g", "बीसीजी"],
      labels: { en: "BCG", hi: "बीसीजी", mr: "बीसीजी" }
    },
    {
      canonical: "polio",
      variants: ["polio", "पोलिओ", "पोलियो"],
      labels: { en: "polio", hi: "पोलियो", mr: "पोलिओ" }
    },
    {
      canonical: "measles",
      variants: ["measles", "खसरा", "गोवर"],
      labels: { en: "measles", hi: "खसरा", mr: "गोवर" }
    },
    {
      canonical: "pentavalent",
      variants: ["pentavalent", "पेंटावेलेंट", "पेंटाव्हॅलेंट"],
      labels: { en: "pentavalent", hi: "पेंटावेलेंट", mr: "पेंटाव्हॅलेंट" }
    }
  ];

  /* Marathi attaches case endings to nouns (बाळ -> बाळाला). Allowed endings: */
  const DEVANAGARI_SUFFIXES = words("ाच्या ाचा ाची ाचे ाचं ाला ाने च्या चा ची चे चं ला ने ीची ीचा ीचे ीच्या ीला त");

  /* ---------- Example sentences for the demo box ---------- */

  const EXAMPLES = [
    {
      lang: "en",
      label: "English",
      text: "Sunita Pawar, seven months pregnant, BP 120 by 80, iron tablets given, next checkup in two weeks"
    },
    {
      lang: "hi",
      label: "हिन्दी",
      text: "कविता जाधव, पांच महीने की गर्भवती, बीपी 110 से 70, आयरन और कैल्शियम दिया, अगली विज़िट सोमवार को"
    },
    {
      lang: "mr",
      label: "मराठी",
      text: "पूजा शिंदे, सातवा महिना, बीपी १२० वर ८०, लोहाच्या गोळ्या दिल्या, पुढच्या आठवड्यात भेट"
    }
  ];

  /* ---------- UI text and spoken templates ---------- */

  /* Echo rule: apart from readback.question, no SPOKEN text may contain a yes word,
     and a question should not contain its own likely answer (tests check the first).
     confirmHint, nextVisitHint and echoIgnored are shown on screen, never spoken. */
  const I18N = {
    mr: {
      tagline: "भेट बोलून सांगा, साथी लिहून ठेवेल.",
      langGroup: "भाषा निवडा",
      micLabel: "भेट नोंदवण्यासाठी माइक दाबा",
      micStart: "बोलण्यासाठी दाबा",
      micStop: "ऐकत आहे… थांबवण्यासाठी दाबा",
      transcriptTitle: "तुम्ही म्हणालात",
      transcriptEmpty: "तुमचे शब्द इथे दिसतील",
      readbackTitle: "भेटीची नोंद",
      badgeCheck: "तपासा",
      badgeSaved: "खात्री करून जतन केले",
      savedTitle: "जतन केलेल्या भेटी",
      savedEmpty: "अजून एकही भेट जतन केलेली नाही",
      savedOn: "नोंद",
      demoLabel: "डेमो मोड (माइकची गरज नाही) · Demo mode (no microphone needed)",
      demoPlaceholder: "इथे टाइप करा…",
      send: "पाठवा",
      footer: "महाराष्ट्रातील आशा सेविकांसाठी · सर्व नावे काल्पनिक आहेत",
      banner: "आवाजाने नोंदीसाठी Chrome लागते. खालचा डेमो मोड चालतो. · Voice input needs Chrome. Demo mode below still works.",
      statusIdle: "माइक दाबा आणि भेट सांगा",
      listening: "ऐकत आहे. बोला.",
      retry: "नीट समजलं नाही. पुन्हा सांगा.",
      askName: "कोणाची भेट? नाव सांगा.",
      askCategory: "भेटीचा प्रकार सांगा.",
      askMonth: "गरोदरपणाचा कितवा महिना?",
      askBp: "बीपी किती आहे?",
      askNextVisit: "पुढची भेट कधी?",
      nextVisitHint: "दिवस सांगा, किंवा “स्किप” म्हणा.",
      confirmHint: "जतन करण्यासाठी “हो” म्हणा, किंवा हिरवे बटण दाबा.",
      echoIgnored: "तो माझाच आवाज वाटला, म्हणून घेतला नाही. पुन्हा बोला किंवा बटण दाबा.",
      micWait: "एक क्षण थांबा…",
      btnSkip: "सोडा",
      tryExample: "उदाहरण · Try an example",
      or: "की",
      disambiguate: "{options}?",
      newPerson: "{name}, नवीन नाव. जोडू का?",
      invalidMonth: "महिना {value} गरोदरपणासाठी चुकीचा आहे. महिना पुन्हा सांगा.",
      invalidBp: "बीपी {sys} बाय {dia} चुकीचा वाटतो. बीपी पुन्हा सांगा.",
      askChange: "काय बदलायचं ते सांगा.",
      offerCancel: "समजलं नाही. रद्द म्हटल्यास ही भेट काढून टाकली जाईल.",
      saved: "या फोनवर जतन केले.",
      cancelled: "रद्द केले. काहीही जतन केले नाही.",
      saveFailed: "जतन करता आले नाही. पुन्हा प्रयत्न करा.",
      nothingToConfirm: "आधी भेट सांगा.",
      tapBelow: "खालचे बटण दाबा.",
      errNoSpeech: "आवाज ऐकू आला नाही.",
      errNotAllowed: "माइकची परवानगी नाही. ब्राउझरमध्ये माइक चालू करा.",
      errNetwork: "आवाज ओळखण्यासाठी इंटरनेट हवे. बटणे किंवा डेमो मोड वापरा.",
      errAudio: "माइक सापडला नाही.",
      errGeneric: "आवाज ओळख चालली नाही. पुन्हा प्रयत्न करा.",
      offerHindi: "मराठी नीट ओळखले जात नाही. हिंदी आवाज ओळख वापरून पाहायची?",
      offerHindiBtn: "हिंदी ओळख वापरा",
      btnYes: "होय, जतन करा",
      btnYesAdd: "होय, जोडा",
      btnNo: "नाही",
      btnCancel: "रद्द करा",
      btnNext: "पुढे",
      btnDone: "ठीक आहे",
      btnErase: "खोडा",
      bpSys: "वरचा",
      bpDia: "खालचा",
      fields: { name: "नाव", category: "प्रकार", month: "महिना", bp: "बीपी", medicine: "औषध / लस", nextVisit: "पुढची भेट" },
      categories: { pregnant: "गरोदर", newborn: "नवजात बाळ", vaccination: "लसीकरण" },
      months: words("जानेवारी फेब्रुवारी मार्च एप्रिल मे जून जुलै ऑगस्ट सप्टेंबर ऑक्टोबर नोव्हेंबर डिसेंबर"),
      listJoin: " आणि ",
      readback: {
        name: "{name}",
        month: "{month} महिने",
        monthOne: "{month} महिना",
        bp: "बीपी {sys} बाय {dia}",
        medicine: "{medicine} दिली",
        nextVisit: "पुढची भेट {date}",
        category: { pregnant: "गरोदरपणाची भेट", newborn: "नवजात बाळाची भेट", vaccination: "लसीकरण भेट" },
        question: "बरोबर आहे का?"
      }
    },

    hi: {
      tagline: "विज़िट बोलकर बताइए, साथी लिख लेगा।",
      langGroup: "भाषा चुनें",
      micLabel: "विज़िट दर्ज करने के लिए माइक दबाएँ",
      micStart: "बोलने के लिए दबाएँ",
      micStop: "सुन रहे हैं… रोकने के लिए दबाएँ",
      transcriptTitle: "आपने कहा",
      transcriptEmpty: "आपके शब्द यहाँ दिखेंगे",
      readbackTitle: "विज़िट का विवरण",
      badgeCheck: "जाँच लें",
      badgeSaved: "पुष्टि करके सेव किया",
      savedTitle: "सेव की गई विज़िट",
      savedEmpty: "अभी कोई विज़िट सेव नहीं है",
      savedOn: "दर्ज",
      demoLabel: "डेमो मोड (माइक की ज़रूरत नहीं) · Demo mode (no microphone needed)",
      demoPlaceholder: "यहाँ टाइप करें…",
      send: "भेजें",
      footer: "महाराष्ट्र की आशा कार्यकर्ताओं के लिए · सभी नाम काल्पनिक हैं",
      banner: "आवाज़ से दर्ज करने के लिए Chrome चाहिए। नीचे का डेमो मोड चलता है। · Voice input needs Chrome. Demo mode below still works.",
      statusIdle: "माइक दबाएँ और विज़िट बताएँ",
      listening: "सुन रहे हैं। बोलिए।",
      retry: "ठीक से समझ नहीं आया। फिर से बोलिए।",
      askName: "किसकी विज़िट? नाम बताइए।",
      askCategory: "विज़िट का प्रकार बताइए।",
      askMonth: "गर्भ का कौन सा महीना?",
      askBp: "बीपी कितना है?",
      askNextVisit: "अगली विज़िट कब?",
      nextVisitHint: "दिन बताइए, या “स्किप” कहें।",
      confirmHint: "सेव करने के लिए “हाँ” कहें, या हरा बटन दबाएँ।",
      echoIgnored: "वह मेरी अपनी आवाज़ जैसा था, इसलिए नहीं लिया। फिर बोलिए या बटन दबाएँ।",
      micWait: "एक पल रुकिए…",
      btnSkip: "छोड़ें",
      tryExample: "उदाहरण · Try an example",
      or: "या",
      disambiguate: "{options}?",
      newPerson: "{name}, नया नाम। क्या जोड़ दूँ?",
      invalidMonth: "महीना {value} गर्भावस्था के लिए गलत है। महीना फिर से बताइए।",
      invalidBp: "बीपी {sys} बटा {dia} गलत लगता है। बीपी फिर से बताइए।",
      askChange: "क्या बदलना है, बताइए।",
      offerCancel: "समझ नहीं आया। रद्द कहने पर यह विज़िट हट जाएगी।",
      saved: "इस फ़ोन पर सेव कर लिया।",
      cancelled: "रद्द किया। कुछ भी सेव नहीं हुआ।",
      saveFailed: "सेव नहीं कर पाए। फिर कोशिश करें।",
      nothingToConfirm: "पहले विज़िट बताइए।",
      tapBelow: "नीचे का बटन दबाएँ।",
      errNoSpeech: "आवाज़ सुनाई नहीं दी।",
      errNotAllowed: "माइक की अनुमति नहीं है। ब्राउज़र में माइक चालू करें।",
      errNetwork: "आवाज़ पहचानने के लिए इंटरनेट चाहिए। बटन या डेमो मोड इस्तेमाल करें।",
      errAudio: "माइक नहीं मिला।",
      errGeneric: "आवाज़ पहचान नहीं चली। फिर कोशिश करें।",
      offerHindi: "मराठी ठीक से पहचानी नहीं जा रही। हिंदी पहचान आज़माएँ?",
      offerHindiBtn: "हिंदी पहचान इस्तेमाल करें",
      btnYes: "हाँ, सेव करें",
      btnYesAdd: "हाँ, जोड़ें",
      btnNo: "नहीं",
      btnCancel: "रद्द करें",
      btnNext: "आगे",
      btnDone: "ठीक है",
      btnErase: "मिटाएँ",
      bpSys: "ऊपर वाला",
      bpDia: "नीचे वाला",
      fields: { name: "नाम", category: "प्रकार", month: "महीना", bp: "बीपी", medicine: "दवा / टीका", nextVisit: "अगली विज़िट" },
      categories: { pregnant: "गर्भवती", newborn: "नवजात", vaccination: "टीकाकरण" },
      months: words("जनवरी फ़रवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर"),
      listJoin: " और ",
      readback: {
        name: "{name}",
        month: "{month} महीने",
        monthOne: "{month} महीना",
        bp: "बीपी {sys} बटा {dia}",
        medicine: "{medicine} दी गई",
        nextVisit: "अगली विज़िट {date}",
        category: { pregnant: "गर्भावस्था विज़िट", newborn: "नवजात विज़िट", vaccination: "टीकाकरण विज़िट" },
        question: "सही है?"
      }
    },

    en: {
      tagline: "Speak your visit. We'll write it down.",
      langGroup: "Choose language",
      micLabel: "Tap the microphone to record a visit",
      micStart: "Tap to speak",
      micStop: "Listening… tap to stop",
      transcriptTitle: "You said",
      transcriptEmpty: "Your words will appear here",
      readbackTitle: "Visit record",
      badgeCheck: "Please check",
      badgeSaved: "Confirmed and saved",
      savedTitle: "Saved visits",
      savedEmpty: "No visits saved yet",
      savedOn: "Recorded",
      demoLabel: "Demo mode (no microphone needed)",
      demoPlaceholder: "Type here…",
      send: "Send",
      footer: "For ASHA workers, Maharashtra · all names are mock data",
      banner: "Voice input needs Chrome. Demo mode below still works.",
      statusIdle: "Tap the mic and say your visit",
      listening: "Listening. Please speak.",
      retry: "Sorry, I didn't get that. Please say it again.",
      askName: "Whose visit is this? Say the name.",
      askCategory: "Tell me the visit type.",
      askMonth: "Which month of pregnancy?",
      askBp: "What is the BP?",
      askNextVisit: "When is the next visit?",
      nextVisitHint: "Say a day, or say “skip”.",
      confirmHint: "To save, say “yes” or tap the green button.",
      echoIgnored: "I ignored that because it sounded like my own voice. Answer again or tap a button.",
      micWait: "One moment…",
      btnSkip: "Skip",
      tryExample: "Try an example",
      or: "or",
      disambiguate: "{options}?",
      newPerson: "New person, {name}. Should I add this name?",
      invalidMonth: "Month {value} is not valid for pregnancy. Please say the month again.",
      invalidBp: "BP {sys} over {dia} is not valid. Please say the BP again.",
      askChange: "What should I change?",
      offerCancel: "I didn't understand. Saying cancel will discard this visit.",
      saved: "Saved on this phone.",
      cancelled: "Cancelled. Nothing was saved.",
      saveFailed: "Could not save. Please try again.",
      nothingToConfirm: "Please say a visit first.",
      tapBelow: "Tap a button below.",
      errNoSpeech: "I couldn't hear anything.",
      errNotAllowed: "Microphone permission is blocked. Allow the mic in your browser.",
      errNetwork: "Voice recognition needs internet. Use the buttons or demo mode.",
      errAudio: "No microphone found.",
      errGeneric: "Voice recognition failed. Please try again.",
      offerHindi: "Marathi is not being recognised. Try Hindi recognition?",
      offerHindiBtn: "Use Hindi recognition",
      btnYes: "Yes, save",
      btnYesAdd: "Yes, add",
      btnNo: "No",
      btnCancel: "Cancel",
      btnNext: "Next",
      btnDone: "Done",
      btnErase: "Erase",
      bpSys: "Upper",
      bpDia: "Lower",
      fields: { name: "Name", category: "Type", month: "Month", bp: "BP", medicine: "Medicine / vaccine", nextVisit: "Next visit" },
      categories: { pregnant: "Pregnant", newborn: "Newborn", vaccination: "Vaccination" },
      months: words("January February March April May June July August September October November December"),
      listJoin: " and ",
      readback: {
        name: "{name}",
        month: "{month} months",
        monthOne: "{month} month",
        bp: "BP {sys} over {dia}",
        medicine: "{medicine} given",
        nextVisit: "next visit {date}",
        category: { pregnant: "pregnancy visit", newborn: "newborn visit", vaccination: "vaccination visit" },
        question: "Correct?"
      }
    }
  };

  const SaathiData = {
    BENEFICIARIES, LANGS, DEFAULT_LANG, NUMBER_WORDS, ORDINAL_WORDS, DEVANAGARI_DIGITS,
    MONTH_WORDS, DAY_WORDS, WEEK_WORDS, DATE_CUES, TOMORROW_WORDS, WEEKDAY_WORDS, PAST_WORDS,
    NEXT_WORDS, NEXT_WEEK_UNITS, SKIP_WORDS, BP_KEYWORDS, BP_SEPARATORS, BP_WEAK_SEPARATORS,
    YES_WORDS, SAME_YES_WORD, NO_WORDS, CANCEL_WORDS, REPLY_FILLERS, STOP_WORDS,
    CATEGORY_KEYWORDS, MEDICINES, DEVANAGARI_SUFFIXES, EXAMPLES, I18N
  };

  if (typeof module !== "undefined" && module.exports) module.exports = SaathiData;
  if (root) root.SaathiData = SaathiData;
})(typeof window !== "undefined" ? window : null);
