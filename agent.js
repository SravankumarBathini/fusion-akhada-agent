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
    keywords: /progressive overload|hypertrophy|muscle growth|strength|recovery|fatigue|sets|reps|tempo|training volume|rest day|protein|mobility|conditioning|warm.?up/i
  },
  {
    id: "akhada",
    label: "THE AKHADA ARCHIVES",
    descriptor: "INDIAN TRAINING HERITAGE",
    keywords: /gada|mudgar|mudgal|akhada|akhara|dand|baithak|bethak|kushti|pehlwan|mace|club swinging|surya namaskar/i
  },
  {
    id: "hybrid",
    label: "TWO WORLDS. ONE ATHLETE.",
    descriptor: "MODERN GYM × AKHADA",
    keywords: /hybrid|combine|combining|gym and|home workout|dumbbell|bodyweight|equipment|substitution|machine|workout plan/i
  },
  {
    id: "discipline",
    label: "THE DISCIPLINE PROJECT",
    descriptor: "CONSISTENCY OVER HYPE",
    keywords: /consisten|habit|busy|motivation|discipline|routine|missed workout|schedule|long.?term|sustainable/i
  },
  {
    id: "product",
    label: "TRAIN SMARTER WITH FUSION AKHADA",
    descriptor: "TOOLS FOR BETTER TRAINING",
    keywords: /fusion akhada|app|calculator|offline|feature|tracker|split|plate calculator|exercise alternative/i
  }
];

const EVERGREEN_TOPICS = [
  {
    subreddit: "FusionAkhada",
    title: "How can I combine gym strength training with traditional Indian exercises?",
    body: "A practical discussion about combining progressive overload with Dands, Baithaks, Gada and Mudgar without compromising recovery.",
    slug: "gym-and-akhada-hybrid-training"
  },
  {
    subreddit: "FusionAkhada",
    title: "What makes a home workout genuinely effective with limited equipment?",
    body: "A discussion about building a balanced strength routine with dumbbells, bodyweight movements and traditional Akhada exercises.",
    slug: "limited-equipment-home-workout"
  },
  {
    subreddit: "FusionAkhada",
    title: "How do you stay consistent with training when work gets busy?",
    body: "A discussion about shorter sessions, planned rest days, habit formation and sustainable training consistency.",
    slug: "consistent-training-busy-schedule"
  },
  {
    subreddit: "FusionAkhada",
    title: "How should someone progress with Dands and Baithaks?",
    body: "A discussion about sensible progressions, technique, volume management and recovery for traditional bodyweight training.",
    slug: "dands-baithaks-progression"
  },
  {
    subreddit: "FusionAkhada",
    title: "How do you adapt a workout when gym equipment is occupied?",
    body: "A discussion about choosing equivalent movement patterns and practical substitutions when machines or benches are unavailable.",
    slug: "busy-gym-exercise-substitutions"
  },
  {
    subreddit: "FusionAkhada",
    title: "How much recovery is needed when mixing strength and conditioning?",
    body: "A discussion about managing training volume, fatigue, rest days and progression across a hybrid fitness routine.",
    slug: "hybrid-training-recovery"
  }
];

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
      "Missing required environment variables: " + missing.join(", ")
    );
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  return fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeoutMs)
  });
}

async function getSeenUrls() {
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
    throw new Error("Google Sheets returned an unexpected format.");
  }

  return new Set(
    rows
      .slice(1)
      .map(row => Array.isArray(row) ? row[1] : "")
      .filter(Boolean)
      .map(value => String(value).trim())
  );
}

function makeRedditUrl(item) {
  if (item.full_link && item.full_link.startsWith("https://")) {
    return item.full_link;
  }

  if (item.permalink) {
    return "https://www.reddit.com" + item.permalink;
  }

  if (item.id) {
    return "https://www.reddit.com/comments/" + item.id + "/";
  }

  return "";
}

async function fetchPullPushSubreddit(subreddit) {
  const url = new URL(
    "https://api.pullpush.io/reddit/search/submission/"
  );

  url.searchParams.set("subreddit", subreddit);
  url.searchParams.set("size", "25");
  url.searchParams.set("sort", "desc");
  url.searchParams.set("sort_type", "score");
  url.searchParams.set(
    "after",
    String(
      Math.floor(Date.now() / 1000) -
      30 * 24 * 60 * 60
    )
  );

  const res = await fetchWithTimeout(url.href, {
    headers: {
      Accept: "application/json",
      "User-Agent": "FusionAkhadaMarketingAgent/2.0"
    }
  });

  if (!res.ok) {
    throw new Error(
      "PullPush returned HTTP " +
      res.status +
      " for r/" +
      subreddit
    );
  }

  const payload = await res.json();

  if (!Array.isArray(payload.data)) {
    throw new Error(
      "Unexpected PullPush response for r/" + subreddit
    );
  }

  return payload.data;
}

async function scoutReddit(seenUrls) {
  const candidates = [];

  for (const subreddit of ["Fitness_India", "homegym"]) {
    try {
      const items = await fetchPullPushSubreddit(subreddit);

      console.log(
        "Fetched " +
        items.length +
        " submissions from r/" +
        subreddit
      );

      for (const item of items) {
        const title = String(item.title || "").trim();
        const url = makeRedditUrl(item);
        const body = String(item.selftext || "")
          .trim()
          .slice(0, 1200);

        if (
          !title ||
          !url ||
          seenUrls.has(url) ||
          (item.is_self === false && !body) ||
          item.removed_by_category ||
          item.deleted
        ) {
          continue;
        }

        candidates.push({
          subreddit,
          title,
          body: body || title,
          url,
          score: Number(item.score || 0),
          createdUtc: Number(item.created_utc || 0),
          isEvergreen: false
        });
      }
    } catch (error) {
      console.log(
        "Reddit scout warning: " + error.message
      );
    }
  }

  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.createdUtc - a.createdUtc
  );

  if (candidates.length) {
    return candidates[0];
  }

  console.log(
    "No new Reddit submissions. Checking evergreen topics."
  );

  const startIndex =
    Math.floor(Date.now() / 86400000) %
    EVERGREEN_TOPICS.length;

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

    if (!seenUrls.has(url)) {
      return {
        ...topic,
        url,
        score: 0,
        createdUtc: 0,
        isEvergreen: true
      };
    }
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
  // Rotate through all nine languages from the number of posts already logged.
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
  const sourceContext = post.isEvergreen
    ? "This is an evergreen editorial topic, not a live Reddit discussion."
    : "This topic was surfaced from a public discussion in r/" +
      post.subreddit +
      ". Do not quote or impersonate the author.";

  const prompt = [
    "You are the senior editorial director and evidence-conscious strength-training writer for Fusion Akhada (https://fusionakhada.com).",

    "BRAND POSITIONING: A premium sports-performance brand that brings modern strength-training principles together with Indian Akhada heritage. The tone is disciplined, intelligent, confident, grounded and culturally respectful. Never sound like a generic motivational fitness page.",

    "PRODUCT: Fusion Akhada is a free, installable, offline-capable PWA combining modern gym training with Gada, Mudgar, Dands, Baithaks and Surya Namaskar. It includes practical workout planning and training tools. Mention a feature only when it genuinely helps the topic.",

    "EDITORIAL SERIES: " +
    series.label +
    " — " +
    series.descriptor,

    "SOURCE: " + sourceContext,
    "TOPIC: " + post.title,
    "CONTEXT: " + post.body,

    "LANGUAGE: Write the social content in " +
    targetLang +
    ". For Indian languages, use the correct native script. Hinglish should use natural Roman script. Keep commonly used exercise names and gym terms natural; do not produce stiff literal translations.",

    "QUALITY STANDARD:",

    "- Teach one useful idea with a clear takeaway. Specificity beats hype.",
    "- Explain the why, not just the what. Use a practical example when it improves understanding.",
    "- Do not invent research, statistics, study findings, quotations, credentials or product capabilities.",
    "- Distinguish established principles from context-dependent advice. Avoid absolute claims.",
    "- No body shaming, miracle transformations, guaranteed results, medical diagnosis or unsafe training instructions.",
    "- Do not imply traditional training is automatically superior to modern training, or vice versa. Compare fairly.",
    "- Avoid engagement bait, fake urgency, excessive emojis, hashtags stuffed into copy, and generic phrases such as 'no pain no gain'.",
    "- Reddit comment: help the community first; do not force promotion or pretend to be an unaffiliated user.",
    "- Instagram copy: should stand alone, sound editorial, and invite a save/share only if genuinely useful.",

    "RETURN EXACTLY THESE SECTIONS:",

    "EDITORIAL ANGLE: one sentence describing the central insight.",

    "REDDIT COMMENT: a useful, conversational response under 700 characters. If the source is evergreen, write it as a standalone community answer, not a reply to a nonexistent person.",

    "SOCIAL HOOK: a compelling opening of no more than 18 words in the requested language.",

    "SOCIAL CAPTION: 80–130 words in the requested language. Deliver a useful explanation and one clear takeaway. Include a subtle Fusion Akhada mention only if relevant.",

    "VISUAL HEADLINE: a concise headline of 3–8 words in the requested language, suitable for a premium square graphic. Avoid punctuation-heavy formatting.",

    "VISUAL SUBLINE: one supporting sentence, maximum 14 words, in the requested language.",

    "FACT CHECK NOTE: state whether the content uses general training principles or relies on a specific factual claim that should be verified. Never fabricate a citation."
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

  const regex = new RegExp(
    "(?:^|\\n)\\s*" +
    escaped +
    "\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*(?:" +
    next +
    ")\\s*:|$)",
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
  const titleLength = headline.length;

  const titleSize =
    titleLength > 48
      ? 66
      : titleLength > 30
        ? 78
        : 92;

  const accent = BRAND.accent;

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
  border:2px solid ${accent};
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
  background:${accent};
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

  const seenUrls = await getSeenUrls();

  console.log(
    "Previously logged source URLs:",
    seenUrls.size
  );

  const post = await scoutReddit(seenUrls);

  if (!post) {
    console.log(
      "No unseen Reddit or evergreen topics remain."
    );
    return;
  }

  const series = classifySeries(post);
  const targetLang = chooseLanguage(seenUrls.size);
  const postId = "FA_" + Date.now();

  console.log("Selected topic:", post.title);
  console.log("Editorial series:", series.label);
  console.log("Language:", targetLang);

  const draft = await generateDraft(
    post,
    targetLang,
    series
  );

  const requiredSections = [
    "REDDIT COMMENT",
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

  const factCheckNote = extractSection(
    draft,
    "FACT CHECK NOTE",
    []
  );

  const redditComment = extractSection(
    draft,
    "REDDIT COMMENT",
    [
      "SOCIAL HOOK",
      "SOCIAL CAPTION",
      "VISUAL HEADLINE",
      "VISUAL SUBLINE",
      "FACT CHECK NOTE"
    ]
  );

  const socialCaption = extractSection(
    draft,
    "SOCIAL CAPTION",
    [
      "VISUAL HEADLINE",
      "VISUAL SUBLINE",
      "FACT CHECK NOTE"
    ]
  );

  await logToSheet({
    source_url: post.url,
    topic_hook: post.title,
    platform: post.isEvergreen
      ? "Evergreen + Instagram"
      : "Reddit (r/" +
        post.subreddit +
        ") + Instagram",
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
    "SUCCESS: Premium editorial draft sent for approval."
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
