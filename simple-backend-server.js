// ================================================================
// TRP NEWS BACKEND - SIMPLE VERSION (No Database)
// Fetches RSS feeds and translates to Bengali using Claude AI
// ================================================================

const express = require('express');
const cors = require('cors');
const axios = require('axios');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const PORT = process.env.PORT || 3000;

// ================================================================
// CONFIGURATION
// ================================================================

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

if (!ANTHROPIC_API_KEY) {
  console.error('ERROR: ANTHROPIC_API_KEY environment variable not set!');
  process.exit(1);
}

const anthropic = new Anthropic({
  apiKey: ANTHROPIC_API_KEY,
});

// RSS FEEDS TO FETCH FROM
const RSS_FEEDS = [
  { url: 'http://feeds.bbci.co.uk/news/rss.xml', name: 'BBC World', category: 'রাজনীতি' },
  { url: 'https://feeds.reuters.com/reuters/topNews', name: 'Reuters', category: 'আন্তর্জাতিক' },
  { url: 'https://www.ndtv.com/rss/india.xml', name: 'NDTV', category: 'ভারত' },
  { url: 'https://www.aljazeera.com/xml/feeds/all.xml', name: 'Al Jazeera', category: 'বিশ্ব' },
  { url: 'https://feeds.bbci.co.uk/news/technology/rss.xml', name: 'BBC Tech', category: 'প্রযুক্তি' },
];

// SIMPLE IN-MEMORY STORAGE (NO DATABASE)
let articles = [];
let lastFetchTime = null;

// ================================================================
// MIDDLEWARE
// ================================================================

app.use(cors());
app.use(express.json());

// ================================================================
// HEALTH CHECK ENDPOINT
// ================================================================

app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'TRP News Backend is running!' });
});

// ================================================================
// GET ALL ARTICLES
// ================================================================

app.get('/api/articles', (req, res) => {
  try {
    console.log(`[API] GET /api/articles - Returning ${articles.length} articles`);
    res.json({
      success: true,
      articles: articles,
      count: articles.length,
      lastFetch: lastFetchTime,
    });
  } catch (error) {
    console.error('[ERROR] GET /api/articles:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch articles' });
  }
});

// ================================================================
// TRANSLATE TEXT TO BENGALI
// ================================================================

async function translateToBengali(englishText) {
  try {
    console.log(`[TRANSLATE] Translating: ${englishText.substring(0, 50)}...`);

    const message = await anthropic.messages.create({
      model: 'claude-3-5-haiku-20241022',
      max_tokens: 500,
      messages: [
        {
          role: 'user',
          content: `Translate this to Bengali. Return ONLY the Bengali translation, nothing else:\n\n${englishText}`,
        },
      ],
    });

    const bengaliText = message.content[0].type === 'text' ? message.content[0].text : englishText;
    console.log(`[TRANSLATE] Success: ${bengaliText.substring(0, 30)}...`);
    return bengaliText;
  } catch (error) {
    console.error('[TRANSLATE ERROR]:', error.message);
    return englishText; // Fallback to original
  }
}

// ================================================================
// PARSE RSS FEED
// ================================================================

async function parseRSSFeed(feedUrl, feedName, category) {
  try {
    console.log(`[RSS] Fetching: ${feedName} from ${feedUrl}`);

    const response = await axios.get(feedUrl, { timeout: 5000 });
    const xmlData = response.data;

    // Simple regex parsing (instead of complex XML library)
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    const titleRegex = /<title>([\s\S]*?)<\/title>/;
    const descriptionRegex = /<description>([\s\S]*?)<\/description>/;
    const linkRegex = /<link>([\s\S]*?)<\/link>/;

    const items = [];
    let match;

    while ((match = itemRegex.exec(xmlData)) !== null) {
      const item = match[1];
      const title = titleRegex.exec(item)?.[1]?.replace(/<[^>]*>/g, '').trim() || 'No title';
      const description = descriptionRegex.exec(item)?.[1]?.replace(/<[^>]*>/g, '').trim() || 'No description';
      const link = linkRegex.exec(item)?.[1]?.trim() || '';

      if (title && title !== 'No title') {
        items.push({
          englishTitle: title.substring(0, 200),
          englishSummary: description.substring(0, 500),
          sourceUrl: link,
          sourceName: feedName,
          category: category,
          fetchedAt: new Date(),
        });
      }

      if (items.length >= 3) break; // Only get 3 items per feed
    }

    console.log(`[RSS] Got ${items.length} items from ${feedName}`);
    return items;
  } catch (error) {
    console.error(`[RSS ERROR] Failed to fetch ${feedName}:`, error.message);
    return [];
  }
}

// ================================================================
// FETCH & TRANSLATE ALL RSS FEEDS
// ================================================================

async function fetchAndTranslateRSS() {
  try {
    console.log('\n[FETCH] Starting RSS fetch cycle...');
    lastFetchTime = new Date();

    const allArticles = [];

    // Fetch from all RSS feeds
    for (const feed of RSS_FEEDS) {
      const feedArticles = await parseRSSFeed(feed.url, feed.name, feed.category);

      // Translate each article to Bengali
      for (const article of feedArticles) {
        try {
          const bengaliTitle = await translateToBengali(article.englishTitle);
          const bengaliSummary = await translateToBengali(article.englishSummary);

          allArticles.push({
            id: Math.random().toString(36).substring(7),
            englishTitle: article.englishTitle,
            bengaliTitle: bengaliTitle,
            englishSummary: article.englishSummary,
            bengaliSummary: bengaliSummary,
            category: article.category,
            sourceName: article.sourceName,
            sourceUrl: article.sourceUrl,
            createdAt: new Date(),
            status: 'approved',
          });

          // Small delay to avoid rate limiting
          await new Promise((resolve) => setTimeout(resolve, 500));
        } catch (error) {
          console.error('[TRANSLATE ERROR]:', error.message);
        }
      }
    }

    articles = allArticles;
    console.log(`[FETCH] Complete! Got ${articles.length} translated articles`);
    console.log(`[FETCH] Next fetch at: ${new Date(Date.now() + 24 * 60 * 60 * 1000)}`);
  } catch (error) {
    console.error('[FETCH ERROR]:', error);
  }
}

// ================================================================
// MANUAL FETCH ENDPOINT (for testing)
// ================================================================

app.post('/api/fetch', async (req, res) => {
  try {
    console.log('[API] POST /api/fetch - Manual fetch triggered');
    await fetchAndTranslateRSS();
    res.json({ success: true, message: 'Fetch complete', articles: articles.length });
  } catch (error) {
    console.error('[ERROR] POST /api/fetch:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ================================================================
// STARTUP
// ================================================================

app.listen(PORT, () => {
  console.log(`\n${'='.repeat(60)}`);
  console.log('TRP NEWS BACKEND - SIMPLE VERSION');
  console.log(`${'='.repeat(60)}`);
  console.log(`✓ Server running on port ${PORT}`);
  console.log(`✓ API: http://localhost:${PORT}/api/articles`);
  console.log(`✓ Health: http://localhost:${PORT}/health`);
  console.log(`✓ Manual fetch: POST http://localhost:${PORT}/api/fetch`);
  console.log(`${'='.repeat(60)}\n`);

  // Fetch RSS on startup
  console.log('Fetching RSS feeds on startup...');
  fetchAndTranslateRSS();

  // Fetch every 24 hours
  setInterval(fetchAndTranslateRSS, 24 * 60 * 60 * 1000);
});

// ================================================================
// ERROR HANDLING
// ================================================================

process.on('unhandledRejection', (error) => {
  console.error('[UNHANDLED ERROR]:', error);
});

module.exports = app;
