import { AppLanguage } from '../types';

export interface LangTriggerConfig {
  lang: AppLanguage;
  nativePhrases: string[];
  romanPhrases: string[];
  displayHint: string;
  buttonLabel: string;
}

export const LIST_TRIGGERS_BY_LANG: Record<AppLanguage, LangTriggerConfig> = {
  kn: {
    lang: 'kn',
    nativePhrases: [
      'ಲಿಸ್ಟ್ ಸ್ಟಾರ್ಟ್ ಮಾಡು',
      'ಪಟ್ಟಿ ಶುರು ಮಾಡು',
      'ಕಸ್ಟಮರ್ ಐಟಮ್ಸ್ ಲಿಸ್ಟ್ ಮಾಡು',
      'ಐಟಂಗಳ ಪಟ್ಟಿ ಮಾಡಿ',
      'ಐಟಂಗಳ ಲಿಸ್ಟ್ ಮಾಡಿ',
      'ಲಿಸ್ಟ್ ಗೆ ಸೇರಿಸಿ',
      'ಲಿಸ್ಟ್‌ಗೆ ಸೇರಿಸಿ',
      'ಲಿಸ್ಟ್ ಗೆ ಹಾಕು',
      'ಲಿಸ್ಟ್‌ಗೆ ಹಾಕು',
      'ಲಿಸ್ಟ್ ಗೆ ಹಾಕಿ',
      'ಪಟ್ಟಿಗೆ ಸೇರಿಸಿ',
      'ಪಟ್ಟಿಗೆ ಹಾಕು',
      'ಲಿಸ್ಟ್ ಮಾಡಿ',
      'ಲಿಸ್ಟ್ ಮಾಡು',
      'ಲಿಷ್ಟ್ ಮಾಡಿ',
      'ಲಿಷ್ಟ್ ಮಾಡು',
      'ಪಟ್ಟಿ ಮಾಡಿ',
      'ಪಟ್ಟಿ ಮಾಡು',
      'ಬಿಲ್ ಮಾಡಿ',
      'ಬಿಲ್ ಮಾಡು',
      'ಆಡ್ ಮಾಡಿ',
      'ಆಡ್ ಮಾಡು',
      'ಲಿಸ್ಟ್',
      'ಲಿಷ್ಟ್',
      'ಪಟ್ಟಿ',
    ],
    romanPhrases: [
      'customer items list madu',
      'customer items list maadu',
      'items list madu',
      'items list maadu',
      'list start madu',
      'list ge haaku',
      'list ge haku',
      'listge haaku',
      'list ge serisi',
      'patti ge haaku',
      'patti ge haku',
      'list madu',
      'list madi',
      'list maadu',
      'list maadi',
      'patti madu',
      'patti madi',
      'patti maadu',
      'patti maadi',
      'bill madu',
      'bill madi',
      'add madu',
      'add madi',
    ],
    displayHint: '"ಲಿಸ್ಟ್ ಮಾಡಿ / List madu"',
    buttonLabel: 'ಪಟ್ಟಿ ಮಾಡಿ (List Madu)',
  },
  te: {
    lang: 'te',
    nativePhrases: [
      'వస్తువుల జాబితా చెప్పు',
      'వస్తువుల జాబితా చేయి',
      'లిస్ట్ స్టార్ట్ చేయి',
      'లిస్ట్ ప్రారంభించు',
      'జాబితా తయారు చేయి',
      'జాబితా చేయండి',
      'జాబితా చేయి',
      'లిస్ట్ లో వేయి',
      'లిస్ట్ లో పెట్టు',
      'లిస్ట్ చేయండి',
      'లిస్ట్ చేయి',
      'లిస్ట్ చేయ్',
      'యాడ్ చేయండి',
      'యాడ్ చేయి',
      'జాబితా',
      'లిస్ట్',
      'లెస్ట్',
    ],
    romanPhrases: [
      'vasthuvula jabitha cheppu',
      'list start cheyyi',
      'list start cheyi',
      'list lo add cheyi',
      'list lo add cheyyi',
      'list lo veyi',
      'list lo pettu',
      'jabitha cheyandi',
      'jabitha cheyyi',
      'jabitha cheyi',
      'jabita cheyyi',
      'jabita cheyi',
      'list cheyandi',
      'list cheyyi',
      'list cheyi',
      'add cheyandi',
      'add cheyyi',
      'add cheyi',
    ],
    displayHint: '"లిస్ట్ చేయి / List cheyyi"',
    buttonLabel: 'లిస్ట్ చేయండి (List Cheyyi)',
  },
  ta: {
    lang: 'ta',
    nativePhrases: [
      'பொருட்களின் பட்டியலை தொடங்கு',
      'பொருட்களின் பட்டியல் போடு',
      'லிஸ்ட் ஆரம்பி',
      'லிஸ்ட் ஸ்டார்ட் பண்ணு',
      'பட்டியல் போடுங்க',
      'பட்டியல் போடு',
      'பட்டியல் செய்',
      'லிஸ்ட் பண்ணுங்க',
      'லிஸ்ட் பண்ணு',
      'லிஸ்ட் போடுங்க',
      'லிஸ்ட் போடு',
      'லிஸ்டில் சேர்',
      'ஆட் பண்ணுங்க',
      'ஆட் பண்ணு',
      'பட்டியல்',
      'லிஸ்ட்',
    ],
    romanPhrases: [
      'list aarambi',
      'list start pannu',
      'list la add pannu',
      'pattiyal podunga',
      'pattiyal podu',
      'list pannunga',
      'list pannu',
      'list la podu',
      'list il ser',
      'add pannunga',
      'add pannu',
    ],
    displayHint: '"லிஸ்ட் பண்ணு / List pannu"',
    buttonLabel: 'பட்டியல் போடு (List Pannu)',
  },
  ml: {
    lang: 'ml',
    nativePhrases: [
      'സാധനങ്ങളുടെ പട്ടിക തുടങ്ങൂ',
      'സാധനങ്ങളുടെ പട്ടിക തയ്യാറാക്കൂ',
      'ലിസ്റ്റ് തുടങ്ങൂ',
      'ലിസ്റ്റ് സ്റ്റാർട്ട് ചെയ്യൂ',
      'പട്ടിക തയ്യാറാക്കൂ',
      'പട്ടിക തയ്യാറാക്കുക',
      'പട്ടിക ഉണ്ടാക്കൂ',
      'ലിസ്റ്റിലേക്ക് ചേർക്കൂ',
      'ലിസ്റ്റിൽ ചേർക്കൂ',
      'ലിസ്റ്റ് ചെയ്യൂ',
      'ലിസ്റ്റ് ചെയ്യുക',
      'ലിസ്റ്റ് ചെയ്',
      'ആഡ് ചെയ്യൂ',
      'പട്ടിക',
      'ലിസ്റ്റ്',
    ],
    romanPhrases: [
      'list thudangoo',
      'list start cheyyoo',
      'pattika thayyarakkoo',
      'pattika thayyarakku',
      'pattika tayyarakkoo',
      'pattika tayyarakku',
      'list il cherkkoo',
      'list il cherkku',
      'list cheyyoo',
      'list cheyyu',
      'list chey',
      'add cheyyoo',
      'add cheyyu',
    ],
    displayHint: '"ലിസ്റ്റ് ചെയ്യൂ / List cheyyoo"',
    buttonLabel: 'ലിസ്റ്റ് ചെയ്യൂ (List Cheyyoo)',
  },
  hi: {
    lang: 'hi',
    nativePhrases: [
      'सामान की लिस्ट बनाओ',
      'लिस्ट शुरू करो',
      'लिस्ट स्टार्ट करो',
      'आइटम लिखो',
      'लिस्ट में जोड़ो',
      'लिस्ट में डालो',
      'सूची बनाइए',
      'सूची बनाओ',
      'सूची करो',
      'लिस्ट बनाइए',
      'लिस्ट बनाओ',
      'लिस्ट बनाना',
      'लिस्ट कीजिए',
      'लिस्ट करो',
      'लिस्ट आइटम',
      'ऐड करो',
      'लिस्ट',
      'सूची',
    ],
    romanPhrases: [
      'saman ki list banao',
      'list shuru karo',
      'list start karo',
      'item likho',
      'list mein daalo',
      'list mein dalo',
      'list mein jodo',
      'suchi banao',
      'soochi banao',
      'list banaiye',
      'list banao',
      'list karo',
      'add karo',
    ],
    displayHint: '"लिस्ट बनाओ / List banao"',
    buttonLabel: 'लिस्ट बनाओ (List Banao)',
  },
  mr: {
    lang: 'mr',
    nativePhrases: [
      'यादी सुरू करा',
      'यादी बनवा',
      'यादी करा',
      'यादीत टाका',
      'लिस्ट बनवा',
      'लिस्ट करा',
      'लिस्ट',
      'यादी',
    ],
    romanPhrases: ['yadi suru kara', 'yadi banva', 'yadi kara', 'list banva', 'list kara'],
    displayHint: '"यादी बनवा / List kara"',
    buttonLabel: 'यादी करा (List Kara)',
  },
  en: {
    lang: 'en',
    nativePhrases: [
      'start customer item listing',
      'start customer item list',
      'start customer list',
      'start item list',
      'list the items',
      'start listing',
      'start list',
      'begin list',
      'add to the list',
      'create a list',
      'make a list',
      'done listing',
      'add these items',
      'add all items',
      'add to list',
      'create list',
      'make list',
      'list items',
      'list item',
      'add items',
      'add item',
      'end list',
      'list now',
      'list it',
      'list',
    ],
    romanPhrases: [],
    displayHint: '"Make a list / Start list"',
    buttonLabel: 'Create List',
  },
};

export function getListTriggerConfig(lang: AppLanguage): LangTriggerConfig {
  return LIST_TRIGGERS_BY_LANG[lang] || LIST_TRIGGERS_BY_LANG.en;
}

interface CompiledPhraseEntry {
  lang: AppLanguage;
  phrase: string;
  isAscii: boolean;
  endRegex: RegExp;
  startRegex: RegExp;
  inlineRegex: RegExp;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildCompiledEntries(): CompiledPhraseEntry[] {
  const entries: { lang: AppLanguage; phrase: string }[] = [];
  for (const cfg of Object.values(LIST_TRIGGERS_BY_LANG)) {
    for (const phrase of [...cfg.nativePhrases, ...cfg.romanPhrases]) {
      entries.push({ lang: cfg.lang, phrase });
    }
  }
  // Longest phrases first so "make a list" matches before "list", "ಪಟ್ಟಿ ಮಾಡಿ" before "ಪಟ್ಟಿ", etc.
  entries.sort((a, b) => b.phrase.length - a.phrase.length);

  const seen = new Set<string>();
  const compiled: CompiledPhraseEntry[] = [];

  for (const { lang, phrase } of entries) {
    const key = phrase.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const isAscii = /^[\x00-\x7F]+$/.test(phrase);
    const flexPattern = escapeRegExp(phrase).replace(/\s+/g, '\\s+');
    const boundaryPrefix = isAscii ? '(?:\\bok(?:ay)?\\s+)?\\b' : '(?:ok(?:ay)?\\s+)?';
    const boundarySuffix = isAscii ? '\\b' : '(?=$|[\\s,.!?।|])';

    compiled.push({
      lang,
      phrase,
      isAscii,
      endRegex: new RegExp(
        `(?:^|[\\s,;।|]+)${boundaryPrefix}${flexPattern}${boundarySuffix}\\s*[.!?।]*$`,
        'i'
      ),
      startRegex: new RegExp(
        `^\\s*${boundaryPrefix}${flexPattern}${boundarySuffix}(?:\\s+(?:of|for|with))?[\\s:,;-]*`,
        'i'
      ),
      inlineRegex: new RegExp(
        `(?:^|[\\s,;।|]+)${boundaryPrefix}${flexPattern}${boundarySuffix}`,
        'gi'
      ),
    });
  }

  return compiled;
}

const COMPILED_TRIGGERS = buildCompiledEntries();

export interface ListTriggerMatch {
  matched: boolean;
  phrase: string;
  lang: AppLanguage | null;
}

/**
 * Checks whether the utterance ends with a list-completion command in ANY of the supported languages
 * (prioritizing the active UI/voice language first when lengths tie).
 */
export function detectTrailingListTrigger(
  text: string,
  preferredLang?: AppLanguage
): ListTriggerMatch {
  const trimmed = text.trim();
  if (!trimmed) return { matched: false, phrase: '', lang: null };

  // Check longer matches first; among equal matches, prefer preferredLang
  const ordered = preferredLang
    ? [
        ...COMPILED_TRIGGERS.filter((c) => c.lang === preferredLang),
        ...COMPILED_TRIGGERS.filter((c) => c.lang !== preferredLang),
      ]
    : COMPILED_TRIGGERS;

  let best: { len: number; entry: CompiledPhraseEntry } | null = null;
  for (const entry of ordered) {
    if (entry.endRegex.test(trimmed)) {
      const m = trimmed.match(entry.endRegex);
      const matchLen = m ? m[0].length : entry.phrase.length;
      if (!best || matchLen > best.len) {
        best = { len: matchLen, entry };
      }
    }
  }

  if (best) {
    return {
      matched: true,
      phrase: best.entry.phrase,
      lang: best.entry.lang,
    };
  }
  return { matched: false, phrase: '', lang: null };
}

export function hasListTriggerPhrase(text: string, preferredLang?: AppLanguage): boolean {
  return detectTrailingListTrigger(text, preferredLang).matched;
}

/**
 * Strips ONLY the trailing list-ending trigger phrase(s) so all dictated items before it stay intact.
 */
export function stripListTriggerPhrase(text: string): string {
  let out = text.trim();
  if (!out) return '';

  // Loop in case speaker stacked two triggers like "add items done listing"
  for (let pass = 0; pass < 2; pass++) {
    let changed = false;
    for (const entry of COMPILED_TRIGGERS) {
      if (entry.endRegex.test(out)) {
        const next = out.replace(entry.endRegex, ' ').replace(/\s+/g, ' ').trim();
        if (next !== out) {
          out = next;
          changed = true;
          break;
        }
      }
    }
    if (!changed) break;
  }

  return out.replace(/^[,;\s]+|[,;\s]+$/g, '').trim();
}

/**
 * Strips leading, trailing, and inline list-trigger phrases (e.g. "Make a list of ...", "Rice add madi, sugar list ge haaku")
 * without removing any product names or quantities.
 */
export function stripAllListTriggerPhrases(text: string): string {
  let out = stripListTriggerPhrase(text);
  if (!out) return '';

  for (const entry of COMPILED_TRIGGERS) {
    if (entry.startRegex.test(out)) {
      out = out.replace(entry.startRegex, ' ').trim();
    }
  }

  for (const entry of COMPILED_TRIGGERS) {
    // Skip bare single word "list" in the middle of a sentence unless preceded/followed by separator,
    // wait: inlineRegex already checks word boundaries, and "list" is never a product name.
    out = out.replace(entry.inlineRegex, ' ');
  }

  return out
    .replace(/\s+/g, ' ')
    .replace(/^[,;\s]+|[,;\s]+$/g, '')
    .trim();
}

/**
 * Returns a match ONLY when the utterance is a pure list-activation command
 * (e.g. "List Madu", "Start list", "లిస్ట్ చేయి", "லிஸ்ட் பண்ணு", "ലിസ്റ്റ് ചെയ്യൂ", "लिस्ट बनाओ")
 * with no grocery products/quantities attached yet.
 */
export function detectPureListStartCommand(
  text: string,
  preferredLang?: AppLanguage
): ListTriggerMatch {
  const trimmed = text.trim();
  if (!trimmed) return { matched: false, phrase: '', lang: null };

  // Never hijack stock/price/sales inquiry questions (e.g. "show low stock list", "list low stock items")
  if (
    /\b(?:low\s*stock|out\s*of\s*stock|stock\s*alert|stock|reorder|restock|sales|profit|price|rate)\b|ಸ್ಟಾಕ್|ದಾಸ್ತಾನು|ಕಡಿಮೆ\s*ಸ್ಟಾಕ್|ಸ್ಟಾಕ್\s*ಅಲರ್ಟ್|స్టాక్|తక్కువ\s*స్టాక్|స్టాక్\s*అలర్ట్|ஸ்டாக்|ஸ்டோக்|இருப்பு|குறைந்த|பட்டியலைச்\s*சொல்|സ്റ്റോക്ക്|കുറഞ്ഞ|स्टॉक|कम\s*स्टॉक/i.test(
      trimmed
    )
  ) {
    return { matched: false, phrase: '', lang: null };
  }

  const ordered = preferredLang
    ? [
        ...COMPILED_TRIGGERS.filter((c) => c.lang === preferredLang),
        ...COMPILED_TRIGGERS.filter((c) => c.lang !== preferredLang),
      ]
    : COMPILED_TRIGGERS;

  const remaining = stripAllListTriggerPhrases(trimmed)
    .replace(/[.,!?;:।|]/g, '')
    .trim();
  if (remaining.length >= 2) {
    return { matched: false, phrase: '', lang: null };
  }

  for (const entry of ordered) {
    if (entry.endRegex.test(trimmed) || entry.startRegex.test(trimmed)) {
      return {
        matched: true,
        phrase: entry.phrase,
        lang: entry.lang,
      };
    }
  }

  return { matched: false, phrase: '', lang: null };
}

