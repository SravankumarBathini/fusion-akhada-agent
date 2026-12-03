const fs = require("fs");
const { execFileSync } = require("child_process");
const {
  GEMINI_API_KEY,
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID,
  SHEET_WEBHOOK_URL,
  SHEET_SECRET_TOKEN,
  GEMINI_MODEL = "gemini-3.1-flash-lite"
} = process.env;

const LANGUAGES = [
  "English",
  "Hinglish",
  "Hindi",
  "Marathi",
  "Telugu",
  "Tamil",
  "Kannada",
  "Bengali",
  "Gujarati"
];

const EVERGREEN_TOPICS = [
  {
    subreddit: "FusionAkhada",
    title: "How can I combine gym strength training with traditional Indian exercises?",
    body: "A practical discussion about combining progressive overload with Dands, Baithaks, Gada and Mudgar without overloading recovery.",
    slug: "gym-and-akhada-hybrid-training"
  },
  {
    subreddit: "FusionAkhada",
    title: "What is a realistic home workout plan with limited equipment?",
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
    title: "How should beginners progress with Dands and Baithaks?",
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
    title: "How much recovery do you need when mixing strength and conditioning?",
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

// --------------------------------------------------
// GOOGLE SHEETS: READ PREVIOUSLY PROCESSED URLS
// --------------------------------------------------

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
    throw new Error(
      "Google Sheets returned an unexpected format."
    );
  }

  return new Set(
    rows
      .slice(1)
      .map(row => Array.isArray(row) ? row[1] : "")
      .filter(Boolean)
      .map(value => String(value).trim())
  );
}

// --------------------------------------------------
// REDDIT SCOUTING
// --------------------------------------------------

function makeRedditUrl(item) {
  if (
    item.full_link &&
    item.full_link.startsWith("https://")
  ) {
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

  const thirtyDaysAgo = Math.floor(Date.now() / 1000) -
    (30 * 24 * 60 * 60);

  url.searchParams.set("after", String(thirtyDaysAgo));

  const res = await fetchWithTimeout(url.href, {
    headers: {
      "Accept": "application/json",
      "User-Agent": "FusionAkhadaMarketingAgent/1.0"
    }
  });

  if (!res.ok) {
    throw new Error(
      "PullPush returned HTTP " + res.status +
      " for r/" + subreddit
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
  const subreddits = [
    "Fitness_India",
    "homegym"
  ];

  const candidates = [];

  for (const subreddit of subreddits) {
    try {
      const items = await fetchPullPushSubreddit(subreddit);

      console.log(
        "Fetched " + items.length +
        " submissions from r/" + subreddit
      );

      for (const item of items) {
        const title = String(item.title || "").trim();
        const url = makeRedditUrl(item);

        const body = String(
          item.selftext || ""
        ).trim().slice(0, 1000);

        const score = Number(item.score || 0);

        if (!title || !url || seenUrls.has(url)) {
          continue;
        }

        if (item.is_self === false && !body) {
          continue;
        }

        if (item.removed_by_category || item.deleted) {
          continue;
        }

        candidates.push({
          subreddit,
          title,
          body: body || title,
          url,
          score,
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

  candidates.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }

    return b.createdUtc - a.createdUtc;
  });

  if (candidates.length > 0) {
    return candidates[0];
  }

  // ------------------------------------------------
  // EVERGREEN FALLBACK
  // ------------------------------------------------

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
        subreddit: topic.subreddit,
        title: topic.title,
        body: topic.body,
        url,
        score: 0,
        createdUtc: 0,
        isEvergreen: true
      };
    }
  }

  return null;
}

// --------------------------------------------------
// GEMINI AI CONTENT GENERATION
// --------------------------------------------------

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
          temperature: 0.7,
          maxOutputTokens: 1200
        }
      })
    },
    60000
  );

  const data = await res.json();

  if (!res.ok) {
    const detail = data?.error?.message || JSON.stringify(data);
    const error = new Error(
      "Gemini API HTTP " + res.status + ": " + detail
    );
    error.retryable = res.status === 429 || res.status >= 500;
    throw error;
  }

  const draft = data?.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("")
    .trim();

  if (!draft) {
    const error = new Error(
      "Gemini returned no text. Response: " + JSON.stringify(data)
    );
    error.retryable = true;
    throw error;
  }

  return draft.slice(0, 2500);
}

async function generateDraft(post, targetLang) {
  const sourceContext = post.isEvergreen
    ? "Evergreen topic prompt (not a live Reddit post)."
    : "Public discussion from r/" + post.subreddit + ".";

  const prompt = [
    "You are the marketing and community strategist for Fusion Akhada (https://fusionakhada.com).",
    "Fusion Akhada is a free, offline-capable PWA combining modern gym training with traditional Indian Akhada training such as Gada, Mudgar, Dands, Baithaks and Surya Namaskar.",
    "Relevant product features include busy-gym machine substitutions, workout and plate calculators, home-equipment filters, hybrid training splits, planned rest days, progress/rank cards and support for Indian languages.",
    "",
    "COMMUNITY RULES:",
    "- Help the person first. Do not force a product mention.",
    "- Never pretend to be an unaffiliated customer or claim personal experience.",
    "- Mention Fusion Akhada only when it genuinely fits the discussion, and be transparent that it is the product we represent.",
    "- Do not make medical claims, promise results, or give unsafe training advice.",
    "- Do not ask readers to upvote, click, or sign up.",
    "",
    sourceContext,
    "Topic: " + post.title,
    "Context: " + post.body,
    "",
    "Create two concise drafts:",
    "1. REDDIT COMMENT: Directly address the discussion with practical, specific value. Mention Fusion Akhada only if relevant.",
    "2. SOCIAL HOOK: A complete, punchy 2-line Instagram Reel / X opening in " + targetLang + ". Use native script for regional languages (e.g. Devanagari for Hindi/Marathi, Kannada script for Kannada, Telugu script for Telugu, Tamil script for Tamil, etc.) and keep gym terms natural.",
    "",
    "Use the requested language for the social hook. The Reddit comment should use the language most appropriate to the source discussion.",
    "Return clean headers: REDDIT COMMENT and SOCIAL HOOK.",
    "Keep the Reddit comment under 650 characters and the combined response under 1,400 characters. Finish every sentence completely."
  ].join("\n");

  try {
    console.log(
      "Requesting Gemini draft with " + GEMINI_MODEL + " (60-second timeout)..."
    );
    return await requestGeminiDraft(GEMINI_MODEL, prompt);
  } catch (primaryError) {
    const isTimeoutOrNetworkError =
      primaryError.name === "TimeoutError" ||
      primaryError.name === "AbortError" ||
      primaryError instanceof TypeError;

    if (!primaryError.retryable && !isTimeoutOrNetworkError) {
      throw primaryError;
    }

    const fallbackModel = "gemini-2.5-flash";

    if (GEMINI_MODEL === fallbackModel) {
      throw primaryError;
    }

    console.log(
      "Primary Gemini request failed (" + primaryError.message + "). Retrying once with " + fallbackModel + "."
    );

    try {
      return await requestGeminiDraft(fallbackModel, prompt);
    } catch (fallbackError) {
      throw new Error(
        "Gemini primary model failed: " + primaryError.message +
        " | Fallback model failed: " + fallbackError.message
      );
    }
  }
}

// --------------------------------------------------
// GOOGLE SHEETS: SAVE GENERATED CONTENT
// --------------------------------------------------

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
      res.status + ": " + responseText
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

      // Apps Script may return plain text.
    }
  }
}

// --------------------------------------------------
// TELEGRAM: SEND APPROVAL MESSAGE
// --------------------------------------------------

async function sendTelegramApproval(
  post,
  targetLang,
  draft,
  postId
) {
  const sourceLine = post.isEvergreen
    ? "📌 Source: Evergreen topic (not a live Reddit thread)"
    : "📌 Source: r/" + post.subreddit +
      "\n🔗 " + post.url;

  const message = [
    "🏋️ Fusion Akhada — New Draft",
    sourceLine,
    "🌐 Hook language: " + targetLang,
    "📝 Topic: " + post.title,
    "",
    draft,
    "",
    "Review the draft before publishing."
  ].join("\n");

  const telegramUrl = new URL(
    "https://api.telegram.org/bot" +
    TELEGRAM_BOT_TOKEN +
    "/sendMessage"
  );

  const res = await fetchWithTimeout(
    telegramUrl.href,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,

        text: message.slice(0, 4000),

        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "✅ Approve",
                callback_data: "approve_" + postId
              },
              {
                text: "❌ Reject",
                callback_data: "reject_" + postId
              }
            ]
          ]
        }
      })
    }
  );

  const result = await res.json();

  if (!res.ok || !result.ok) {
    throw new Error(
      "Telegram sendMessage failed: " +
      JSON.stringify(result)
    );
  }

  return result.result;
}

// --------------------------------------------------
// TELEGRAM: RENDER AND SEND BRANDED IMAGE CARD
// --------------------------------------------------

async function sendTelegramPhotoCard(post, targetLang, draft, postId) {
  const isAkhada = Math.random() > 0.5;
  const accent = isAkhada ? "#EA580C" : "#3B82F6";
  const trackLabel = isAkhada ? "HOME / AKHADA TRACK" : "COMMERCIAL GYM TRACK";

  const hookSplit = draft.split("SOCIAL HOOK");
  const rawHook = (hookSplit[1] || post.title)
    .replace(/[*#:]/g, "")
    .trim()
    .slice(0, 180);

  const safeTitle = rawHook
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const slash = String.fromCharCode(47);

  // Explicit font mapping for all nine supported languages.
  const languageSettings = {
    Gujarati: { code: "gu", font: "'Noto Sans Gujarati'" },
    Hindi: { code: "hi", font: "'Noto Sans Devanagari'" },
    Marathi: { code: "mr", font: "'Noto Sans Devanagari'" },
    Bengali: { code: "bn", font: "'Noto Sans Bengali'" },
    Telugu: { code: "te", font: "'Noto Sans Telugu'" },
    Tamil: { code: "ta", font: "'Noto Sans Tamil'" },
    Kannada: { code: "kn", font: "'Noto Sans Kannada'" },
    Hinglish: { code: "hi-Latn", font: "'Noto Sans'" },
    English: { code: "en", font: "'Noto Sans'" }
  };

  const languageSetting =
    languageSettings[targetLang] || languageSettings.English;

  const htmlCard =
    "<!DOCTYPE html><html lang='" + languageSetting.code + "'><head><meta charset='utf-8'><style>" +
    "body{margin:0;width:1080px;height:1080px;background:#0F172A;color:#F8FAFC;font-family:" + languageSetting.font + ",'Noto Sans Gujarati','Noto Sans Bengali','Noto Sans Devanagari','Noto Sans Kannada','Noto Sans Telugu','Noto Sans Tamil','Noto Sans',sans-serif;padding:80px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;border:16px solid " + accent + ";}" +
    "<" + slash + "style><" + slash + "head><body>" +
      "<div style='display:flex;justify-content:space-between;align-items:center;'>" +
        "<span style='background:" + accent + ";color:#FFF;padding:14px 28px;border-radius:999px;font-size:26px;font-weight:700;letter-spacing:2px;'>" + trackLabel + "<" + slash + "span>" +
        "<span style='color:#94A3B8;font-size:26px;font-weight:600;'>" + targetLang.toUpperCase() + "<" + slash + "span>" +
      "<" + slash + "div>" +
      "<div style='font-size:52px;font-weight:800;line-height:1.35;color:#FFFFFF;'>" + safeTitle + "<" + slash + "div>" +
      "<div style='border-top:2px solid #334155;padding-top:36px;display:flex;justify-content:space-between;align-items:center;'>" +
        "<div>" +
          "<div style='font-size:34px;font-weight:800;color:" + accent + ";'>FUSION AKHADA<" + slash + "div>" +
          "<div style='font-size:24px;color:#CBD5E1;margin-top:6px;'>Iron + Akhada Hybrid Training • Offline PWA<" + slash + "div>" +
        "<" + slash + "div>" +
        "<div style='background:#1E293B;padding:16px 32px;border-radius:16px;font-size:28px;font-weight:700;color:#F8FAFC;'>fusionakhada.com<" + slash + "div>" +
      "<" + slash + "div>" +
    "<" + slash + "body><script>document.fonts.ready.then(function(){document.documentElement.setAttribute('data-fonts-ready','true');});</script><" + slash + "html>";

  const cardHtmlPath = process.cwd() + slash + "card.html";
  const cardImagePath = process.cwd() + slash + "card.png";

  fs.writeFileSync(cardHtmlPath, htmlCard, "utf8");

  console.log("Rendering 1080x1080 branded card...");

  execFileSync("google-chrome", [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--hide-scrollbars",
    "--run-all-compositor-stages-before-draw",
    "--virtual-time-budget=2000",
    "--window-size=1080,1080",
    "--screenshot=" + cardImagePath,
    "file://" + cardHtmlPath
  ], { stdio: "inherit" });

  if (!fs.existsSync(cardImagePath)) {
    throw new Error("Card rendering failed: card.png was not created.");
  }

  const imageStats = fs.statSync(cardImagePath);

  if (imageStats.size === 0) {
    throw new Error("Card rendering failed: card.png is empty.");
  }

  console.log(
    "Card rendered successfully (" + imageStats.size + " bytes)."
  );

  const tgPhotoUrl = new URL("https://api.telegram.org");

  tgPhotoUrl.pathname = [
    "bot" + TELEGRAM_BOT_TOKEN,
    "sendPhoto"
  ].join(slash);

  const caption = [
    "🎨 Fusion Akhada — Branded Visual Draft",
    "Topic: " + post.title,
    "Language: " + targetLang,
    "Post ID: " + postId,
    "Review the draft before publishing."
  ].join("\n").slice(0, 1024);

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

  console.log("Uploading card to Telegram with approval buttons...");

  const tgOut = execFileSync("curl", [
    "--silent",
    "--show-error",
    "--fail-with-body",
    "-F", "chat_id=" + TELEGRAM_CHAT_ID,
    "-F", "caption=" + caption,
    "-F", "reply_markup=" + replyMarkup,
    "-F", "photo=@" + cardImagePath,
    tgPhotoUrl.href
  ], { encoding: "utf8" });

  let telegramResult;

  try {
    telegramResult = JSON.parse(tgOut);
  } catch (error) {
    throw new Error(
      "Telegram returned a non-JSON response for sendPhoto: " + tgOut
    );
  }

  if (!telegramResult.ok) {
    throw new Error(
      "Telegram sendPhoto failed: " + JSON.stringify(telegramResult)
    );
  }

  console.log(
    "Telegram photo delivered successfully. Message ID: " +
    telegramResult.result.message_id
  );

  return telegramResult.result;
}

// --------------------------------------------------
// MAIN EXECUTION
// --------------------------------------------------

async function run() {
  requireEnv();

  console.log(
    "========================================"
  );

  console.log(
    "FUSION AKHADA MARKETING AGENT"
  );

  console.log(
    "========================================"
  );

  console.log("Gemini model:", GEMINI_MODEL);

  // Step 1: Read previous posts

  const seenUrls = await getSeenUrls();

  console.log(
    "Previously logged source URLs:",
    seenUrls.size
  );

  // Step 2: Find a new Reddit topic

  const post = await scoutReddit(seenUrls);

  if (!post) {
    console.log(
      "No unseen Reddit or evergreen topics remain."
    );

    return;
  }

  console.log(
    "Selected topic:",
    post.title
  );

  console.log(
    "Topic type:",
    post.isEvergreen ? "Evergreen" : "Reddit"
  );

  // Step 3: Select target language

  const targetLang =
    LANGUAGES[
      Math.floor(Math.random() * LANGUAGES.length)
    ];

  console.log(
    "Selected language:",
    targetLang
  );

  // Step 4: Generate unique post ID

  const postId = "FA_" + Date.now();

  // Step 5: Generate Gemini drafts

  console.log(
    "Generating content using Gemini..."
  );

  const draft = await generateDraft(
    post,
    targetLang
  );

  console.log(
    "Gemini content generated successfully."
  );

  // Step 6: Save content to Google Sheets

  console.log(
    "Saving draft to Google Sheets..."
  );

  await logToSheet({
    source_url: post.url,
    topic_hook: post.title,

    platform: post.isEvergreen
      ? "Evergreen + IG/X"
      : "Reddit (r/" + post.subreddit + ") + IG/X",

    language: targetLang,
    draft_copy: draft,
    status: "Pending",
    post_id: postId
  });

  console.log(
    "Google Sheets logging successful."
  );

  // Step 7: Send Telegram approval message

  console.log(
    "Sending draft to Telegram..."
  );

  await sendTelegramPhotoCard(post, targetLang, draft, postId);

  console.log(
    "========================================"
  );

  console.log(
    "SUCCESS: Branded card and approval buttons sent to Telegram."
  );

  console.log(
    "Post ID:", postId
  );

  console.log(
    "========================================"
  );
}

// --------------------------------------------------
// START AGENT
// --------------------------------------------------

run().catch(error => {
  console.error(
    "FUSION AKHADA AGENT FAILED:",
    error.message
  );

  process.exit(1);
});
