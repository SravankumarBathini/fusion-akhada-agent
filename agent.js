const {
  GEMINI_API_KEY,
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID,
  SHEET_WEBHOOK_URL,
  SHEET_SECRET_TOKEN
} = process.env;

const SUBREDDITS = ["Fitness_India", "homegym"];
const LANGUAGES = ["English", "Hinglish", "Hindi", "Marathi", "Telugu", "Tamil"];

async function getSeenUrls() {
  const res = await fetch(`${SHEET_WEBHOOK_URL}?token=${encodeURIComponent(SHEET_SECRET_TOKEN)}`);
  const rows = await res.json();
  if (!Array.isArray(rows)) return new Set();
  return new Set(rows.slice(1).map(row => row[1]).filter(Boolean));
}

async function scoutReddit(seenUrls) {
  for (const sub of SUBREDDITS) {
    const res = await fetch(`https://reddit.com{sub}/hot.json?limit=15`, {
      headers: { "User-Agent": "FusionAkhadaAgent/1.0" }
    });
    const json = await res.json();
    const posts = json?.data?.children || [];

    for (const item of posts) {
      const p = item.data;
      const url = `https://reddit.com${p.permalink}`;
      if (!p.stickied && !seenUrls.has(url) && (p.selftext?.length > 40 || p.num_comments > 3)) {
        return {
          subreddit: sub,
          title: p.title,
          body: (p.selftext || "").slice(0, 800),
          url
        };
      }
    }
  }
  return null;
}

async function generateDraft(post, targetLang) {
  const prompt = `You are the marketing & community strategist for Fusion Akhada (fusionakhada.com), a free offline-capable PWA combining modern commercial gym training (barbells, dumbbells, cables, machines) with traditional Indian Akhada training (Gada, Mudgar, Dands, Baithaks, Surya Namaskar).
Killer features: 1-Tap Busy Gym Machine Swap, Copy Set #1 & Barbell Plate Calculator, Zero-Clutter Home Gear Filter, Iron + Akhada Hybrid Splits, Protected Rest Days for 30-Day Sankalp Streak, Pahalwan Rank Cards, and 9 Indian languages.

Trending post on r/${post.subreddit}:
Title: "${post.title}"
Context: "${post.body}"

Write two short, high-value, non-spammy drafts:
1. A genuinely helpful Reddit comment answering their pain point first, naturally mentioning how Fusion Akhada solves it if relevant.
2. A punchy Instagram Reel / X hook inspired by this topic in **${targetLang}** (keep fitness terms clear and relatable for Indian lifters).

Format cleanly with clear headers. Keep total length under 1,200 characters.`;

  const res = await fetch(
    `https://googleapis.com{GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    }
  );
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || "Draft generation failed.";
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
  const message = `🏋️ *Fusion Akhada New Draft*\n` +
    `📌 *Source:* r/${post.subreddit}\n` +
    `🌐 *Hook Language:* ${targetLang}\n` +
    `🔗 ${post.url}\n\n` +
    `${draft}`;

  await fetch(`https://telegram.org{TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text: message.slice(0, 4000),
      reply_markup: {
        inline_keyboard: [[
          { text: "✅ Approve", callback_data: `approve_${postId}` },
          { text: "❌ Reject", callback_data: `reject_${postId}` }
        ]]
      }
    })
  });
}

async function run() {
  const seenUrls = await getSeenUrls();
  const post = await scoutReddit(seenUrls);
  if (!post) {
    console.log("No new trending threads found right now.");
    return;
  }

  const targetLang = LANGUAGES[Math.floor(Math.random() * LANGUAGES.length)];
  const postId = `FA_${Date.now()}`;
  const draft = await generateDraft(post, targetLang);

  await logToSheet({
    source_url: post.url,
    topic_hook: post.title,
    platform: `Reddit (r/${post.subreddit}) + IG/X`,
    language: targetLang,
    draft_copy: draft,
    status: "Pending",
    post_id: postId
  });

  await sendTelegramApproval(post, targetLang, draft, postId);
  console.log(`Sent draft ${postId} to Telegram for approval.`);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
