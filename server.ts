import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const VOICE_INTENT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    intent: {
      type: Type.STRING,
      description:
        'One of: START_LIST, ADD_TO_CART, CHECK_STOCK, SALES_SUMMARY, UPDATE_PRICE, ADD_STOCK, GENERAL_INFO',
    },
    stockQueryType: {
      type: Type.STRING,
      description:
        'When intent is CHECK_STOCK: one of available, sold_today, out_of_stock, low_stock, summary',
    },
    isNewItemRequest: {
      type: Type.BOOLEAN,
      description:
        'True if user asks to add a brand-new product not in Store Inventory (even if fields like price/qty are missing)',
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          itemId: { type: Type.STRING },
          itemName: { type: Type.STRING },
          unit: { type: Type.STRING },
          estimatedPrice: { type: Type.NUMBER },
          costPrice: { type: Type.NUMBER },
          reorderAt: { type: Type.NUMBER },
          quantity: { type: Type.NUMBER },
          newPrice: { type: Type.NUMBER },
          priceDelta: {
            type: Type.NUMBER,
            description:
              'Relative price change per unit (positive for increase like +5, negative for decrease like -3) when speaker says rate went up/down instead of exact newPrice',
          },
        },
        required: ['itemId'],
      },
    },
    replyTitle: { type: Type.STRING },
    replyText: { type: Type.STRING },
  },
  required: ['intent', 'replyTitle', 'replyText'],
};

interface ServerInventoryItem {
  id: string;
  kannadaName: string;
  englishName: string;
  unit: string;
  sellingPrice: number;
  stock: number;
  reorderAt?: number;
  openingStock?: number;
  receivedToday?: number;
  soldToday?: number;
  soldInPeriod?: number;
  trackingDays?: number;
  aliases?: string[];
}

function buildPromptContext(
  transcript: string,
  language: string | undefined,
  inventory: unknown,
  salesSummary: Record<string, unknown> | undefined,
  mode: string | undefined
) {
  const inventoryContext = Array.isArray(inventory)
    ? (inventory as ServerInventoryItem[])
        .map(
          (item) =>
            `${item.id} | ${item.kannadaName} (${item.englishName}) | unit: ${item.unit} | ₹${item.sellingPrice}/${item.unit} | stock: ${item.stock} ${item.unit}${
              typeof item.reorderAt === 'number' ? ` | limit: ${item.reorderAt}` : ''
            }${typeof item.soldToday === 'number' ? ` | soldToday: ${item.soldToday}` : ''}${
              typeof item.soldInPeriod === 'number'
                ? ` | sold: ${item.soldInPeriod} ${item.unit} in ${item.trackingDays || 7}d`
                : ''
            }${Array.isArray(item.aliases) ? ` | aliases: ${item.aliases.join(', ')}` : ''}`
        )
        .join('\n')
    : '';

  const salesContext = salesSummary
    ? `Today's Sales: ₹${salesSummary.todaySales}, Bills: ${salesSummary.todayBills}, Profit: ₹${salesSummary.todayProfit}, Cash: ₹${salesSummary.cashTotal}, UPI: ₹${salesSummary.upiTotal}, Khata: ₹${salesSummary.khataTotal}`
    : '';

  return `Active Screen Mode: ${
    mode === 'stock'
      ? 'STOCK_MANAGEMENT (Add Stock / Update Rates / Check Balance)'
      : mode === 'assistant'
      ? 'ASSISTANT (Customer Billing, Start List, Stock Inquiries, OR Direct Stock Addition)'
      : 'BILLING (Customer Bill)'
  }
User voice command (preferred language: ${language || 'Kannada + English'}): "${transcript}"

Store Inventory (use ONLY exact "id" values from the first column below):
${inventoryContext}

Sales Snapshot:
${salesContext}`;
}

function normalizeParsedItems(
  rawParsed: {
    intent?: string;
    stockQueryType?: string;
    isNewItemRequest?: boolean;
    items?: {
      itemId?: string;
      itemName?: string;
      unit?: string;
      estimatedPrice?: number;
      costPrice?: number;
      reorderAt?: number;
      quantity?: number;
      newPrice?: number;
      priceDelta?: number;
    }[];
    replyTitle?: string;
    replyText?: string;
  },
  inventory: unknown
) {
  if (!Array.isArray(inventory) || !Array.isArray(rawParsed.items)) {
    return rawParsed;
  }
  const invList = inventory as ServerInventoryItem[];
  const normalized: {
    itemId: string;
    itemName?: string;
    unit?: 'kg' | 'pkt' | 'ltr';
    estimatedPrice?: number;
    costPrice?: number;
    reorderAt?: number;
    quantity?: number;
    newPrice?: number;
    priceDelta?: number;
  }[] = [];

  for (const entry of rawParsed.items) {
    const rawId = (entry.itemId || '').trim().toLowerCase();
    const rawName = (entry.itemName || '').trim().toLowerCase();
    const lookup = rawName || rawId;
    if (!rawId && !rawName) continue;

    const exact = rawId ? invList.find((i) => i.id.toLowerCase() === rawId) : undefined;
    const fuzzy =
      exact ||
      invList.find(
        (i) =>
          i.englishName.toLowerCase().includes(lookup) ||
          lookup.includes(i.englishName.toLowerCase().split(' ')[0]) ||
          i.kannadaName.toLowerCase().includes(lookup) ||
          (Array.isArray(i.aliases) &&
            i.aliases.some(
              (a) => lookup.includes(a.toLowerCase()) || a.toLowerCase().includes(lookup)
            ))
      );

    const qty = typeof entry.quantity === 'number' && entry.quantity > 0 ? entry.quantity : 1;
    const hasNewPrice = typeof entry.newPrice === 'number' && entry.newPrice > 0;
    const hasPriceDelta = typeof entry.priceDelta === 'number' && entry.priceDelta !== 0;

    if (fuzzy) {
      const existing = normalized.find((n) => n.itemId === fuzzy.id);
      if (existing) {
        if (typeof existing.quantity === 'number' && rawParsed.intent !== 'UPDATE_PRICE') {
          existing.quantity = Math.round((existing.quantity + qty) * 100) / 100;
        }
        if (hasNewPrice) existing.newPrice = entry.newPrice;
        if (hasPriceDelta) existing.priceDelta = entry.priceDelta;
      } else {
        normalized.push({
          itemId: fuzzy.id,
          quantity: qty,
          ...(hasNewPrice ? { newPrice: entry.newPrice } : {}),
          ...(hasPriceDelta ? { priceDelta: entry.priceDelta } : {}),
        });
      }
    } else {
      const derivedName =
        entry.itemName && entry.itemName.trim().length >= 2
          ? entry.itemName.trim()
          : rawId && rawId !== 'custom' && rawId.length >= 2
          ? rawId.replace(/^custom-/, '').replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase())
          : '';
      if (derivedName.length >= 2) {
        // Preserve custom grocery item not yet in inventory so 10+ spoken items or new-stock items are NEVER dropped
        const slug = derivedName
          .toLowerCase()
          .replace(/[^a-z0-9\u0900-\u0D7F]+/g, '-')
          .replace(/^-|-$/g, '');
        const customId = `custom-${slug || Date.now()}`;
        const rawU = (entry.unit || '').toLowerCase();
        const unit: 'kg' | 'pkt' | 'ltr' =
          rawU.includes('ltr') || rawU.includes('lit') || rawU.includes('ಲೀಟರ್')
            ? 'ltr'
            : rawU.includes('kg') || rawU.includes('kilo') || rawU.includes('ಕೆಜಿ')
            ? 'kg'
            : 'pkt';
        const existing = normalized.find((n) => n.itemId === customId);
        if (existing && typeof existing.quantity === 'number') {
          existing.quantity = Math.round((existing.quantity + qty) * 100) / 100;
        } else {
          normalized.push({
            itemId: customId,
            itemName: derivedName,
            unit,
            ...(hasNewPrice
              ? { newPrice: entry.newPrice, estimatedPrice: entry.newPrice }
              : typeof entry.estimatedPrice === 'number' && entry.estimatedPrice > 0
              ? { estimatedPrice: entry.estimatedPrice }
              : {}),
            ...(typeof entry.costPrice === 'number' && entry.costPrice > 0
              ? { costPrice: entry.costPrice }
              : {}),
            ...(typeof entry.reorderAt === 'number' && entry.reorderAt >= 0
              ? { reorderAt: entry.reorderAt }
              : {}),
            ...(hasPriceDelta ? { priceDelta: entry.priceDelta } : {}),
            quantity: qty,
          });
        }
      }
    }
  }

  return {
    ...rawParsed,
    items: normalized,
  };
}

async function parseIntentWithGemini(
  ai: GoogleGenAI,
  transcript: string,
  language: string | undefined,
  inventory: unknown,
  salesSummary: Record<string, unknown> | undefined,
  mode?: string
) {
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: buildPromptContext(transcript, language, inventory, salesSummary, mode),
    config: {
      systemInstruction: `You are Voice Kirana, a multilingual POS billing & store management assistant for an Indian grocery store ("My Grocery Store"). Understand Kannada, Telugu, Tamil, Malayalam, Hindi, Marathi, English, and mixed-language speech cleanly.
CRITICAL RULES:
0) START CUSTOMER ITEM LIST (START_LIST): If the user speaks ONLY a list-activation command with NO grocery items (e.g. "List Madu", "ಲಿಷ್ಟ್ ಮಾಡು", "ಲಿಸ್ಟ್ ಮಾಡಿ", "లిస్ట్ చేయి", "லிஸ்ட் பண்ணு", "ലിസ്റ്റ് ചെയ്യൂ", "लिस्ट बनाओ", "Start list"), set intent="START_LIST" with items=[].
1) STOCK QUESTIONS (CHECK_STOCK) — CHECK THESE FIRST:
   - "Which items/products are out of stock?" -> intent="CHECK_STOCK", stockQueryType="out_of_stock".
   - "Which items/products are low in stock?" / "What should I restock?" / "Stock alert" / "ಯಾವ ವಸ್ತುಗಳನ್ನು ಮತ್ತೆ ತರಬೇಕು?" / "ఏ వస్తువులు మళ్లీ తెప్పించాలి?" -> intent="CHECK_STOCK", stockQueryType="low_stock".
   - "How much [item] sold today?" / "Indu akki eshtu marata agide?" / "Aaj chawal kitna bika?" -> intent="CHECK_STOCK", stockQueryType="sold_today", items=[{itemId}].
   - "How much [item] stock is available / left / remaining?" -> intent="CHECK_STOCK", stockQueryType="available", items=[{itemId}].
   - "How much stock is remaining?" (no item) -> intent="CHECK_STOCK", stockQueryType="summary".
2) ACTIVE SCREEN MODE & STOCK ADDITION (ADD_STOCK): If Active Screen Mode is STOCK_MANAGEMENT and the speaker dictates items with quantities (e.g. "25 kg rice", "20 kilos of ragi", "12 packet oil"), OR in any mode says stock words or restock/add verbs ("stock", "restock", "add to stock", "godown", "Add 20 kg sugar", "ಸ್ಟಾಕ್", "ಸೇರಿಸು", "ದಾಸ್ತಾನು", "स्टॉक", "जोड़ो", "స్టాక్", "జోడించు", "వేయి", "இருப்பு", "ஸ்டாக்", "சேர்", "സ്റ്റോക്ക്", "ചേർക്കൂ"), set intent="ADD_STOCK".
   - If the product is NOT in Store Inventory, set itemId="custom", fill itemName, unit ("kg"|"pkt"|"ltr"), quantity, plus costPrice, newPrice (if mentioned), reorderAt (if mentioned), and set isNewItemRequest=true.
3) VOICE BILLING LISTS (ADD_TO_CART): In BILLING/ASSISTANT mode (without stock nouns), extract EVERY SINGLE item mentioned before or after list-completion phrases in ANY language:
   - Kannada: ಲಿಸ್ಟ್ ಮಾಡಿ, ಪಟ್ಟಿ ಮಾಡಿ, ಲಿಸ್ಟ್ ಮಾಡು, list madu, rice add madi, sugar list ge haaku
   - Telugu: లిస్ట్ చేయి, జాబితా చేయి, list cheyyi
   - Tamil: லிஸ்ட் பண்ணு, பட்டியல் போடு, list pannu
   - Malayalam: ലിസ്റ്റ് ചെയ്യൂ, പട്ടിക തയ്യാറാക്കൂ, list cheyyoo
   - Hindi: लिस्ट बनाओ, सूची बनाओ, लिस्ट करो, list banao
   - English: Make a list, Add to list, Create list, Done listing, Add items
   NEVER stop after 2-3 items — return ALL spoken products with quantities & units.
4) DAILY/WEEKLY RATE UPDATES (UPDATE_PRICE): When the shopkeeper specifies ONLY prices or rates without stock quantity, set intent="UPDATE_PRICE" with newPrice OR priceDelta (+N / -N).
5) SALES REPORTS (SALES_SUMMARY): Only for overall shop sales/profit/bills queries (NOT item-specific sold today).
6) Reply concisely in ${language || 'Kannada + English'}.`,
      responseMimeType: 'application/json',
      responseSchema: VOICE_INTENT_SCHEMA,
    },
  });

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw);
  return normalizeParsedItems(parsed, inventory);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.post('/api/voice/parse', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        error: 'GEMINI_API_KEY_NOT_CONFIGURED',
        message: 'Gemini API key is not configured on the server.',
      });
    }

    const { transcript, language, inventory, salesSummary, mode } = req.body ?? {};
    if (!transcript || typeof transcript !== 'string') {
      return res.status(400).json({
        error: 'INVALID_REQUEST',
        message: 'Transcript string is required.',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const parsed = await parseIntentWithGemini(
        ai,
        transcript,
        language,
        inventory,
        salesSummary,
        typeof mode === 'string' ? mode : undefined
      );
      return res.json(parsed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown Gemini API error';
      console.error('Gemini voice parse error:', msg);
      return res.status(502).json({
        error: 'GEMINI_UPSTREAM_ERROR',
        message: msg,
      });
    }
  });

  app.post('/api/voice/audio', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        error: 'GEMINI_API_KEY_NOT_CONFIGURED',
        message: 'Gemini API key is not configured on the server.',
      });
    }

    const { audioBase64, mimeType, language, inventory, salesSummary, mode } = req.body ?? {};
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return res.status(400).json({
        error: 'INVALID_REQUEST',
        message: 'audioBase64 string is required.',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const cleanMime = typeof mimeType === 'string' && mimeType.includes('audio/')
        ? mimeType.split(';')[0]
        : 'audio/webm';

      const transcriptionResponse = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: audioBase64,
              },
            },
            {
              text: `Transcribe this Indian grocery shopkeeper voice command verbatim from start to finish without omitting ANY item or quantity. Language hint: ${
                language || 'kn-IN'
              }. The speaker may dictate multiple items in Kannada, Telugu, Tamil, Malayalam, Hindi, English, Roman transliteration, or mixed-language (e.g. "2 kilo rice 1 packet oil list madu", "2 kg rice 1 kg sugar list cheyyi", "2 kilo arisi 1 pkt ennai list pannu", "2 kilo ari 1 kg panchasara list cheyyoo", "2 kilo chawal 1 kilo cheeni list banao"). If the recording contains ONLY silence, background shop noise, static, or unintelligible sounds without clear spoken words, output exactly [INAUDIBLE] and do not guess any product names. Output ONLY the full transcribed spoken text, with no commentary.`,
            },
          ],
        },
      });

      const rawTranscript = (transcriptionResponse.text ?? '').trim();
      const cleanedTranscript = rawTranscript
        .replace(
          /(?:\b(?:ok(?:ay)?\s+)?(?:add\s+to\s+(?:the\s+)?list|create\s+(?:a\s+)?list|make\s+(?:a\s*)?list|done\s*listing|add\s+(?:these\s+|all\s+)?items?|list\s*(?:items?|it|now|m[ae]?[ae]?d[ui]|chey[iy]?[iy]?(?:andi)?|pannu(?:nga)?|cheyy?(?:oo|uu|u)?|bana[o]?|banaiye|kar[o]?|ge\s*h[ae]?ak[ui]|lo\s*(?:veyi|pettu)|la\s*podu|il\s*(?:ser|cherkk(?:oo|uu|u)?)|mein\s*(?:daalo|jodo))|patti\s*(?:m[ae]?[ae]?d[ui]|ge\s*h[ae]?ak[ui])|jabith?a\s*chey[iy]?[iy]?(?:andi)?|pattiyal\s*podu(?:nga)?|pattika\s*(?:thayyarakk(?:oo|uu|u)|tayyarakk(?:oo|uu|u))|suchi\s*bana[o]?|soochi\s*bana[o]?|bill\s*m[ae]?[ae]?d[ui]|add\s*(?:m[ae]?[ae]?d[ui]|chey[iy]?[iy]?(?:andi)?|pannu(?:nga)?|cheyy?(?:oo|uu|u)?|kar[o]?)|list)\b|ಲಿಸ್ಟ್(?:\s*ಮಾಡಿ|\s*ಮಾಡು|\s*ಗೆ\s*ಹಾಕು|\s*ಗೆ\s*ಸೇರಿಸಿ)?|ಪಟ್ಟಿ(?:\s*ಮಾಡಿ|\s*ಮಾಡು|ಗೆ\s*ಹಾಕು)?|ಲಿ?ಸ್ಟ್\s*ಚೇಯಿ|లిస్ట్(?:\s*చేయి|\s*చేయ్|\s*చేయండి|\s*లో\s*(?:వేయి|పెట్టు))?|జాబితా(?:\s*చేయి|\s*చేయండి)?|லிஸ்ட்(?:\s*பண்ணு|\s*பண்ணுங்க|\s*போடு)?|பட்டியல்(?:\s*போடு|\s*போடுங்க|\s*செய்)?|ലിസ്റ്റ്(?:\s*ചെയ്യൂ|\s*ചെയ്യുക|\s*ചെയ്)?|പട്ടിക(?:\s*തയ്യാറാക്കൂ|\s*ഉണ്ടാക്കൂ)?|लिस्ट(?:\s*(?:बनाओ|बनाइए|करो|कीजिए|में\s*(?:डालो|जोड़ो)))?|सूची(?:\s*(?:बनाओ|बनाइए|करो))?)\s*[.!?।]*$/gi,
          ''
        )
        .trim();

      const isNoiseOrInaudible =
        !rawTranscript ||
        /^(?:\[?\s*(?:inaudible|noise|silence|music|background\s*noise|static|unintelligible|unclear)\s*\]?|\(\s*(?:inaudible|noise|silence|music|background\s*noise|static|unintelligible|unclear)\s*\)|[\s.,!?;:\-…]*)$/i.test(
          rawTranscript
        );

      if (isNoiseOrInaudible) {
        return res.status(422).json({
          error: 'EMPTY_TRANSCRIPTION',
          message: 'Could not hear clear speech over background noise. Please repeat clearly.',
        });
      }

      const parsed = await parseIntentWithGemini(
        ai,
        cleanedTranscript || rawTranscript,
        language,
        inventory,
        salesSummary,
        typeof mode === 'string' ? mode : undefined
      );

      return res.json({
        transcript: cleanedTranscript || rawTranscript,
        ...parsed,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown Gemini Audio API error';
      console.error('Gemini voice audio error:', msg);
      return res.status(502).json({
        error: 'GEMINI_UPSTREAM_ERROR',
        message: msg,
      });
    }
  });

  app.get('/api/voice/tts/status', (_req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const hasGemini = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
    return res.json({
      available: true,
      model: hasGemini ? 'gemini-3.8-flash-lite-tts' : 'cloud-regional-tts',
    });
  });

  const ttsCache = new Map<string, { audioBase64: string; mimeType: string }>();
  const TTS_LANG_NAMES: Record<string, string> = {
    'kn-in': 'Kannada',
    'te-in': 'Telugu',
    'ta-in': 'Tamil',
    'ml-in': 'Malayalam',
    'hi-in': 'Hindi',
    'mr-in': 'Marathi',
    'en-in': 'Indian English',
  };
  const TTS_SHORT_CODES: Record<string, string> = {
    'kn-in': 'kn',
    'te-in': 'te',
    'ta-in': 'ta',
    'ml-in': 'ml',
    'hi-in': 'hi',
    'mr-in': 'mr',
    'en-in': 'en',
  };

  function splitTextForTtsChunks(text: string, maxLen = 175): string[] {
    const sentences = text
      .split(/(?<=[.!?।])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const chunks: string[] = [];
    for (const sentence of sentences) {
      if (sentence.length <= maxLen) {
        chunks.push(sentence);
      } else {
        const words = sentence.split(/\s+/);
        let cur = '';
        for (const w of words) {
          if ((cur + ' ' + w).trim().length > maxLen) {
            if (cur) chunks.push(cur.trim());
            cur = w;
          } else {
            cur = (cur + ' ' + w).trim();
          }
        }
        if (cur) chunks.push(cur.trim());
      }
    }
    return chunks.length > 0 ? chunks : [text.slice(0, maxLen)];
  }

  async function synthesizeRegionalFallbackMp3(
    cleanText: string,
    targetLang: string
  ): Promise<{ audioBase64: string; mimeType: string }> {
    const shortLang = TTS_SHORT_CODES[targetLang.toLowerCase()] || targetLang.split('-')[0] || 'kn';
    const chunks = splitTextForTtsChunks(cleanText, 175);
    const buffers: Buffer[] = [];
    for (const chunk of chunks) {
      const url = `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=${encodeURIComponent(
        shortLang
      )}&q=${encodeURIComponent(chunk)}`;
      const upstream = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        },
      });
      if (!upstream.ok) {
        throw new Error(`Regional TTS HTTP ${upstream.status}`);
      }
      const arr = await upstream.arrayBuffer();
      if (arr.byteLength > 0) {
        buffers.push(Buffer.from(arr));
      }
    }
    if (buffers.length === 0) {
      throw new Error('Empty regional TTS audio');
    }
    return {
      audioBase64: Buffer.concat(buffers).toString('base64'),
      mimeType: 'audio/mpeg',
    };
  }

  app.post('/api/voice/tts', async (req, res) => {
    const { text, lang } = req.body ?? {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({
        error: 'INVALID_REQUEST',
        message: 'Text string is required for TTS synthesis.',
      });
    }

    const cleanText = text.trim().slice(0, 1400);
    const targetLang = typeof lang === 'string' && lang.trim() ? lang.trim() : 'kn-IN';
    const langLabel = TTS_LANG_NAMES[targetLang.toLowerCase()] || targetLang;
    const cacheKey = `${targetLang.toLowerCase()}::${cleanText}`;

    const cached = ttsCache.get(cacheKey);
    if (cached) {
      return res.json({
        ...cached,
        voiceName: `Cloud ${langLabel} Native`,
        cached: true,
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style: `Speak clearly, warmly, and naturally in ${langLabel} (${targetLang}) as an Indian grocery store assistant`,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
            },
          },
        });

        const audioPart = response.candidates?.[0]?.content?.parts?.find((p) =>
          Boolean(p.inlineData?.data)
        );
        const base64Audio = audioPart?.inlineData?.data;
        const mimeType = audioPart?.inlineData?.mimeType || 'audio/wav';

        if (base64Audio) {
          if (ttsCache.size >= 100) {
            const oldestKey = ttsCache.keys().next().value;
            if (oldestKey) ttsCache.delete(oldestKey);
          }
          ttsCache.set(cacheKey, { audioBase64: base64Audio, mimeType });
          return res.json({
            audioBase64: base64Audio,
            mimeType,
            voiceName: `Cloud ${langLabel} Neural`,
            cached: false,
          });
        }
      } catch (err) {
        console.warn(
          'Gemini TTS fallback to regional synthesizer:',
          err instanceof Error ? err.message : err
        );
      }
    }

    try {
      const fallbackAudio = await synthesizeRegionalFallbackMp3(cleanText, targetLang);
      if (ttsCache.size >= 100) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, fallbackAudio);
      return res.json({
        ...fallbackAudio,
        voiceName: `Cloud ${langLabel} Native`,
        cached: false,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown TTS error';
      console.error('TTS synthesis error:', msg);
      return res.status(502).json({
        error: 'TTS_UPSTREAM_ERROR',
        message: msg,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Voice Kirana server running at http://localhost:${PORT}`);
  });
}

startServer();
