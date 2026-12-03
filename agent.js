const {
  GEMINI_API_KEY,
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID,
  SHEET_WEBHOOK_URL,
  SHEET_SECRET_TOKEN
} = process.env;

const LANGUAGES = ["English", "Hinglish", "Hindi", "Marathi", "Telugu", "Tamil"];

async function getSeenUrls() {
  const res = await fetch(SHEET_WEBHOOK_URL + "?token=" + encodeURIComponent(SHEET_SECRET_TOKEN));
  const rows = await res.json();
  if (!Array.isArray(rows)) return new Set();
  return new Set(rows.slice(1).map(row => row[1]).filter(Boolean));
}

function decodeHtml(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block, tag) {
  const openTag = "<" + tag + ">";
  const closeTag = "<" + String.fromCharCode(47) + tag + ">";
  const start = block.indexOf(openTag);
  if (start === -1) return "";
  const end = block.indexOf(closeTag, start + openTag.length);
  if (end === -1) return "";
  return block.slice(start + openTag.length, end);
}

async function scoutReddit(seenUrls) {
  const queries = [
    "site:reddit.com Fitness_India",
    "site:reddit.com homegym",
    "Indian gym workout tips fitness"
  ];

  for (const q of queries) {
    const u = new URL("https://google.com");
    u.pathname = ["rss", "search"].join(String.fromCharCode(47));
    u.searchParams.set("q", q);
    u.searchParams.set("hl", "en-IN");
    u.searchParams.set("gl", "IN");
    u.searchParams.set("ceid", "IN:en");

    const res = await fetch(u.href, {
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    const xml = await res.text();
    const items = xml.split("<item>").slice(1);

    for (const item of items) {
      const title = decodeHtml(extractTag(item, "title"));
      const url = extractTag(item, "link").trim();
      const rawDesc = extractTag(item, "description");
      const body = rawDesc ? decodeHtml(rawDesc).slice(0, 800) : title;

      if (title && url && !seenUrls.has(url)) {
        const sub = q.includes("Fitness_India")
          ? "Fitness_India"
          : q.includes("homegym")
          ? "homegym"
          : "IndianFitness";
        return { subreddit: sub, title, body, url };
      }
    }
  }
  return null;
}

async function generateDraft(post, targetLang) {
  const prompt =
    "You are the marketing & community strategist for Fusion Akhada (fusionakhada.com), a free offline-capable PWA combining modern commercial gym training (barbells, dumbbells, cables, machines) with traditional Indian Akhada training (Gada, Mudgar, Dands, Baithaks, Surya Namaskar).\n" +
    "Killer features: 1-Tap Busy Gym Machine Swap, Copy Set #1 & Barbell Plate Calculator, Zero-Clutter Home Gear Filter, Iron + Akhada Hybrid Splits, Protected Rest Days for 30-Day Sankalp Streak, Pahalwan Rank Cards, and 9 Indian languages.\n\n" +
    "Trending post on r/" + post.subreddit + ":\n" +
    'Title: "' + post.title + '"\n' +
    'Context: "' + post.body + '"\n\n' +
    "Write two short, high-value, non-spammy drafts:\n" +
    "1. A genuinely helpful Reddit comment answering their pain point first, naturally mentioning how Fusion Akhada solves it if relevant.\n" +
    "2. A punchy Instagram Reel / X hook inspired by this topic in " + targetLang + " (keep fitness terms clear and relatable for Indian lifters).\n\n" +
    "Format cleanly with clear headers. Keep total length under 1,200 characters.";

  const apiUrl = new URL("https://googleapis.com");
  apiUrl.pathname = ["v1beta", "models", "gemini-2.5-flash:generateContent"].join(String.fromCharCode(47));
  apiUrl.searchParams.set("key", GEMINI_API_KEY);

  const res = await fetch(apiUrl.href, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });
  const data = await res.json();
  if (!data?.candidates?.[0]?.content?.parts?.[0]?.text) {
    console.log("Gemini raw response:", JSON.stringify(data));
    return "Draft generation failed.";
  }
  return data.candidates[0].content.parts[0].text;
}

async function logToSheet(entry) {
  await fetch(SHEET_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: SHEET_SECRET_TOKEN,
      action: "append",
      ...entry
    })
  });
}

async function sendTelegramApproval(post, targetLang, draft, postId) {
  const message =
    "🏋️ Fusion Akhada New Draft\n" +
    "📌 Source: r/" + post.subreddit + "\n" +
    "🌐 Hook Language: " + targetLang + "\n" +
    "🔗 " + post.url + "\n\n" +
    draft;

  const tgUrl = new URL("https://telegram.org");
  tgUrl.pathname = ["bot" + TELEGRAM_BOT_TOKEN, "sendMessage"].join(String.fromCharCode(47));

  const res = await fetch(tgUrl.href, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text: message.slice(0, 4000),
      reply_markup: {
        inline_keyboard: [[
          { text: "✅ Approve", callback_data: "approve_" + postId },
          { text: "❌ Reject", callback_data: "reject_" + postId }
        ]]
      }
    })
  });
  const tgData = await res.json();
  if (!tgData.ok) {
    console.log("Telegram error:", JSON.stringify(tgData));
  }
}

async function run() {
  const seenUrls = await getSeenUrls();
  const post = await scoutReddit(seenUrls);
  if (!post) {
    console.log("No new trending threads found right now.");
    return;
  }

  console.log("Found thread:", post.title);
  const targetLang = LANGUAGES[Math.floor(Math.random() * LANGUAGES.length)];
  const postId = "FA_" + Date.now();
  const draft = await generateDraft(post, targetLang);

  await logToSheet({
    source_url: post.url,
    topic_hook: post.title,
    platform: "Reddit (r/" + post.subreddit + ") + IG/X",
    language: targetLang,
    draft_copy: draft,
    status: "Pending",
    post_id: postId
  });

  await sendTelegramApproval(post, targetLang, draft, postId);
  console.log("Sent draft " + postId + " to Telegram for approval.");
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
