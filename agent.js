
const fs = require("fs");
const { execFileSync } = require("child_process");

const {
  GEMINI_API_KEY,
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID,
  SHEET_WEBHOOK_URL,
  SHEET_SECRET_TOKEN,
  GEMINI_MODEL = "gemini-3.1-flash-lite",
  CHROME_BIN = "google-chrome"
} = process.env;

const BRAND = {
  name: "FUSION AKHADA",
  website: "fusionakhada.com",
  tagline: "BUILT IN THE AKHADA. REFINED BY SCIENCE.",
  background: "#10110F",
  panel: "#191A17",
  ivory: "#F3F0E8",
  muted: "#A9A69D",
  accent: "#D97732",
  accentSoft: "#F0B27A",
  line: "#3A3933"
};

const LANGUAGES = [
  "English", "Hinglish", "Hindi", "Marathi", "Telugu",
  "Tamil", "Kannada", "Bengali", "Gujarati"
];

const EDITORIAL_SERIES = [
  {
    id: "science",
    label: "THE SCIENCE OF STRENGTH",
    descriptor: "TRAINING, EXPLAINED",
    keywords: /progressive overload|hypertrophy|muscle growth|strength|recovery|fatigue|sets|reps|tempo|training volume|rest day|protein|mobility|conditioning|warm.?up|deload|exercise order/i
  },
  {
    id: "akhada",
    label: "THE AKHADA ARCHIVES",
    descriptor: "INDIAN TRAINING HERITAGE",
    keywords: /gada|mudgar|mudgal|akhada|akhara|dand|baithak|bethak|kushti|pehlwan|mace|club swinging|surya namaskar|sapate/i
  },
  {
    id: "hybrid",
    label: "TWO WORLDS. ONE ATHLETE.",
    descriptor: "MODERN GYM × AKHADA",
    keywords: /hybrid|combine|combining|gym and|home workout|dumbbell|bodyweight|equipment|substitution|machine|workout plan|movement pattern/i
  },
  {
    id: "discipline",
    label: "THE DISCIPLINE PROJECT",
    descriptor: "CONSISTENCY OVER HYPE",
    keywords: /consisten|habit|busy|motivation|discipline|routine|missed workout|schedule|long.?term|sustainable|training age/i
  },
  {
    id: "product",
    label: "TRAIN SMARTER WITH FUSION AKHADA",
    descriptor: "TOOLS FOR BETTER TRAINING",
    keywords: /fusion akhada|app|calculator|offline|feature|tracker|split|plate calculator|exercise alternative/i
  }
];

// Original editorial prompts.
// These are not represented as Reddit posts or third-party findings.
const EVERGREEN_TOPICS = [
  [
    "gym-and-akhada-hybrid-training",
    "How can modern strength training and Akhada exercises fit into one programme?",
    "Build a balanced week around movement patterns, training priorities and recovery rather than stacking every demanding exercise into every session."
  ],
  [
    "limited-equipment-home-workout",
    "What makes a limited-equipment home workout effective?",
    "Explore progressive overload with adjustable difficulty, tempo, range of motion and consistent exercise selection."
  ],
  [
    "consistent-training-busy-schedule",
    "How can training stay consistent during demanding work weeks?",
    "Discuss minimum viable sessions, realistic weekly targets and how to resume after a missed workout without trying to make up every missed session."
  ],
  [
    "dands-baithaks-progression",
    "How should a beginner-to-intermediate trainee progress Dands and Baithaks?",
    "Cover technique quality, manageable volume, leverage changes, gradual progressions and recovery."
  ],
  [
    "busy-gym-exercise-substitutions",
    "How do you choose a useful substitute when gym equipment is occupied?",
    "Compare movement patterns, target muscles, available equipment and the purpose of the original exercise."
  ],
  [
    "hybrid-training-recovery",
    "How should recovery be managed when strength and conditioning share a week?",
    "Explain total workload, session spacing, fatigue signals and why recovery needs vary by person."
  ],
  [
    "push-pull-legs-movement-patterns",
    "Is a body-part split necessary for building a balanced strength routine?",
    "Compare body-part splits and movement-pattern programming without declaring one universally best."
  ],
  [
    "progressive-overload-with-dumbbells",
    "How can progressive overload work when dumbbell weights are limited?",
    "Discuss reps, sets, tempo, range of motion, unilateral variations and when equipment should become heavier."
  ],
  [
    "training-volume-quality",
    "How can someone tell whether their weekly training volume is productive?",
    "Explore hard sets, exercise quality, performance trends and recovery rather than relying on a universal set target."
  ],
  [
    "rest-between-sets",
    "How should rest periods change between strength and conditioning exercises?",
    "Explain how rest duration relates to the goal of the set, performance and exercise complexity."
  ],
  [
    "warmup-purpose",
    "What should a useful strength-training warm-up actually accomplish?",
    "Cover general preparation, movement rehearsal and progressive warm-up sets without turning warm-ups into exhausting workouts."
  ],
  [
    "mobility-versus-flexibility",
    "What is the practical difference between mobility and flexibility in training?",
    "Explain usable range of motion, control and task-specific movement preparation."
  ],
  [
    "unilateral-training-balance",
    "When are unilateral exercises useful in a strength programme?",
    "Discuss single-arm and single-leg work, stability demands, side-to-side comparisons and sensible loading."
  ],
  [
    "grip-training-context",
    "How can grip training support a broader strength programme?",
    "Explore carries, hangs and loaded holds while considering forearm fatigue and its effect on other lifts."
  ],
  [
    "shoulder-friendly-pushing",
    "How can pushing exercises be selected around individual shoulder tolerance?",
    "Emphasize pain-free range, technique, exercise variation and the need to stop and assess persistent pain."
  ],
  [
    "hinge-squat-push-pull",
    "Which fundamental movement patterns help organize a full-body routine?",
    "Introduce squat, hinge, push, pull, carry and trunk-control patterns as a planning framework."
  ],
  [
    "training-to-failure",
    "Does every working set need to reach muscular failure?",
    "Discuss effort, proximity to failure, technique breakdown and how exercise risk affects set termination."
  ],
  [
    "deload-fatigue-management",
    "When might reducing training load be more productive than pushing harder?",
    "Describe accumulated fatigue, performance changes and planned or responsive reductions in workload."
  ],
  [
    "muscle-soreness-myths",
    "Is muscle soreness a reliable measure of workout quality?",
    "Separate soreness from productive stimulus and discuss performance, adaptation and recovery."
  ],
  [
    "strength-conditioning-order",
    "Should strength work or conditioning come first in a combined session?",
    "Explain how priority, intensity and session goals influence exercise order."
  ],
  [
    "gada-training-foundations",
    "What foundations should come before adding more complex Gada movements?",
    "Discuss shoulder and trunk control, grip, stance, movement familiarity and conservative skill progression."
  ],
  [
    "mudgar-practice-volume",
    "How can Mudgar practice be balanced with other upper-body training?",
    "Consider total shoulder, elbow, wrist and grip workload, technique quality and session placement."
  ],
  [
    "dand-variation-selection",
    "How should Dand variations be selected for different training goals?",
    "Compare variations by skill, range, loading and control; avoid presenting advanced variations as mandatory."
  ],
  [
    "baithak-technique-awareness",
    "What should trainees pay attention to when practising Baithaks?",
    "Discuss controlled repetitions, comfortable range, posture, foot pressure and gradual workload."
  ],
  [
    "traditional-training-context",
    "What can modern trainees learn from the structure of traditional Akhada practice?",
    "Explore discipline, skill practice, community and progressive physical preparation without romanticizing or making unsupported historical claims."
  ],
  [
    "surya-namaskar-training-role",
    "Where can Surya Namaskar fit within a broader fitness routine?",
    "Consider its role as movement practice or conditioning depending on pace, experience and programme goals."
  ],
  [
    "exercise-selection-minimalism",
    "How many exercises does a useful workout really need?",
    "Discuss selecting movements that serve the goal, covering key patterns and progressing them consistently."
  ],
  [
    "tracking-training-progress",
    "What should a trainee track beyond body weight?",
    "Explore performance, repetitions, load, consistency, recovery and optional measurements in context."
  ],
  [
    "training-plateaus",
    "What should be reviewed when strength progress appears to stall?",
    "Check consistency, technique, loading, volume, sleep, nutrition and measurement noise before changing everything."
  ],
  [
    "home-training-space",
    "How can a small home training space support a complete routine?",
    "Prioritize safe clearance, stable equipment, movement choices and an organized session plan."
  ],
  [
    "exercise-tempo-purpose",
    "When does changing repetition tempo make sense?",
    "Explain control and intent while avoiding claims that slow repetitions are automatically superior."
  ],
  [
    "fitness-goal-priorities",
    "How should someone choose between strength, muscle growth and conditioning priorities?",
    "Show how a primary goal can guide weekly allocation while maintaining supporting qualities."
  ],
  [
    "return-after-break",
    "How should training resume after a few weeks away?",
    "Recommend rebuilding with conservative volume and loads, assessing tolerance and avoiding attempts to immediately match previous numbers."
  ],
  [
    "sleep-training-recovery",
    "How does sleep fit into a realistic training and recovery plan?",
    "Explain sleep as one recovery input alongside workload, nutrition, stress and individual circumstances."
  ],
  [
    "protein-meal-patterns",
    "How can everyday meals support strength training without complicated diets?",
    "Discuss practical protein-containing foods, meal consistency and dietary preferences without prescribing medical nutrition advice."
  ],
  [
    "training-without-gym",
    "Can a structured strength routine be built without a commercial gym?",
    "Explore bodyweight, dumbbell and traditional implements, with clear progression and safety constraints."
  ],
  [
    "fitness-app-usefulness",
    "What makes a workout-planning app genuinely useful during training?",
    "Focus on clear plans, exercise guidance, progress tracking, accessibility and reliable offline access where available."
  ]
].map(([slug, title, body]) => ({ slug, title, body }));

function requireEnv() {
  const required = {
    GEMINI_API_KEY,
    TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID,
    SHEET_WEBHOOK_URL,
    SHEET_SECRET_TOKEN
  };

  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length) {
    throw new Error(
      "Missing required environment variables: " +
      missing.join(", ")
    );
  }
}

async function fetchWithTimeout(
  url,
  options = {},
  timeoutMs = 15000
) {
  return fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeoutMs)
  });
}

function normalizeTopic(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

async function getSheetState() {
  const url = new URL(SHEET_WEBHOOK_URL);
  url.searchParams.set("token", SHEET_SECRET_TOKEN);

  const res = await fetchWithTimeout(url.href);

  if (!res.ok) {
    throw new Error(
      "Google Sheets read failed with HTTP " + res.status
    );
  }

  const rows = await res.json();

  if (!Array.isArray(rows)) {
    throw new Error(
      "Google Sheets returned an unexpected format."
    );
  }

  const dataRows = rows.slice(1).filter(Array.isArray);
  const seenUrls = new Set();
  const seenTopics = new Set();

  for (const row of dataRows) {
    if (row[1]) {
      seenUrls.add(String(row[1]).trim());
    }

    if (row[2]) {
      seenTopics.add(normalizeTopic(row[2]));
    }
  }

  return {
    seenUrls,
    seenTopics,
    processedPostCount: dataRows.length
  };
}

async function scoutOriginalTopic(state) {
  const startIndex =
    state.processedPostCount % EVERGREEN_TOPICS.length;

  for (
    let offset = 0;
    offset < EVERGREEN_TOPICS.length;
    offset++
  ) {
    const topic =
      EVERGREEN_TOPICS[
        (startIndex + offset) % EVERGREEN_TOPICS.length
      ];

    const url =
      "evergreen://fusionakhada/" + topic.slug;

    if (
      state.seenUrls.has(url) ||
      state.seenTopics.has(normalizeTopic(topic.title))
    ) {
      continue;
    }

    return {
      ...topic,
      url,
      sourceType: "original",
      isEvergreen: true
    };
  }

  return null;
}

function classifySeries(post) {
  const text =
    (post.title + " " + post.body).toLowerCase();

  return (
    EDITORIAL_SERIES.find(
      series => series.keywords.test(text)
    ) || EDITORIAL_SERIES[0]
  );
}

function chooseLanguage(processedPostCount) {
  return LANGUAGES[
    processedPostCount % LANGUAGES.length
  ];
}

async function requestGeminiDraft(model, prompt) {
  const apiUrl = new URL(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) +
    ":generateContent"
  );

  const res = await fetchWithTimeout(
    apiUrl.href,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }]
          }
        ],
        generationConfig: {
          temperature: 0.55,
          maxOutputTokens: 2200
        }
      })
    },
    60000
  );

  const data = await res.json();

  if (!res.ok) {
    const error = new Error(
      "Gemini API HTTP " +
      res.status +
      ": " +
      (data?.error?.message || JSON.stringify(data))
    );

    error.retryable =
      res.status === 429 || res.status >= 500;

    throw error;
  }

  const draft = data?.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("")
    .trim();

  if (!draft) {
    const error = new Error("Gemini returned no text.");
    error.retryable = true;
    throw error;
  }

  return draft.slice(0, 6000);
}

async function generateDraft(post, targetLang, series) {
  const prompt = [
    "You are the senior editorial director and evidence-conscious strength-training writer for Fusion Akhada (https://fusionakhada.com).",

    "BRAND: A premium sports-performance brand bringing modern strength-training principles together with Indian Akhada heritage. Tone: disciplined, intelligent, confident, grounded and culturally respectful. Never sound like a generic motivational fitness page.",

    "PRODUCT: Fusion Akhada is a free, installable, offline-capable PWA combining modern gym training with Gada, Mudgar, Dands, Baithaks and Surya Namaskar. It includes practical workout planning and training tools. Mention a feature only when genuinely relevant.",

    "EDITORIAL SERIES: " +
    series.label +
    " — " +
    series.descriptor,

    "SOURCE: This is an original Fusion Akhada editorial topic. It is not a live Reddit discussion and must not be attributed to Reddit or another publisher.",

    "TOPIC: " + post.title,

    "EDITORIAL CONTEXT: " + post.body,

    "LANGUAGE: Write social content in " +
    targetLang +
    ". For Indian languages use the correct native script. Hinglish uses natural Roman script. Keep common exercise names and gym terms natural; avoid stiff literal translations.",

    "QUALITY: Teach one useful idea with a clear takeaway. Explain why and use a practical example where useful. Do not invent research, statistics, studies, quotations, credentials or product capabilities. Distinguish established principles from context-dependent advice. No body shaming, miracle transformations, guaranteed results, diagnosis or unsafe instructions. Compare traditional and modern training fairly. Avoid engagement bait, fake urgency, excessive emojis and generic slogans.",

    "COMMUNITY COMMENT: Write a useful standalone community-style contribution under 700 characters. Do not pretend to reply to a real person or imply it came from Reddit.",

    "SOCIAL CAPTION: Standalone editorial copy. Invite a save/share only if genuinely useful. Mention Fusion Akhada subtly only if relevant.",

    "RETURN EXACTLY THESE SECTIONS:",

    "EDITORIAL ANGLE: one sentence describing the central insight.",

    "COMMUNITY COMMENT: useful, conversational standalone contribution under 700 characters.",

    "SOCIAL HOOK: compelling opening of no more than 18 words.",

    "SOCIAL CAPTION: 80–130 words in the requested language, useful explanation and one clear takeaway.",

    "VISUAL HEADLINE: concise 3–8 word headline suitable for a premium square graphic.",

    "VISUAL SUBLINE: one supporting sentence, maximum 14 words.",

    "FACT CHECK NOTE: say whether this uses general training principles or a specific factual claim requiring verification. Never fabricate a citation."
  ].join("\n");

  try {
    console.log(
      "Requesting premium editorial draft with " +
      GEMINI_MODEL +
      "..."
    );

    return await requestGeminiDraft(
      GEMINI_MODEL,
      prompt
    );
  } catch (primaryError) {
    const retryable =
      primaryError.retryable ||
      ["TimeoutError", "AbortError"].includes(
        primaryError.name
      ) ||
      primaryError instanceof TypeError;

    if (
      !retryable ||
      GEMINI_MODEL === "gemini-2.5-flash"
    ) {
      throw primaryError;
    }

    console.log(
      "Primary Gemini request failed. Retrying once with gemini-2.5-flash."
    );

    try {
      return await requestGeminiDraft(
        "gemini-2.5-flash",
        prompt
      );
    } catch (fallbackError) {
      throw new Error(
        "Gemini primary model failed: " +
        primaryError.message +
        " | Fallback failed: " +
        fallbackError.message
      );
    }
  }
}

function extractSection(
  draft,
  heading,
  nextHeadings = []
) {
  const escaped = heading.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );

  const next = nextHeadings
    .map(x =>
      x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    )
    .join("|");

  const lookahead = next
    ? "(?=\\n\\s*(?:" + next + ")\\s*:|$)"
    : "(?=$)";

  const regex = new RegExp(
    "(?:^|\\n)\\s*" +
    escaped +
    "\\s*:\\s*([\\s\\S]*?)" +
    lookahead,
    "i"
  );

  const match = draft.match(regex);

  return match
    ? match[1].trim().replace(/^[-*\s]+/, "")
    : "";
}

async function logToSheet(entry) {
  const res = await fetchWithTimeout(
    SHEET_WEBHOOK_URL,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        token: SHEET_SECRET_TOKEN,
        action: "append",
        ...entry
      })
    }
  );

  const responseText = await res.text();

  if (!res.ok) {
    throw new Error(
      "Google Sheets append failed with HTTP " +
      res.status +
      ": " +
      responseText
    );
  }

  if (responseText) {
    try {
      const result = JSON.parse(responseText);

      if (
        result.success === false ||
        result.ok === false
      ) {
        throw new Error(
          "Google Sheets rejected the append: " +
          responseText
        );
      }
    } catch (error) {
      if (
        error.message.startsWith(
          "Google Sheets rejected"
        )
      ) {
        throw error;
      }
    }
  }
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function languageFont(targetLang) {
  const fonts = {
    Gujarati: "'Noto Sans Gujarati', sans-serif",
    Hindi: "'Noto Sans Devanagari', sans-serif",
    Marathi: "'Noto Sans Devanagari', sans-serif",
    Bengali: "'Noto Sans Bengali', sans-serif",
    Telugu: "'Noto Sans Telugu', sans-serif",
    Tamil: "'Noto Sans Tamil', sans-serif",
    Kannada: "'Noto Sans Kannada', sans-serif",
    Hinglish: "'Noto Sans', sans-serif",
    English: "'Noto Sans', sans-serif"
  };

  return fonts[targetLang] || fonts.English;
}

function buildCardHtml({
  post,
  targetLang,
  series,
  draft,
  postId
}) {
  const hook = extractSection(
    draft,
    "SOCIAL HOOK",
    [
      "SOCIAL CAPTION",
      "VISUAL HEADLINE",
      "VISUAL SUBLINE",
      "FACT CHECK NOTE"
    ]
  );

  const headline =
    extractSection(
      draft,
      "VISUAL HEADLINE",
      [
        "VISUAL SUBLINE",
        "FACT CHECK NOTE"
      ]
    ) ||
    hook ||
    post.title;

  const subline = extractSection(
    draft,
    "VISUAL SUBLINE",
    ["FACT CHECK NOTE"]
  );

  const title = escapeHtml(
    headline.slice(0, 150)
  );

  const supporting = escapeHtml(
    (subline || series.descriptor).slice(0, 180)
  );

  const seriesLabel = escapeHtml(series.label);
  const font = languageFont(targetLang);

  const titleSize =
    headline.length > 48
      ? 66
      : headline.length > 30
        ? 78
        : 92;

  return `<!doctype html>
<html lang="${escapeHtml(targetLang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1080,initial-scale=1">
<style>
*{box-sizing:border-box}
html,body{margin:0;width:1080px;height:1080px;overflow:hidden}
body{
  background:${BRAND.background};
  color:${BRAND.ivory};
  font-family:${font};
  position:relative;
  padding:76px 78px 64px;
  display:flex;
  flex-direction:column;
  justify-content:space-between
}
body:before{
  content:"";
  position:absolute;
  inset:0;
  background:
    radial-gradient(ellipse at 82% 18%,rgba(217,119,50,.17),transparent 34%),
    linear-gradient(135deg,transparent 0 58%,rgba(255,255,255,.018) 58% 58.2%,transparent 58.2%);
  pointer-events:none
}
.grid{
  position:absolute;
  right:-110px;
  top:180px;
  width:570px;
  height:570px;
  border:1px solid rgba(217,119,50,.24);
  border-radius:50%;
  box-shadow:
    0 0 0 38px rgba(217,119,50,.025),
    0 0 0 78px rgba(217,119,50,.02);
  pointer-events:none
}
.top,.main,.bottom{
  position:relative;
  z-index:1
}
.top{
  display:flex;
  justify-content:space-between;
  align-items:center
}
.brandmark{
  display:flex;
  align-items:center;
  gap:15px;
  font-size:23px;
  font-weight:800;
  letter-spacing:3px
}
.mark{
  width:38px;
  height:38px;
  border:2px solid ${BRAND.accent};
  border-radius:50%;
  display:grid;
  place-items:center;
  color:${BRAND.accentSoft};
  font-size:17px;
  font-weight:900
}
.edition{
  font-size:17px;
  letter-spacing:2px;
  color:${BRAND.muted};
  font-weight:700
}
.rule{
  height:1px;
  background:${BRAND.line};
  margin-top:32px
}
.eyebrow{
  color:${BRAND.accentSoft};
  font-size:20px;
  letter-spacing:3px;
  font-weight:800;
  margin-bottom:34px
}
.main{
  margin-top:auto;
  margin-bottom:auto;
  max-width:850px
}
.headline{
  font-size:${titleSize}px;
  line-height:1.12;
  font-weight:850;
  letter-spacing:-2px;
  max-width:850px;
  overflow-wrap:anywhere
}
.accentline{
  width:88px;
  height:6px;
  background:${BRAND.accent};
  margin:42px 0 26px
}
.subline{
  font-size:30px;
  line-height:1.45;
  color:#C7C3B9;
  max-width:760px;
  font-weight:450
}
.bottom{
  border-top:1px solid ${BRAND.line};
  padding-top:28px;
  display:flex;
  justify-content:space-between;
  align-items:flex-end;
  gap:25px
}
.series{
  font-size:16px;
  letter-spacing:2px;
  color:${BRAND.muted};
  font-weight:800;
  margin-bottom:10px
}
.tagline{
  font-size:18px;
  color:${BRAND.ivory};
  letter-spacing:1px;
  font-weight:700
}
.site{
  font-size:18px;
  color:${BRAND.accentSoft};
  font-weight:800;
  letter-spacing:1px;
  white-space:nowrap
}
</style>
</head>
<body>
<div class="grid"></div>

<div class="top">
  <div class="brandmark">
    <span class="mark">F</span>
    <span>FUSION AKHADA</span>
  </div>
  <div class="edition">
    ${escapeHtml(targetLang.toUpperCase())}
    &nbsp; / &nbsp;
    ${escapeHtml(postId.slice(-5))}
  </div>
</div>

<div class="rule"></div>

<div class="main">
  <div class="eyebrow">${seriesLabel}</div>
  <div class="headline">${title}</div>
  <div class="accentline"></div>
  <div class="subline">${supporting}</div>
</div>

<div class="bottom">
  <div>
    <div class="series">
      ${escapeHtml(BRAND.tagline)}
    </div>
    <div class="tagline">
      STRENGTH HAS NO BOUNDARIES.
    </div>
  </div>
  <div class="site">
    ${escapeHtml(BRAND.website)}
  </div>
</div>
</body>
</html>`;
}

async function sendTelegramPhotoCard(
  post,
  targetLang,
  series,
  draft,
  postId
) {
  const cardHtmlPath =
    process.cwd() + "/fusion-akhada-card.html";

  const cardImagePath =
    process.cwd() + "/fusion-akhada-card.png";

  fs.writeFileSync(
    cardHtmlPath,
    buildCardHtml({
      post,
      targetLang,
      series,
      draft,
      postId
    }),
    "utf8"
  );

  console.log("Rendering premium editorial card...");

  execFileSync(
    CHROME_BIN,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--run-all-compositor-stages-before-draw",
      "--virtual-time-budget=2500",
      "--window-size=1080,1080",
      "--screenshot=" + cardImagePath,
      "file://" + cardHtmlPath
    ],
    { stdio: "inherit" }
  );

  if (
    !fs.existsSync(cardImagePath) ||
    fs.statSync(cardImagePath).size === 0
  ) {
    throw new Error(
      "Card rendering failed: output image is missing or empty."
    );
  }

  const captionText = [
    "FUSION AKHADA | EDITORIAL REVIEW",
    "Series: " + series.label,
    "Topic: " + post.title,
    "Source: Original Fusion Akhada editorial",
    "Language: " + targetLang,
    "Post ID: " + postId,
    "",
    extractSection(
      draft,
      "SOCIAL HOOK",
      [
        "SOCIAL CAPTION",
        "VISUAL HEADLINE",
        "VISUAL SUBLINE",
        "FACT CHECK NOTE"
      ]
    ),
    "",
    "Review the creative and copy before publishing."
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 1024);

  const replyMarkup = JSON.stringify({
    inline_keyboard: [[
      {
        text: "✅ Approve",
        callback_data: "approve_" + postId
      },
      {
        text: "❌ Reject",
        callback_data: "reject_" + postId
      }
    ]]
  });

  const tgPhotoUrl =
    "https://api.telegram.org/bot" +
    TELEGRAM_BOT_TOKEN +
    "/sendPhoto";

  const output = execFileSync(
    "curl",
    [
      "--silent",
      "--show-error",
      "--fail-with-body",
      "-F",
      "chat_id=" + TELEGRAM_CHAT_ID,
      "-F",
      "caption=" + captionText,
      "-F",
      "reply_markup=" + replyMarkup,
      "-F",
      "photo=@" + cardImagePath,
      tgPhotoUrl
    ],
    { encoding: "utf8" }
  );

  let result;

  try {
    result = JSON.parse(output);
  } catch {
    throw new Error(
      "Telegram returned a non-JSON response: " + output
    );
  }

  if (!result.ok) {
    throw new Error(
      "Telegram sendPhoto failed: " +
      JSON.stringify(result)
    );
  }

  console.log(
    "Premium card sent. Telegram message ID:",
    result.result.message_id
  );

  return result.result;
}

async function run() {
  requireEnv();

  console.log("========================================");
  console.log("FUSION AKHADA | PREMIUM EDITORIAL AGENT");
  console.log("========================================");
  console.log("Gemini model:", GEMINI_MODEL);
  console.log(
    "Discovery mode: ORIGINAL EDITORIAL LIBRARY (no Reddit scraping)"
  );
  console.log(
    "Available original topics:",
    EVERGREEN_TOPICS.length
  );

  const state = await getSheetState();

  console.log(
    "Previously logged rows:",
    state.processedPostCount
  );
  console.log(
    "Previously logged source URLs:",
    state.seenUrls.size
  );
  console.log(
    "Previously logged topic hooks:",
    state.seenTopics.size
  );

  const post = await scoutOriginalTopic(state);

  if (!post) {
    console.log(
      "All original editorial topics have already been used."
    );
    console.log(
      "No Gemini request, Sheets append or Telegram message was created."
    );
    return;
  }

  const series = classifySeries(post);
  const targetLang = chooseLanguage(
    state.processedPostCount
  );
  const postId = "FA_" + Date.now();

  console.log("Selected original topic:", post.title);
  console.log("Editorial series:", series.label);
  console.log("Language:", targetLang);

  const draft = await generateDraft(
    post,
    targetLang,
    series
  );

  const requiredSections = [
    "EDITORIAL ANGLE",
    "COMMUNITY COMMENT",
    "SOCIAL HOOK",
    "SOCIAL CAPTION",
    "VISUAL HEADLINE",
    "VISUAL SUBLINE",
    "FACT CHECK NOTE"
  ];

  const missingSections = requiredSections.filter(
    section =>
      !draft.toUpperCase().includes(section + ":")
  );

  if (missingSections.length) {
    throw new Error(
      "Gemini draft is missing required sections: " +
      missingSections.join(", ")
    );
  }

  await logToSheet({
    source_url: post.url,
    topic_hook: post.title,
    platform: "Fusion Akhada Original + Instagram",
    language: targetLang,
    draft_copy: draft,
    status: "Pending",
    post_id: postId
  });

  console.log("Draft saved to Google Sheets.");

  await sendTelegramPhotoCard(
    post,
    targetLang,
    series,
    draft,
    postId
  );

  console.log("========================================");
  console.log(
    "SUCCESS: Original editorial draft sent for approval."
  );
  console.log("Post ID:", postId);
  console.log("========================================");
}

run().catch(error => {
  console.error(
    "FUSION AKHADA AGENT FAILED:",
    error.stack || error.message
  );

  process.exit(1);
});
