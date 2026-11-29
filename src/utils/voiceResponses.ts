import { AppLanguage } from '../types';
import { getItemDisplayName } from './i18n';

export interface BilingualMessage {
  nativeText: string;
  romanText: string;
}

export function normalizeUtteranceText(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[-.,!?;:।|"'~_–—()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Negative phrases normalized (multi-word first, then single words)
const NO_PHRASES: string[] = [
  // Kannada
  'ಸೇರಿಸಬೇಡ', 'ಮಾಡಬೇಡ', 'ಬೇಡ', 'ಇಲ್ಲ',
  // Telugu
  'వద్దు చేర్చకు', 'వద్దు', 'కాదు',
  // Tamil
  'சேர்க்க வேண்டாம்', 'வேண்டாம்', 'இல்லை',
  // Malayalam
  'ചേർക്കരുത്', 'വേണ്ട', 'ഇല്ല',
  // Hindi
  'नहीं चाहिए', 'नही चाहिए', 'मत जोड़ो', 'नहीं', 'नही',
  // English
  "don't add", 'dont add', 'not now', 'no', 'nope', 'cancel', 'stop',
  // Roman
  'serisabeda', 'madabeda', 'vaddu cherchaku', 'serkka vendam', 'cherkkaruthu',
  'nahi chahiye', 'mat jodo', 'illa', 'beda', 'vaddu', 'vaddhu', 'oddu', 'kaadu', 'kadu',
  'illai', 'vendam', 'vendaam', 'venda', 'nahi', 'nahin'
].map(normalizeUtteranceText);

// Positive phrases normalized (multi-word first, then single words)
const YES_PHRASES: string[] = [
  // Kannada
  'ಹೌದು ಸೇರಿಸು', 'ಹೌದು', 'ಸರಿ', 'ಸೇರಿಸು', 'ಬೇಕು', 'ಮಾಡು',
  // Telugu
  'అవును', 'సరే', 'చేర్చు', 'కావాలి',
  // Tamil
  'ஆம்', 'சரி', 'சேர்', 'வேண்டும்',
  // Malayalam
  'അതെ', 'ശരി', 'ചേർക്കുക', 'വേണം',
  // Hindi
  'जी हाँ', 'जी हां', 'ठीक है', 'जोड़ दो', 'हाँ', 'हां', 'जी', 'चाहिए',
  // English
  'add it', 'confirm', 'proceed', 'yes', 'yeah', 'okay', 'sure', 'yep', 'yup', 'ok', 'add',
  // Roman
  'theek hai', 'thik hai', 'jod do', 'howdu', 'haudu', 'hudu', 'sari', 'serisu', 'beku',
  'madu', 'avunu', 'sare', 'cherchu', 'kavali', 'aam', 'aama', 'aamaam', 'seri', 'ser',
  'vendum', 'athe', 'shari', 'cherkkuka', 'venam', 'haan', 'ha'
].map(normalizeUtteranceText);

export function parseYesNoUtterance(rawText: string): 'yes' | 'no' | null {
  const norm = normalizeUtteranceText(rawText);
  if (!norm) return null;

  // CRITICAL: Check negative phrases FIRST before positive phrases.
  // This guarantees negative phrases with embedded positive words (e.g. ಸೇರಿಸಬೇಡ, ಮಾಡಬೇಡ, Don't add, नहीं चाहिए, சேர்க்க வேண்டாம்)
  // are never erroneously recognized as positive.
  for (const phrase of NO_PHRASES) {
    const isAscii = /^[a-z0-9 ]+$/.test(phrase);
    if (isAscii) {
      const re = new RegExp('(^|\\s)' + phrase.replace(/ /g, '\\s+') + '(\\s|$)', 'i');
      if (re.test(norm)) return 'no';
    } else {
      if (norm === phrase || norm.includes(phrase)) return 'no';
    }
  }

  // Check positive phrases
  for (const phrase of YES_PHRASES) {
    const isAscii = /^[a-z0-9 ]+$/.test(phrase);
    if (isAscii) {
      const re = new RegExp('(^|\\s)' + phrase.replace(/ /g, '\\s+') + '(\\s|$)', 'i');
      if (re.test(norm)) return 'yes';
    } else {
      if (norm === phrase || norm.includes(phrase)) return 'yes';
    }
  }

  return null;
}

export function buildBillConfirmedSpeech(lang: AppLanguage): BilingualMessage {
  switch (lang) {
    case 'kn':
      return {
        nativeText: 'ಸರಿ, ಎಲ್ಲಾ ವಸ್ತುಗಳನ್ನು ಬಿಲ್ಗೆ ಸೇರಿಸಲಾಗಿದೆ.',
        romanText: 'Sari, ella vastugalanu bill ge serislagide.',
      };
    case 'te':
      return {
        nativeText: 'సరే, అన్ని వస్తువులు బిల్‌లో చేర్చబడ్డాయి.',
        romanText: 'Sare, anni vasthuvulu bill lo cherchabaddayi.',
      };
    case 'ta':
      return {
        nativeText: 'சரி, அனைத்து பொருட்களும் பில்லில் சேர்க்கப்பட்டன.',
        romanText: 'Sari, anaithu porutkalum billil serkkappattana.',
      };
    case 'ml':
      return {
        nativeText: 'ശരി, എല്ലാ സാധനങ്ങളും ബില്ലിൽ ചേർത്തു.',
        romanText: 'Shari, ella sadhanangalum billil cherthu.',
      };
    case 'hi':
      return {
        nativeText: 'ठीक है, सारा सामान बिल में जोड़ दिया गया है।',
        romanText: 'Theek hai, saara samaan bill mein jod diya gaya hai.',
      };
    case 'mr':
      return {
        nativeText: 'ठीक आहे, सर्व वस्तू बिलामध्ये जोडल्या आहेत.',
        romanText: 'Theek ahe, sarva vastu bilamadhye jodlya ahet.',
      };
    default:
      return {
        nativeText: 'Okay, all items have been added to the customer bill.',
        romanText: 'Okay, all items have been added to the customer bill.',
      };
  }
}

export function buildBillDeclinedSpeech(lang: AppLanguage): BilingualMessage {
  switch (lang) {
    case 'kn':
      return {
        nativeText: 'ಸರಿ, ವಸ್ತುಗಳನ್ನು ಬಿಲ್ಗೆ ಸೇರಿಸಿಲ್ಲ.',
        romanText: 'Sari, vastugalanu bill ge serisilla.',
      };
    case 'te':
      return {
        nativeText: 'సరే, వస్తువులను బిల్‌లో చేర్చలేదు.',
        romanText: 'Sare, vasthuvulanu bill lo cherchaledu.',
      };
    case 'ta':
      return {
        nativeText: 'சரி, பொருட்கள் பில்லில் சேர்க்கப்படவில்லை.',
        romanText: 'Sari, porutkal billil serkkappadavillai.',
      };
    case 'ml':
      return {
        nativeText: 'ശരി, സാധനങ്ങൾ ബില്ലിൽ ചേർത്തില്ല.',
        romanText: 'Shari, sadhanangal billil cherthilla.',
      };
    case 'hi':
      return {
        nativeText: 'ठीक है, सामान बिल में नहीं जोड़ा गया।',
        romanText: 'Theek hai, samaan bill mein nahi joda gaya.',
      };
    case 'mr':
      return {
        nativeText: 'ठीक आहे, वस्तू बिलामध्ये जोडल्या नाहीत.',
        romanText: 'Theek ahe, vastu bilamadhye jodlya nahit.',
      };
    default:
      return {
        nativeText: 'Okay, items were not added to the bill.',
        romanText: 'Okay, items were not added to the bill.',
      };
  }
}

export function buildPleaseSayYesNoSpeech(lang: AppLanguage): BilingualMessage {
  switch (lang) {
    case 'kn':
      return {
        nativeText: 'ದಯವಿಟ್ಟು ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
        romanText: 'Dayavittu howdu athava illa endu heli.',
      };
    case 'te':
      return {
        nativeText: 'దయచేసి అవును లేదా వద్దు అని చెప్పండి.',
        romanText: 'Dayachesi avunu leda vaddu ani cheppandi.',
      };
    case 'ta':
      return {
        nativeText: 'தயவுசெய்து ஆம் அல்லது இல்லை என்று சொல்லுங்கள்.',
        romanText: 'Thayavuseidhu aam alladhu illai endru sollungal.',
      };
    case 'ml':
      return {
        nativeText: 'ദയവായി അതെ അല്ലെങ്കിൽ ഇല്ല എന്ന് പറയൂ.',
        romanText: 'Dayavayi athe allengil illa ennu parayoo.',
      };
    case 'hi':
      return {
        nativeText: 'कृपया हाँ या नहीं बोलें।',
        romanText: 'Kripya haan ya nahi bolein.',
      };
    case 'mr':
      return {
        nativeText: 'कृपया हो किंवा नाही सांगा.',
        romanText: 'Krupaya ho kinva nahi sanga.',
      };
    default:
      return {
        nativeText: 'Please say Yes or No.',
        romanText: 'Please say Yes or No.',
      };
  }
}

export function formatUnitWord(unit: string, qty: number, lang: AppLanguage): string {
  if (unit === 'kg') {
    if (lang === 'en') return qty === 1 ? 'kilo' : 'kilos';
    if (lang === 'kn') return 'ಕೆಜಿ';
    if (lang === 'hi' || lang === 'mr') return 'किलो';
    if (lang === 'te') return 'కిలో';
    if (lang === 'ta') return 'கிலோ';
    if (lang === 'ml') return 'കിലോ';
  }
  if (unit === 'ltr') {
    if (lang === 'en') return qty === 1 ? 'litre' : 'litres';
    if (lang === 'kn') return 'ಲೀಟರ್';
    if (lang === 'hi' || lang === 'mr') return 'लीटर';
    if (lang === 'te') return 'లీటర్';
    if (lang === 'ta') return 'லிட்டர்';
    if (lang === 'ml') return 'ലിറ്റർ';
  }
  if (unit === 'pkt') {
    if (lang === 'en') return qty === 1 ? 'packet' : 'packets';
    if (lang === 'kn') return 'ಪ್ಯಾಕೆಟ್';
    if (lang === 'hi' || lang === 'mr') return 'पैकेट';
    if (lang === 'te') return 'ప్యాకెట్';
    if (lang === 'ta') return 'பாக்கெட்';
    if (lang === 'ml') return 'പാക്കറ്റ്';
  }
  return unit;
}

export function buildStockInquirySpeech(
  params: {
    itemId: string;
    kannadaName: string;
    englishName: string;
    stock: number;
    unit: string;
    sellingPrice: number;
    sold: number;
    days: number;
    daysLeft: number | null;
  },
  lang: AppLanguage
): BilingualMessage {
  const localName = getItemDisplayName(
    params.itemId,
    params.kannadaName,
    params.englishName,
    lang
  );
  const shortEng = params.englishName.split('(')[0].trim();
  const unitLabel = formatUnitWord(params.unit, params.stock, lang);
  const engUnit = formatUnitWord(params.unit, params.stock, 'en');

  switch (lang) {
    case 'kn':
      return {
        nativeText: `ನಿಮ್ಮ ${localName} ಸ್ಟಾಕ್ ${params.stock} ${unitLabel} ಇದೆ. ಕಳೆದ ${params.days} ದಿನಗಳಲ್ಲಿ ${params.sold} ${unitLabel} ಖಾಲಿಯಾಗಿದೆ${
          params.daysLeft !== null ? ` (~${params.daysLeft} ದಿನಕ್ಕೆ ಸಾಕು)` : ''
        }. ದರ ₹${params.sellingPrice}.`,
        romanText: `Nimma ${shortEng} stock ${params.stock} ${engUnit} ide. Rate ${params.sellingPrice} rupees.`,
      };
    case 'te':
      return {
        nativeText: `మీ ${localName} స్టాక్ ${params.stock} ${unitLabel} ఉంది. ధర ₹${params.sellingPrice}.`,
        romanText: `Mee ${shortEng} stock ${params.stock} ${engUnit} undi. Price ${params.sellingPrice} rupees.`,
      };
    case 'ta':
      return {
        nativeText: `உங்கள் ${localName} இருப்பு ${params.stock} ${unitLabel} உள்ளது. விலை ₹${params.sellingPrice}.`,
        romanText: `Ungal ${shortEng} stock ${params.stock} ${engUnit} irukku. Price ${params.sellingPrice} rupees.`,
      };
    case 'ml':
      return {
        nativeText: `നിങ്ങളുടെ ${localName} സ്റ്റോക്ക് ${params.stock} ${unitLabel} ഉണ്ട്. വില ₹${params.sellingPrice}.`,
        romanText: `Ningalude ${shortEng} stock ${params.stock} ${engUnit} undu. Price ${params.sellingPrice} rupees.`,
      };
    case 'hi':
      return {
        nativeText: `आपका ${localName} स्टॉक ${params.stock} ${unitLabel} है। कीमत ₹${params.sellingPrice} है।`,
        romanText: `Aapka ${shortEng} stock ${params.stock} ${engUnit} hai. Price ${params.sellingPrice} rupees.`,
      };
    case 'mr':
      return {
        nativeText: `तुमचा ${localName} स्टॉक ${params.stock} ${unitLabel} आहे. दर ₹${params.sellingPrice}.`,
        romanText: `Tumcha ${shortEng} stock ${params.stock} ${engUnit} ahe. Rate ${params.sellingPrice} rupees.`,
      };
    default:
      return {
        nativeText: `Your ${shortEng} stock is ${params.stock} ${engUnit}. Selling price is ₹${params.sellingPrice} per ${params.unit}.`,
        romanText: `Your ${shortEng} stock is ${params.stock} ${engUnit}. Selling price is ${params.sellingPrice} rupees.`,
      };
  }
}

export function buildSalesSummarySpeech(
  todaySales: number,
  todayBills: number,
  todayProfit: number,
  lang: AppLanguage
): BilingualMessage {
  switch (lang) {
    case 'kn':
      return {
        nativeText: `ಇಂದಿನ ಒಟ್ಟು ಮಾರಾಟ ₹${todaySales}. ${todayBills} ಬಿಲ್‌ಗಳು ಆಗಿವೆ. ಲಾಭ ₹${todayProfit}.`,
        romanText: `Indina total sales ${todaySales} rupees. ${todayBills} bills aagive. Profit ${todayProfit} rupees.`,
      };
    case 'te':
      return {
        nativeText: `ఈరోజు మొత్తం అమ్మకాలు ₹${todaySales}. ${todayBills} బిల్లులు పూర్తయ్యాయి. లాభం ₹${todayProfit}.`,
        romanText: `Eeroju total sales ${todaySales} rupees. ${todayBills} bills ayyayi.`,
      };
    case 'ta':
      return {
        nativeText: `இன்றைய மொத்த விற்பனை ₹${todaySales}. ${todayBills} பில்கள் முடிந்துள்ளன. லாபம் ₹${todayProfit}.`,
        romanText: `Indraiya total sales ${todaySales} rupees. ${todayBills} bills mudindhadhu.`,
      };
    case 'ml':
      return {
        nativeText: `ഇന്നത്തെ ആകെ വിൽപ്പന ₹${todaySales}. ${todayBills} ബില്ലുകൾ ആയി. ലാഭം ₹${todayProfit}.`,
        romanText: `Innathe total sales ${todaySales} rupees. ${todayBills} bills aayi.`,
      };
    case 'hi':
      return {
        nativeText: `आज की कुल बिक्री ₹${todaySales} है। ${todayBills} बिल बने हैं और मुनाफा ₹${todayProfit} है।`,
        romanText: `Aaj ki total sales ${todaySales} rupees hai. ${todayBills} bills bane hain.`,
      };
    case 'mr':
      return {
        nativeText: `आजची एकूण विक्री ₹${todaySales} आहे. ${todayBills} बिले झाली आहेत. नफा ₹${todayProfit}.`,
        romanText: `Aajchi total sales ${todaySales} rupees ahe. ${todayBills} bills jhali ahet.`,
      };
    default:
      return {
        nativeText: `Today's total sales are ₹${todaySales} across ${todayBills} bills, with ₹${todayProfit} profit.`,
        romanText: `Today's total sales are ${todaySales} rupees across ${todayBills} bills, with ${todayProfit} rupees profit.`,
      };
  }
}

export function buildConfirmationQuestion(
  intent: 'ADD_TO_CART' | 'ADD_STOCK' | 'UPDATE_PRICE',
  nativeSummary: string,
  romanSummary: string,
  totalAmount: number,
  lang: AppLanguage
): BilingualMessage {
  if (intent === 'ADD_TO_CART') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: `ಒಟ್ಟು ₹${totalAmount}. ಈ ವಸ್ತುಗಳನ್ನು ಗ್ರಾಹಕರ ಬಿಲ್‌ಗೆ ಸೇರಿಸಲು ಬಯಸುವಿರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`,
          romanText: `${romanSummary} ${totalAmount} rupees. Do you want to add these items to the customer bill? Say Howdu or Illa.`,
        };
      case 'te':
        return {
          nativeText: `మొత్తం ₹${totalAmount}. ఈ వస్తువులను కస్టమర్ బిల్లులో చేర్చాలా? అవును లేదా వద్దు చెప్పండి.`,
          romanText: `${romanSummary} ${totalAmount} rupees. Do you want to add these items to the customer bill? Say Avunu or Oddu.`,
        };
      case 'ta':
        return {
          nativeText: `மொத்தம் ₹${totalAmount}. இந்தப் பொருட்களை வாடிக்கையாளர் பில்லில் சேர்க்கலாமா? ஆம் அல்லது வேண்டாம் சொல்லுங்கள்.`,
          romanText: `${romanSummary} ${totalAmount} rupees. Do you want to add these items to the customer bill? Say Aama or Vendaam.`,
        };
      case 'ml':
        return {
          nativeText: `ആകെ ₹${totalAmount}. ഈ സാധനങ്ങൾ കസ്റ്റമർ ബില്ലിൽ ചേർക്കണോ? അതെ അല്ലെങ്കിൽ വേണ്ട പറയൂ.`,
          romanText: `${romanSummary} ${totalAmount} rupees. Do you want to add these items to the customer bill? Say Athe or Venda.`,
        };
      case 'hi':
        return {
          nativeText: `कुल ₹${totalAmount}। क्या आप ये सामान ग्राहक के बिल में जोड़ना चाहते हैं? हाँ या नहीं बोलें।`,
          romanText: `${romanSummary} ${totalAmount} rupees. Do you want to add these items to the customer bill? Say Haan or Nahi.`,
        };
      case 'mr':
        return {
          nativeText: `एकूण ₹${totalAmount}. तुम्हाला या वस्तू ग्राहकाच्या बिलात जोडायच्या आहेत का? हो किंवा नाही सांगा.`,
          romanText: `${romanSummary} ${totalAmount} rupees. Do you want to add these items to the customer bill? Say Hoy or Nahi.`,
        };
      default:
        return {
          nativeText: `Grand total is ₹${totalAmount}. Do you want to add these items to the customer bill? Say Yes or No.`,
          romanText: `${romanSummary}. Grand total is ${totalAmount} rupees. Do you want to add these items to the customer bill? Say Yes or No.`,
        };
    }
  }

  if (intent === 'ADD_STOCK') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: `${nativeSummary} ಸ್ಟಾಕ್‌ಗೆ ಸೇರಿಸಲೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`,
          romanText: `${romanSummary} stock ge add madalva? Howdu athava illa heli.`,
        };
      case 'te':
        return {
          nativeText: `${nativeSummary} స్టాక్‌లో చేర్చాలా? అవును లేదా వద్దు చెప్పండి.`,
          romanText: `${romanSummary} stock lo add cheyyala? Avunu leda oddu cheppandi.`,
        };
      case 'ta':
        return {
          nativeText: `${nativeSummary} இருப்பில் சேர்க்கலாமா? ஆம் அல்லது வேண்டாம் சொல்லுங்கள்.`,
          romanText: `${romanSummary} stock il serkkalava? Aama illai vendaam sollungal.`,
        };
      case 'ml':
        return {
          nativeText: `${nativeSummary} സ്റ്റോക്കിൽ ചേർക്കണോ? അതെ അല്ലെങ്കിൽ വേണ്ട പറയൂ.`,
          romanText: `${romanSummary} stock il cherkkano? Athe allengil venda parayoo.`,
        };
      case 'hi':
        return {
          nativeText: `${nativeSummary} स्टॉक में जोड़ूं? हाँ या नहीं बोलें।`,
          romanText: `${romanSummary} stock mein jodo? Haan ya nahi bolein.`,
        };
      case 'mr':
        return {
          nativeText: `${nativeSummary} स्टॉकमध्ये जोडू का? हो किंवा नाही सांगा.`,
          romanText: `${romanSummary} stock madhe jodu ka? Hoy kinva nahi sanga.`,
        };
      default:
        return {
          nativeText: `Add ${romanSummary} to store stock? Say Yes or No.`,
          romanText: `Add ${romanSummary} to store stock? Say Yes or No.`,
        };
    }
  }

  // UPDATE_PRICE
  switch (lang) {
    case 'kn':
      return {
        nativeText: `${nativeSummary} ದರ ಬದಲಾಯಿಸಲೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`,
        romanText: `${romanSummary} rate update madalva? Howdu athava illa heli.`,
      };
    case 'te':
      return {
        nativeText: `${nativeSummary} ధర మార్చాలా? అవును లేదా వద్దు చెప్పండి.`,
        romanText: `${romanSummary} rate update cheyyala? Avunu leda oddu cheppandi.`,
      };
    case 'ta':
      return {
        nativeText: `${nativeSummary} விலை மாற்றலாமா? ஆம் அல்லது வேண்டாம் சொல்லுங்கள்.`,
        romanText: `${romanSummary} rate maattalama? Aama illai vendaam sollungal.`,
      };
    case 'ml':
      return {
        nativeText: `${nativeSummary} വില മാറ്റണോ? അതെ അല്ലെങ്കിൽ വേണ്ട പറയൂ.`,
        romanText: `${romanSummary} rate maattano? Athe allengil venda parayoo.`,
      };
    case 'hi':
      return {
        nativeText: `${nativeSummary} का दाम बदलूं? हाँ या नहीं बोलें।`,
        romanText: `${romanSummary} ka rate badlu? Haan ya nahi bolein.`,
      };
    case 'mr':
      return {
        nativeText: `${nativeSummary} दर बदलू का? हो किंवा नाही सांगा.`,
        romanText: `${romanSummary} rate badlu ka? Hoy kinva nahi sanga.`,
      };
    default:
      return {
        nativeText: `Update rate to ${romanSummary}? Say Yes or No.`,
        romanText: `Update rate to ${romanSummary}? Say Yes or No.`,
      };
  }
}

export function buildConfirmedResultSpeech(
  intent: 'ADD_TO_CART' | 'ADD_STOCK' | 'UPDATE_PRICE',
  nativeSummary: string,
  romanSummary: string,
  newCartTotal: number,
  lang: AppLanguage
): BilingualMessage {
  if (intent === 'ADD_TO_CART') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: `${nativeSummary} ಬಿಲ್‌ಗೆ ಸೇರಿಸಲಾಗಿದೆ. ನಿಮ್ಮ ಒಟ್ಟು ಮೊತ್ತ ₹${newCartTotal}.`,
          romanText: `${romanSummary} bill ge add aagide. Nimma total ${newCartTotal} rupees.`,
        };
      case 'te':
        return {
          nativeText: `${nativeSummary} బిల్లుకు చేర్చబడింది. మీ మొత్తం ₹${newCartTotal}.`,
          romanText: `${romanSummary} bill ku add ayyindi. Mee total ${newCartTotal} rupees.`,
        };
      case 'ta':
        return {
          nativeText: `${nativeSummary} பில்லில் சேர்க்கப்பட்டது. உங்கள் மொத்தம் ₹${newCartTotal}.`,
          romanText: `${romanSummary} bill il serkkappattadhu. Ungal total ${newCartTotal} rupees.`,
        };
      case 'ml':
        return {
          nativeText: `${nativeSummary} ബില്ലിൽ ചേർത്തു. ആകെ തുക ₹${newCartTotal}.`,
          romanText: `${romanSummary} bill il cherthu. Total ${newCartTotal} rupees.`,
        };
      case 'hi':
        return {
          nativeText: `${nativeSummary} बिल में जोड़ दिया गया है। आपका कुल ₹${newCartTotal} है।`,
          romanText: `${romanSummary} bill mein add ho gaya. Aapka total ${newCartTotal} rupees hai.`,
        };
      case 'mr':
        return {
          nativeText: `${nativeSummary} बिलात जोडले आहे. एकूण रक्कम ₹${newCartTotal}.`,
          romanText: `${romanSummary} bill madhe add jhale. Total ${newCartTotal} rupees.`,
        };
      default:
        return {
          nativeText: `${romanSummary} added to your bill. Your total is ₹${newCartTotal}.`,
          romanText: `${romanSummary} added to your bill. Your total is ${newCartTotal} rupees.`,
        };
    }
  }

  if (intent === 'ADD_STOCK') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: `${nativeSummary} ಸ್ಟಾಕ್‌ಗೆ ಸೇರಿಸಲಾಗಿದೆ.`,
          romanText: `${romanSummary} stock ge add aagide.`,
        };
      case 'te':
        return {
          nativeText: `${nativeSummary} స్టాక్‌కు చేర్చబడింది.`,
          romanText: `${romanSummary} stock ku add ayyindi.`,
        };
      case 'ta':
        return {
          nativeText: `${nativeSummary} இருப்பில் சேர்க்கப்பட்டது.`,
          romanText: `${romanSummary} stock il serkkappattadhu.`,
        };
      case 'ml':
        return {
          nativeText: `${nativeSummary} സ്റ്റോക്കിൽ ചേർത്തു.`,
          romanText: `${romanSummary} stock il cherthu.`,
        };
      case 'hi':
        return {
          nativeText: `${nativeSummary} स्टॉक में जोड़ दिया गया है।`,
          romanText: `${romanSummary} stock mein add ho gaya.`,
        };
      case 'mr':
        return {
          nativeText: `${nativeSummary} स्टॉकमध्ये जोडले आहे.`,
          romanText: `${romanSummary} stock madhe add jhale.`,
        };
      default:
        return {
          nativeText: `${romanSummary} added to store stock.`,
          romanText: `${romanSummary} added to store stock.`,
        };
    }
  }

  // UPDATE_PRICE
  switch (lang) {
    case 'kn':
      return {
        nativeText: `${nativeSummary} ದರ ನವೀಕರಿಸಲಾಗಿದೆ.`,
        romanText: `${romanSummary} rate update aagide.`,
      };
    case 'te':
      return {
        nativeText: `${nativeSummary} ధర అప్‌డేట్ చేయబడింది.`,
        romanText: `${romanSummary} rate update ayyindi.`,
      };
    case 'ta':
      return {
        nativeText: `${nativeSummary} விலை புதுப்பிக்கப்பட்டது.`,
        romanText: `${romanSummary} rate update aagivittadhu.`,
      };
    case 'ml':
      return {
        nativeText: `${nativeSummary} വില അപ്‌ഡേറ്റ് ചെയ്തു.`,
        romanText: `${romanSummary} rate update cheythu.`,
      };
    case 'hi':
      return {
        nativeText: `${nativeSummary} का दाम अपडेट हो गया है।`,
        romanText: `${romanSummary} ka rate update ho gaya.`,
      };
    case 'mr':
      return {
        nativeText: `${nativeSummary} दर अपडेट झाला आहे.`,
        romanText: `${romanSummary} rate update jhala.`,
      };
    default:
      return {
        nativeText: `${romanSummary} price updated.`,
        romanText: `${romanSummary} price updated.`,
      };
  }
}

export function buildCancellationSpeech(
  reason: 'cancelled' | 'timeout' | 'unclear',
  lang: AppLanguage
): BilingualMessage {
  if (reason === 'timeout') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: 'ದೃಢೀಕರಣ ಸಮಯ ಮೀರಿದೆ. ಯಾವುದೇ ಬದಲಾವಣೆ ಮಾಡಿಲ್ಲ.',
          romanText: 'Confirmation time mugiyitu. Action cancelled.',
        };
      case 'te':
        return {
          nativeText: 'నిర్ధారణ సమయం ముగిసింది. ఎటువంటి మార్పు చేయలేదు.',
          romanText: 'Confirmation time ayipoyindi. Action cancelled.',
        };
      case 'ta':
        return {
          nativeText: 'உறுதிப்படுத்தும் நேரம் முடிந்தது. மாற்றம் செய்யப்படவில்லை.',
          romanText: 'Confirmation time mudindhadhu. Action cancelled.',
        };
      case 'ml':
        return {
          nativeText: 'സ്ഥിരീകരണ സമയം കഴിഞ്ഞു. മാറ്റങ്ങളൊന്നും വരുത്തിയില്ല.',
          romanText: 'Confirmation time kazhinju. Action cancelled.',
        };
      case 'hi':
        return {
          nativeText: 'पुष्टि का समय समाप्त हो गया। कोई बदलाव नहीं किया गया।',
          romanText: 'Confirmation time khatam ho gaya. Action cancelled.',
        };
      case 'mr':
        return {
          nativeText: 'खात्री करण्याची वेळ संपली. कोणताही बदल केला नाही.',
          romanText: 'Confirmation time sampli. Action cancelled.',
        };
      default:
        return {
          nativeText: 'Confirmation timed out. Action cancelled with no changes.',
          romanText: 'Confirmation timed out. Action cancelled with no changes.',
        };
    }
  }

  if (reason === 'unclear') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: 'ಸ್ಪಷ್ಟವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.',
          romanText: 'Gottagilla. Dayavittu howdu athava illa heli.',
        };
      case 'te':
        return {
          nativeText: 'అర్థం కాలేదు. దయచేసి అవును లేదా వద్దు చెప్పండి.',
          romanText: 'Artham kaaledu. Dayachesi avunu leda oddu cheppandi.',
        };
      case 'ta':
        return {
          nativeText: 'புரியவில்லை. தயவுசெய்து ஆம் அல்லது வேண்டாம் சொல்லுங்கள்.',
          romanText: 'Puriyavillai. Aama illai vendaam sollungal.',
        };
      case 'ml':
        return {
          nativeText: 'വ്യക്തമായില്ല. ദയവായി അതെ അല്ലെങ്കിൽ വേണ്ട എന്ന് പറയൂ.',
          romanText: 'Manasilayilla. Athe allengil venda parayoo.',
        };
      case 'hi':
        return {
          nativeText: 'समझ नहीं आया। कृपया हाँ या नहीं बोलें।',
          romanText: 'Samajh nahi aaya. Haan ya nahi bolein.',
        };
      case 'mr':
        return {
          nativeText: 'स्पष्ट झाले नाही. कृपया हो किंवा नाही सांगा.',
          romanText: 'Samajle nahi. Hoy kinva nahi sanga.',
        };
      default:
        return {
          nativeText: 'Please say Yes to confirm or No to cancel.',
          romanText: 'Please say Yes to confirm or No to cancel.',
        };
    }
  }

  // cancelled
  switch (lang) {
    case 'kn':
      return {
        nativeText: 'ಸರಿ, ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ. ಯಾವುದೇ ಬದಲಾವಣೆ ಮಾಡಿಲ್ಲ.',
        romanText: 'Sari, cancel madide. Yavude badalavane illa.',
      };
    case 'te':
      return {
        nativeText: 'సరే, రద్దు చేయబడింది. ఎటువంటి మార్పు లేదు.',
        romanText: 'Sare, cancel chesam. Etuanti marpu ledu.',
      };
    case 'ta':
      return {
        nativeText: 'சரி, ரத்து செய்யப்பட்டது. எந்த மாற்றமும் இல்லை.',
        romanText: 'Sari, cancel seidhadhu. Endha maattramum illai.',
      };
    case 'ml':
      return {
        nativeText: 'ശരി, റദ്ദാക്കി. മാറ്റങ്ങളൊന്നും വരുത്തിയില്ല.',
        romanText: 'Shari, cancel cheythu. Maattamonnum illa.',
      };
    case 'hi':
      return {
        nativeText: 'ठीक है, रद्द कर दिया गया। कोई बदलाव नहीं हुआ।',
        romanText: 'Theek hai, cancel kar diya. Koi badlav nahi hua.',
      };
    case 'mr':
      return {
        nativeText: 'ठीक आहे, रद्द केले आहे. कोणताही बदल नाही.',
        romanText: 'Theek ahe, cancel kele. Kahi badal nahi.',
      };
    default:
      return {
        nativeText: 'Cancelled. No changes were made.',
        romanText: 'Cancelled. No changes were made.',
      };
  }
}

export function buildLanguageSwitchedSpeech(lang: AppLanguage): BilingualMessage {
  switch (lang) {
    case 'kn':
      return {
        nativeText: 'ಕನ್ನಡ ಧ್ವನಿ ಸಕ್ರಿಯವಾಗಿದೆ.',
        romanText: 'Kannada voice active aagide.',
      };
    case 'te':
      return {
        nativeText: 'తెలుగు వాయిస్ సక్రియమైంది.',
        romanText: 'Telugu voice active ayyindi.',
      };
    case 'ta':
      return {
        nativeText: 'தமிழ் குரல் இயக்கப்பட்டது.',
        romanText: 'Tamil voice active aagivittadhu.',
      };
    case 'ml':
      return {
        nativeText: 'മലയാളം ശബ്ദം സജീവമായി.',
        romanText: 'Malayalam voice active aayi.',
      };
    case 'hi':
      return {
        nativeText: 'हिन्दी आवाज़ सक्रिय हो गई है।',
        romanText: 'Hindi voice active ho gayi hai.',
      };
    case 'mr':
      return {
        nativeText: 'मराठी आवाज सक्रिय झाला आहे.',
        romanText: 'Marathi voice active jhala ahe.',
      };
    default:
      return {
        nativeText: 'English voice is now active.',
        romanText: 'English voice is now active.',
      };
  }
}

export function buildSoldTodaySpeech(
  item: {
    itemId: string;
    kannadaName: string;
    englishName: string;
    soldToday: number;
    stock: number;
    unit: string;
  } | null,
  topSoldItems: {
    itemId: string;
    kannadaName: string;
    englishName: string;
    soldToday: number;
    unit: string;
  }[],
  lang: AppLanguage
): BilingualMessage {
  if (item) {
    const localName = getItemDisplayName(
      item.itemId,
      item.kannadaName,
      item.englishName,
      lang
    );
    const shortEng = item.englishName.split('(')[0].trim();
    const soldUnit = formatUnitWord(item.unit, item.soldToday, lang);
    const remUnit = formatUnitWord(item.unit, item.stock, lang);
    const engSoldUnit = formatUnitWord(item.unit, item.soldToday, 'en');
    const engRemUnit = formatUnitWord(item.unit, item.stock, 'en');

    switch (lang) {
      case 'kn':
        return {
          nativeText: `ಇಂದು ${localName} ${item.soldToday} ${soldUnit} ಮಾರಾಟವಾಗಿದೆ. ಈಗ ${item.stock} ${remUnit} ಬಾಕಿ ಇದೆ.`,
          romanText: `Indu ${shortEng} ${item.soldToday} ${engSoldUnit} marata aagide. Eega ${item.stock} ${engRemUnit} baki ide.`,
        };
      case 'te':
        return {
          nativeText: `ఈరోజు ${localName} ${item.soldToday} ${soldUnit} అమ్ముడైంది. ఇంకా ${item.stock} ${remUnit} మిగిలి ఉంది.`,
          romanText: `Eeroju ${shortEng} ${item.soldToday} ${engSoldUnit} ammindi. Inka ${item.stock} ${engRemUnit} undi.`,
        };
      case 'ta':
        return {
          nativeText: `இன்று ${localName} ${item.soldToday} ${soldUnit} விற்பனையாகியுள்ளது. மீதம் ${item.stock} ${remUnit} உள்ளது.`,
          romanText: `Inru ${shortEng} ${item.soldToday} ${engSoldUnit} virpanai aanadhu. Meedham ${item.stock} ${engRemUnit} irukku.`,
        };
      case 'ml':
        return {
          nativeText: `ഇന്ന് ${localName} ${item.soldToday} ${soldUnit} വിറ്റുപോയി. ഇനി ${item.stock} ${remUnit} ബാക്കിയുണ്ട്.`,
          romanText: `Innu ${shortEng} ${item.soldToday} ${engSoldUnit} vittu. Ini ${item.stock} ${engRemUnit} bakki undu.`,
        };
      case 'hi':
        return {
          nativeText: `आज ${localName} ${item.soldToday} ${soldUnit} बिका है। अभी ${item.stock} ${remUnit} स्टॉक बचा है।`,
          romanText: `Aaj ${shortEng} ${item.soldToday} ${engSoldUnit} bika hai. Abhi ${item.stock} ${engRemUnit} bacha hai.`,
        };
      case 'mr':
        return {
          nativeText: `आज ${localName} ${item.soldToday} ${soldUnit} विकले गेले आहे. आता ${item.stock} ${remUnit} शिल्लक आहे.`,
          romanText: `Aaj ${shortEng} ${item.soldToday} ${engSoldUnit} vikle ahe. Ata ${item.stock} ${engRemUnit} shillak ahe.`,
        };
      default:
        return {
          nativeText: `${shortEng} sold today is ${item.soldToday} ${engSoldUnit}. Remaining stock is ${item.stock} ${engRemUnit}.`,
          romanText: `${shortEng} sold today is ${item.soldToday} ${engSoldUnit}. Remaining stock is ${item.stock} ${engRemUnit}.`,
        };
    }
  }

  if (topSoldItems.length === 0) {
    switch (lang) {
      case 'kn':
        return {
          nativeText: 'ಇಂದು ಬಿಲ್‌ಗಳಿಂದ ಇನ್ನೂ ಯಾವುದೇ ಸರಕು ಮಾರಾಟ ದಾಖಲಾಗಿಲ್ಲ.',
          romanText: 'Indu bills inda innu yavude sale record aagilla.',
        };
      case 'te':
        return {
          nativeText: 'ఈరోజు బిల్లుల ద్వారా ఇంకా ఏ వస్తువు అమ్మకం నమోదు కాలేదు.',
          romanText: 'Eeroju inka emi sales record kaaledu.',
        };
      case 'ta':
        return {
          nativeText: 'இன்று பில்கள் மூலம் இதுவரை விற்பனை பதிவு செய்யப்படவில்லை.',
          romanText: 'Inru ithuvarai sales record aagavillai.',
        };
      case 'ml':
        return {
          nativeText: 'ഇന്ന് ബില്ലുകളിലൂടെ ഇതുവരെ വിൽപ്പന രേഖപ്പെടുത്തിയിട്ടില്ല.',
          romanText: 'Innu ithuvare sales record cheythittilla.',
        };
      case 'hi':
        return {
          nativeText: 'आज अभी तक बिल के ज़रिए कोई बिक्री दर्ज नहीं हुई है।',
          romanText: 'Aaj abhi tak koi bikri darj nahi hui hai.',
        };
      case 'mr':
        return {
          nativeText: 'आज अद्याप बिलाद्वारे कोणतीही विक्री नोंदली गेलेली नाही.',
          romanText: 'Aaj ajun kontihi vikri nondli nahi.',
        };
      default:
        return {
          nativeText: 'No item sales have been recorded from bills today yet.',
          romanText: 'No item sales have been recorded from bills today yet.',
        };
    }
  }

  const localSummary = topSoldItems
    .slice(0, 4)
    .map(
      (i) =>
        `${getItemDisplayName(i.itemId, i.kannadaName, i.englishName, lang)} ${i.soldToday} ${formatUnitWord(
          i.unit,
          i.soldToday,
          lang
        )}`
    )
    .join(', ');
  const romanSummary = topSoldItems
    .slice(0, 4)
    .map((i) => `${i.englishName.split('(')[0].trim()} ${i.soldToday} ${i.unit}`)
    .join(', ');

  switch (lang) {
    case 'kn':
      return {
        nativeText: `ಇಂದಿನ ಮಾರಾಟ: ${localSummary}.`,
        romanText: `Indina marata: ${romanSummary}.`,
      };
    case 'te':
      return {
        nativeText: `ఈరోజు అమ్మకాలు: ${localSummary}.`,
        romanText: `Eeroju ammakalu: ${romanSummary}.`,
      };
    case 'ta':
      return {
        nativeText: `இன்றைய விற்பனை: ${localSummary}.`,
        romanText: `Inraiya virpanai: ${romanSummary}.`,
      };
    case 'ml':
      return {
        nativeText: `ഇന്നത്തെ വിൽപ്പന: ${localSummary}.`,
        romanText: `Innathe vilpana: ${romanSummary}.`,
      };
    case 'hi':
      return {
        nativeText: `आज की बिक्री: ${localSummary}.`,
        romanText: `Aaj ki bikri: ${romanSummary}.`,
      };
    case 'mr':
      return {
        nativeText: `आजची विक्री: ${localSummary}.`,
        romanText: `Aajchi vikri: ${romanSummary}.`,
      };
    default:
      return {
        nativeText: `Sold today: ${romanSummary}.`,
        romanText: `Sold today: ${romanSummary}.`,
      };
  }
}

export function buildStockAlertListSpeech(
  queryType: 'out_of_stock' | 'low_stock' | 'summary',
  matchingItems: {
    itemId: string;
    kannadaName: string;
    englishName: string;
    stock: number;
    reorderAt: number;
    unit: string;
  }[],
  totalItemsCount: number,
  lang: AppLanguage
): BilingualMessage {
  if (queryType === 'out_of_stock') {
    if (matchingItems.length === 0) {
      switch (lang) {
        case 'kn':
          return {
            nativeText: 'ಯಾವುದೇ ವಸ್ತು ಸ್ಟಾಕ್ ಖಾಲಿಯಾಗಿಲ್ಲ (0 Out of Stock). ಎಲ್ಲಾ ವಸ್ತುಗಳು ಲಭ್ಯವಿವೆ.',
            romanText: 'Yavude item out of stock illa. Ella items available ide.',
          };
        case 'te':
          return {
            nativeText: 'ఏ వస్తువూ స్టాక్ అయిపోలేదు. అన్ని వస్తువులు అందుబాటులో ఉన్నాయి.',
            romanText: 'E item stock aipoledu. Anni items available unnayi.',
          };
        case 'ta':
          return {
            nativeText: 'எந்த பொருளும் கையிருப்பு தீரவில்லை. அனைத்து பொருட்களும் உள்ளன.',
            romanText: 'Endha porulum out of stock illai. Ella porulum irukku.',
          };
        case 'ml':
          return {
            nativeText: 'ഒരു സാധനവും സ്റ്റോക്ക് തീർന്നിട്ടില്ല. എല്ലാം ലഭ്യമാണ്.',
            romanText: 'Oru sadhanavum out of stock alla. Ellam labhyamanu.',
          };
        case 'hi':
          return {
            nativeText: 'कोई भी सामान आउट ऑफ स्टॉक नहीं है। सभी सामान उपलब्ध हैं।',
            romanText: 'Koi bhi saman out of stock nahi hai. Sab saman available hai.',
          };
        case 'mr':
          return {
            nativeText: 'कोणतीही वस्तू आउट ऑफ स्टॉक नाही. सर्व वस्तू उपलब्ध आहेत.',
            romanText: 'Kontihi vastu out of stock nahi. Sarva vastu available ahet.',
          };
        default:
          return {
            nativeText: 'No products are out of stock right now. All items are available.',
            romanText: 'No products are out of stock right now. All items are available.',
          };
      }
    }

    const localNames = matchingItems
      .map((i) => getItemDisplayName(i.itemId, i.kannadaName, i.englishName, lang))
      .join(', ');
    const engNames = matchingItems.map((i) => i.englishName.split('(')[0].trim()).join(', ');

    switch (lang) {
      case 'kn':
        return {
          nativeText: `${matchingItems.length} ವಸ್ತುಗಳು ಸ್ಟಾಕ್ ಖಾಲಿಯಾಗಿವೆ: ${localNames}.`,
          romanText: `${matchingItems.length} items out of stock ide: ${engNames}.`,
        };
      case 'te':
        return {
          nativeText: `${matchingItems.length} వస్తువులు స్టాక్ లేవు: ${localNames}.`,
          romanText: `${matchingItems.length} items stock levu: ${engNames}.`,
        };
      case 'ta':
        return {
          nativeText: `${matchingItems.length} பொருட்கள் கையிருப்பு இல்லை: ${localNames}.`,
          romanText: `${matchingItems.length} items out of stock: ${engNames}.`,
        };
      case 'ml':
        return {
          nativeText: `${matchingItems.length} സാധനങ്ങൾ സ്റ്റോക്കില്ല: ${localNames}.`,
          romanText: `${matchingItems.length} items out of stock: ${engNames}.`,
        };
      case 'hi':
        return {
          nativeText: `${matchingItems.length} सामान आउट ऑफ स्टॉक हैं: ${localNames}।`,
          romanText: `${matchingItems.length} items out of stock hain: ${engNames}.`,
        };
      case 'mr':
        return {
          nativeText: `${matchingItems.length} वस्तू स्टॉकमध्ये नाहीत: ${localNames}.`,
          romanText: `${matchingItems.length} items out of stock ahet: ${engNames}.`,
        };
      default:
        return {
          nativeText: `${matchingItems.length} products are out of stock: ${engNames}.`,
          romanText: `${matchingItems.length} products are out of stock: ${engNames}.`,
        };
    }
  }

  if (queryType === 'low_stock') {
    if (matchingItems.length === 0) {
      switch (lang) {
        case 'kn':
          return {
            nativeText: 'ಯಾವುದೇ ವಸ್ತು ಕಡಿಮೆ ಸ್ಟಾಕ್‌ನಲ್ಲಿ ಇಲ್ಲ. ಎಲ್ಲಾ ದಾಸ್ತಾನು ಸಮರ್ಪಕವಾಗಿದೆ.',
            romanText: 'Yavude item low stock illa. Ella stock sariyagide.',
          };
        case 'te':
          return {
            nativeText: 'ఏ వస్తువూ తక్కువ స్టాక్‌లో లేదు. అన్ని సరిపడా ఉన్నాయి.',
            romanText: 'E item low stock lo ledu. Anni saripada unnayi.',
          };
        case 'ta':
          return {
            nativeText: 'எந்த பொருளும் குறைந்த இருப்பில் இல்லை. அனைத்தும் போதிய அளவு உள்ளன.',
            romanText: 'Endha porulum low stock illai. Ellam sariyaga irukku.',
          };
        case 'ml':
          return {
            nativeText: 'ഒരു സാധനവും കുറഞ്ഞ സ്റ്റോക്കിലല്ല. എല്ലാം ആവശ്യത്തിന് ഉണ്ട്.',
            romanText: 'Oru sadhanavum low stock alla. Ellam undu.',
          };
        case 'hi':
          return {
            nativeText: 'कोई भी सामान कम स्टॉक में नहीं है। सारा स्टॉक पर्याप्त है।',
            romanText: 'Koi bhi saman low stock mein nahi hai.',
          };
        case 'mr':
          return {
            nativeText: 'कोणतीही वस्तू कमी स्टॉकमध्ये नाही. सर्व स्टॉक पुरेसा आहे.',
            romanText: 'Kontihi vastu low stock madhe nahi.',
          };
        default:
          return {
            nativeText: 'All products are above their low-stock limits right now.',
            romanText: 'All products are above their low-stock limits right now.',
          };
      }
    }

    const localLines = matchingItems.map((i, idx) => {
      const name = getItemDisplayName(i.itemId, i.kannadaName, i.englishName, lang).split('(')[0].trim();
      const unitWord = formatUnitWord(i.unit, i.stock, lang);
      const reorderUnit = formatUnitWord(i.unit, i.reorderAt, lang);
      switch (lang) {
        case 'kn':
          return `${idx + 1}. ${name} – ${i.stock} ${unitWord} ಬಾಕಿ, ಮಿತಿ ${i.reorderAt} ${reorderUnit}.`;
        case 'te':
          return `${idx + 1}. ${name} – ${i.stock} ${unitWord} ఉంది, రీఆర్డర్ స్థాయి ${i.reorderAt} ${reorderUnit}.`;
        case 'ta':
          return `${idx + 1}. ${name} – ${i.stock} ${unitWord} உள்ளது, குறைந்தபட்ச அளவு ${i.reorderAt} ${reorderUnit}.`;
        case 'ml':
          return `${idx + 1}. ${name} – ${i.stock} ${unitWord} ഉണ്ട്, റീഓർഡർ പരിധി ${i.reorderAt} ${reorderUnit}.`;
        case 'hi':
          return `${idx + 1}. ${name} – ${i.stock} ${unitWord} उपलब्ध, रीऑर्डर स्तर ${i.reorderAt} ${reorderUnit}।`;
        case 'mr':
          return `${idx + 1}. ${name} – ${i.stock} ${unitWord} शिल्लक, किमान मर्यादा ${i.reorderAt} ${reorderUnit}.`;
        default:
          return `${idx + 1}. ${name} – ${i.stock} ${unitWord} available, reorder level ${i.reorderAt} ${reorderUnit}.`;
      }
    });
    const engLines = matchingItems.map((i, idx) => {
      const name = i.englishName.split('(')[0].trim();
      const unitWord = formatUnitWord(i.unit, i.stock, 'en');
      const reorderUnit = formatUnitWord(i.unit, i.reorderAt, 'en');
      return `${idx + 1}. ${name} – ${i.stock} ${unitWord} available, reorder level ${i.reorderAt} ${reorderUnit}.`;
    });

    const localList = localLines.join('\n');
    const engList = engLines.join(' ');

    switch (lang) {
      case 'kn':
        return {
          nativeText: `ಕಡಿಮೆ ಸ್ಟಾಕ್ ವಸ್ತುಗಳು (${matchingItems.length}):\n${localList}`,
          romanText: `${matchingItems.length} low stock items: ${engList}`,
        };
      case 'te':
        return {
          nativeText: `తక్కువ స్టాక్ వస్తువులు (${matchingItems.length}):\n${localList}`,
          romanText: `${matchingItems.length} low stock items: ${engList}`,
        };
      case 'ta':
        return {
          nativeText: `குறைந்த ஸ்டாக் பொருட்கள் (${matchingItems.length}):\n${localList}`,
          romanText: `${matchingItems.length} low stock items: ${engList}`,
        };
      case 'ml':
        return {
          nativeText: `കുറഞ്ഞ സ്റ്റോക്ക് സാധനങ്ങൾ (${matchingItems.length}):\n${localList}`,
          romanText: `${matchingItems.length} low stock items: ${engList}`,
        };
      case 'hi':
        return {
          nativeText: `कम स्टॉक वाले सामान (${matchingItems.length}):\n${localList}`,
          romanText: `${matchingItems.length} low stock items: ${engList}`,
        };
      case 'mr':
        return {
          nativeText: `कमी स्टॉक वस्तू (${matchingItems.length}):\n${localList}`,
          romanText: `${matchingItems.length} low stock items: ${engList}`,
        };
      default:
        return {
          nativeText: `Your low-stock items are:\n${engLines.join('\n')}`,
          romanText: `Your low-stock items are: ${engList}`,
        };
    }
  }

  // summary
  const lowCount = matchingItems.length;
  switch (lang) {
    case 'kn':
      return {
        nativeText: `ಒಟ್ಟು ${totalItemsCount} ವಸ್ತುಗಳು ಸ್ಟಾಕ್‌ನಲ್ಲಿವೆ. ಅದರಲ್ಲಿ ${lowCount} ವಸ್ತುಗಳು ಕಡಿಮೆ ಮಟ್ಟದಲ್ಲಿವೆ.`,
        romanText: `Total ${totalItemsCount} items stock nalli ide. ${lowCount} items low stock ide.`,
      };
    case 'te':
      return {
        nativeText: `మొత్తం ${totalItemsCount} వస్తువులు స్టాక్‌లో ఉన్నాయి. వాటిలో ${lowCount} తక్కువ స్టాక్‌లో ఉన్నాయి.`,
        romanText: `Total ${totalItemsCount} items stock lo unnayi. ${lowCount} low stock lo unnayi.`,
      };
    case 'ta':
      return {
        nativeText: `மொத்தம் ${totalItemsCount} பொருட்கள் இருப்பில் உள்ளன. அவற்றில் ${lowCount} குறைந்த இருப்பில் உள்ளன.`,
        romanText: `Total ${totalItemsCount} items stock irukku. ${lowCount} low stock irukku.`,
      };
    case 'ml':
      return {
        nativeText: `ആകെ ${totalItemsCount} സാധനങ്ങൾ സ്റ്റോക്കിലുണ്ട്. അതിൽ ${lowCount} എണ്ണം കുറഞ്ഞ സ്റ്റോക്കിലാണ്.`,
        romanText: `Total ${totalItemsCount} items stock il undu. ${lowCount} low stock aanu.`,
      };
    case 'hi':
      return {
        nativeText: `कुल ${totalItemsCount} सामान स्टॉक में हैं। इनमें से ${lowCount} कम स्टॉक में हैं।`,
        romanText: `Total ${totalItemsCount} items stock mein hain. ${lowCount} low stock mein hain.`,
      };
    case 'mr':
      return {
        nativeText: `एकूण ${totalItemsCount} वस्तू स्टॉकमध्ये आहेत. त्यापैकी ${lowCount} कमी स्टॉकमध्ये आहेत.`,
        romanText: `Total ${totalItemsCount} items stock madhe ahet. ${lowCount} low stock ahet.`,
      };
    default:
      return {
        nativeText: `You have ${totalItemsCount} products in inventory, with ${lowCount} below reorder limit.`,
        romanText: `You have ${totalItemsCount} products in inventory, with ${lowCount} below reorder limit.`,
      };
  }
}

export function buildNewItemWizardPrompt(
  step: 'name' | 'qty' | 'cost' | 'selling' | 'reorder' | 'duplicate',
  context: {
    name?: string;
    qty?: number;
    unit?: string;
    existingStock?: number;
  },
  lang: AppLanguage
): BilingualMessage {
  const name = context.name || 'this new item';
  const unit = context.unit || 'kg';

  if (step === 'name') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: 'ಹೊಸ ವಸ್ತುವಿನ ಹೆಸರು ಹೇಳಿ.',
          romanText: 'Hosa item hesaru heli.',
        };
      case 'te':
        return {
          nativeText: 'కొత్త వస్తువు పేరు చెప్పండి.',
          romanText: 'Kotta vasthuvu peru cheppandi.',
        };
      case 'ta':
        return {
          nativeText: 'புதிய பொருளின் பெயரை சொல்லுங்கள்.',
          romanText: 'Pudhiya porul peyar sollungal.',
        };
      case 'ml':
        return {
          nativeText: 'പുതിയ സാധനത്തിന്റെ പേര് പറയൂ.',
          romanText: 'Puthiya sadhanathinte peru parayoo.',
        };
      case 'hi':
        return {
          nativeText: 'नए सामान का नाम बताइए।',
          romanText: 'Naye saman ka naam batayein.',
        };
      case 'mr':
        return {
          nativeText: 'नवीन वस्तूचे नाव सांगा.',
          romanText: 'Navin vastuche naav sanga.',
        };
      default:
        return {
          nativeText: 'Please say the name of the new product to add to stock.',
          romanText: 'Please say the name of the new product to add to stock.',
        };
    }
  }

  if (step === 'qty') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: `${name} ಎಷ್ಟು ಕೆಜಿ ಅಥವಾ ಪ್ಯಾಕೆಟ್ ಸ್ಟಾಕ್ ಸೇರಿಸಬೇಕು?`,
          romanText: `${name} eshtu kg athava packet stock serisabeku?`,
        };
      case 'te':
        return {
          nativeText: `${name} ఎన్ని కిలోలు లేదా ప్యాకెట్లు స్టాక్‌లో చేర్చాలి?`,
          romanText: `${name} enni kilos leda packets stock lo cherchali?`,
        };
      case 'ta':
        return {
          nativeText: `${name} எத்தனை கிலோ அல்லது பாக்கெட் இருப்பில் சேர்க்க வேண்டும்?`,
          romanText: `${name} ethanai kilo alladhu packet stock il serkka vendum?`,
        };
      case 'ml':
        return {
          nativeText: `${name} എത്ര കിലോ അല്ലെങ്കിൽ പാക്കറ്റ് സ്റ്റോക്കിൽ ചേർക്കണം?`,
          romanText: `${name} ethra kilo allengil packet stock il cherkanam?`,
        };
      case 'hi':
        return {
          nativeText: `${name} का कितना किलो या पैकेट स्टॉक जोड़ना है?`,
          romanText: `${name} ka kitna kilo ya packet stock jodna hai?`,
        };
      case 'mr':
        return {
          nativeText: `${name} किती किलो किंवा पॅकेट स्टॉकमध्ये जोडायचे आहे?`,
          romanText: `${name} kiti kilo kinva packet stock madhe jodayche?`,
        };
      default:
        return {
          nativeText: `How much quantity of ${name} do you want to add to stock?`,
          romanText: `How much quantity of ${name} do you want to add to stock?`,
        };
    }
  }

  if (step === 'cost') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: `${name} ಹೊಸ ವಸ್ತು. ಪ್ರತಿ ${unit} ಖರೀದಿ ಬೆಲೆ (Cost Price) ಎಷ್ಟು ರೂಪಾಯಿ?`,
          romanText: `${name} hosa item. Prati ${unit} cost price eshtu rupees?`,
        };
      case 'te':
        return {
          nativeText: `${name} కొత్త వస్తువు. ప్రతి ${unit} కొనుగోలు ధర (Cost Price) ఎంత?`,
          romanText: `${name} kotta item. Cost price entha?`,
        };
      case 'ta':
        return {
          nativeText: `${name} புதிய பொருள். ஒரு ${unit} வாங்கிய விலை (Cost Price) எவ்வளவு?`,
          romanText: `${name} pudhiya porul. Cost price evvalavu?`,
        };
      case 'ml':
        return {
          nativeText: `${name} പുതിയ സാധനമാണ്. ഒരു ${unit} വാങ്ങിയ വില (Cost Price) എത്രയാണ്?`,
          romanText: `${name} puthiya sadhanamanu. Cost price ethra?`,
        };
      case 'hi':
        return {
          nativeText: `${name} नया सामान है। प्रति ${unit} खरीद मूल्य (Cost Price) कितने रुपये है?`,
          romanText: `${name} naya saman hai. Cost price kitne rupaye hai?`,
        };
      case 'mr':
        return {
          nativeText: `${name} नवीन वस्तू आहे. प्रति ${unit} खरेदी किंमत (Cost Price) किती रुपये आहे?`,
          romanText: `${name} navin vastu ahe. Cost price kiti rupaye ahe?`,
        };
      default:
        return {
          nativeText: `${name} is a new item. What is the purchase cost price per ${unit}?`,
          romanText: `${name} is a new item. What is the purchase cost price per ${unit}?`,
        };
    }
  }

  if (step === 'selling') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: `${name} ಮಾರಾಟ ಬೆಲೆ (Selling Price) ಪ್ರತಿ ${unit} ಎಷ್ಟು ರೂಪಾಯಿ?`,
          romanText: `${name} selling price prati ${unit} eshtu rupees?`,
        };
      case 'te':
        return {
          nativeText: `${name} అమ్మకపు ధర (Selling Price) ప్రతి ${unit} ఎంత?`,
          romanText: `${name} selling price entha?`,
        };
      case 'ta':
        return {
          nativeText: `${name} விற்பனை விலை (Selling Price) ஒரு ${unit} எவ்வளவு?`,
          romanText: `${name} selling price evvalavu?`,
        };
      case 'ml':
        return {
          nativeText: `${name} വിൽപ്പന വില (Selling Price) ഒരു ${unit} എത്രയാണ്?`,
          romanText: `${name} selling price ethra?`,
        };
      case 'hi':
        return {
          nativeText: `${name} का बिक्री मूल्य (Selling Price) प्रति ${unit} कितने रुपये है?`,
          romanText: `${name} ka selling price kitne rupaye hai?`,
        };
      case 'mr':
        return {
          nativeText: `${name} ची विक्री किंमत (Selling Price) प्रति ${unit} किती रुपये आहे?`,
          romanText: `${name} chi selling price kiti rupaye ahe?`,
        };
      default:
        return {
          nativeText: `What is the selling price per ${unit} for ${name}?`,
          romanText: `What is the selling price per ${unit} for ${name}?`,
        };
    }
  }

  if (step === 'reorder') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: `${name} ಕಡಿಮೆ ಸ್ಟಾಕ್ ಎಚ್ಚರಿಕೆ ಮಿತಿ (Low-stock limit) ಎಷ್ಟು ${unit} ಇರಬೇಕು?`,
          romanText: `${name} low stock limit eshtu ${unit} irabeku?`,
        };
      case 'te':
        return {
          nativeText: `${name} తక్కువ స్టాక్ పరిమితి (Low-stock limit) ఎన్ని ${unit} ఉండాలి?`,
          romanText: `${name} low stock limit enni ${unit} undali?`,
        };
      case 'ta':
        return {
          nativeText: `${name} குறைந்த இருப்பு வரம்பு (Low-stock limit) எத்தனை ${unit} வைக்க வேண்டும்?`,
          romanText: `${name} low stock limit ethanai ${unit} vaikkavendum?`,
        };
      case 'ml':
        return {
          nativeText: `${name} കുറഞ്ഞ സ്റ്റോക്ക് പരിധി (Low-stock limit) എത്ര ${unit} ആയിരിക്കണം?`,
          romanText: `${name} low stock limit ethra ${unit} aayirikkanam?`,
        };
      case 'hi':
        return {
          nativeText: `${name} के लिए कम स्टॉक चेतावनी सीमा (Low-stock limit) कितनी ${unit} रखें?`,
          romanText: `${name} ke liye low stock limit kitni ${unit} rakhein?`,
        };
      case 'mr':
        return {
          nativeText: `${name} साठी कमी स्टॉक मर्यादा (Low-stock limit) किती ${unit} ठेवायची?`,
          romanText: `${name} sathi low stock limit kiti ${unit} thevaychi?`,
        };
      default:
        return {
          nativeText: `What low-stock alert limit in ${unit} should I set for ${name}?`,
          romanText: `What low-stock alert limit in ${unit} should I set for ${name}?`,
        };
    }
  }

  // duplicate
  const qty = context.qty ?? 1;
  const existing = context.existingStock ?? 0;
  switch (lang) {
    case 'kn':
      return {
        nativeText: `${name} ಈಗಾಗಲೇ ಸ್ಟಾಕ್‌ನಲ್ಲಿದೆ (${existing} ${unit}). ${qty} ${unit} ಸೇರಿಸಿ ಅಪ್‌ಡೇಟ್ ಮಾಡಲೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`,
        romanText: `${name} already stock nallide (${existing} ${unit}). ${qty} ${unit} add madalva? Howdu athava illa heli.`,
      };
    case 'te':
      return {
        nativeText: `${name} ఇప్పటికే స్టాక్‌లో ఉంది (${existing} ${unit}). ${qty} ${unit} కలిపి అప్‌డేట్ చేయాలా? అవును లేదా వద్దు చెప్పండి.`,
        romanText: `${name} already stock lo undi. ${qty} ${unit} add cheyyala? Avunu leda oddu cheppandi.`,
      };
    case 'ta':
      return {
        nativeText: `${name} ஏற்கனவே இருப்பில் உள்ளது (${existing} ${unit}). ${qty} ${unit} சேர்க்கலாமா? ஆம் அல்லது வேண்டாம் சொல்லுங்கள்.`,
        romanText: `${name} already stock il irukku. ${qty} ${unit} serkkalava? Aama illai vendaam sollungal.`,
      };
    case 'ml':
      return {
        nativeText: `${name} ഇതിനകം സ്റ്റോക്കിലുണ്ട് (${existing} ${unit}). ${qty} ${unit} കൂടി ചേർക്കണോ? അതെ അല്ലെങ്കിൽ വേണ്ട പറയൂ.`,
        romanText: `${name} already stock il undu. ${qty} ${unit} cherkano? Athe allengil venda parayoo.`,
      };
    case 'hi':
      return {
        nativeText: `${name} पहले से स्टॉक में है (${existing} ${unit})। क्या ${qty} ${unit} और जोड़ूं? हाँ या नहीं बोलें।`,
        romanText: `${name} pehle se stock mein hai. Kya ${qty} ${unit} aur jodo? Haan ya nahi bolein.`,
      };
    case 'mr':
      return {
        nativeText: `${name} आधीपासूनच स्टॉकमध्ये आहे (${existing} ${unit}). ${qty} ${unit} आणखी जोडू का? हो किंवा नाही सांगा.`,
        romanText: `${name} adhipasun stock madhe ahe. ${qty} ${unit} jodu ka? Hoy kinva nahi sanga.`,
      };
    default:
      return {
        nativeText: `${name} is already in stock (${existing} ${unit}). Update quantity by adding ${qty} ${unit}? Say Yes or No.`,
        romanText: `${name} is already in stock (${existing} ${unit}). Update quantity by adding ${qty} ${unit}? Say Yes or No.`,
      };
  }
}

export function buildListActivationSpeech(lang: AppLanguage): BilingualMessage {
  switch (lang) {
    case 'kn':
      return {
        nativeText: 'ಸರಿ, ಈಗ ವಸ್ತುಗಳ ಪಟ್ಟಿಯನ್ನು ಹೇಳಿ.',
        romanText: 'Sari, eega vasthugala pattiyannu heli.',
      };
    case 'te':
      return {
        nativeText: 'సరే, ఇప్పుడు వస్తువుల జాబితా చెప్పండి.',
        romanText: 'Sare, ippudu vasthuvula jabitha cheppandi.',
      };
    case 'ta':
      return {
        nativeText: 'சரி, இப்போது பொருட்களின் பட்டியலைச் சொல்லுங்கள்.',
        romanText: 'Sari, ippozhudhu porutkalin pattiyalai sollungal.',
      };
    case 'ml':
      return {
        nativeText: 'ശരി, ഇപ്പോൾ സാധനങ്ങളുടെ പട്ടിക പറയൂ.',
        romanText: 'Shari, ippol sadhanangalude pattika parayoo.',
      };
    case 'hi':
      return {
        nativeText: 'ठीक है, अब सामान की सूची बताइए.',
        romanText: 'Theek hai, ab saman ki suchi bataiye.',
      };
    case 'mr':
      return {
        nativeText: 'ठीक आहे, आता वस्तूंची यादी सांगा.',
        romanText: 'Theek ahe, ata vastunchi yadi sanga.',
      };
    default:
      return {
        nativeText: 'Okay, please tell me the items.',
        romanText: 'Okay, please tell me the items.',
      };
  }
}

export function buildStockClarificationSpeech(
  reason: 'missing_item' | 'missing_quantity' | 'unclear' | 'negative_qty' | 'incompatible_unit',
  lang: AppLanguage,
  itemName?: string
): BilingualMessage {
  const safeName = itemName?.trim();

  if (reason === 'negative_qty') {
    switch (lang) {
      case 'kn':
        return {
          nativeText: 'ಪ್ರಮಾಣವು ಮೈನಸ್ ಆಗಿರಬಾರದು. ದಯವಿಟ್ಟು ಸರಿಯಾದ ಪ್ರಮಾಣವನ್ನು ಹೇಳಿ (ಉದಾ: 20 ಕೆ.ಜಿ. ಸಕ್ಕರೆ).',
          romanText: 'Quantity negative agirabaradu. Dayavittu sariyada quantity heli.',
        };
      case 'te':
        return {
          nativeText: 'పరిమాణం నెగటివ్‌గా ఉండకూడదు. దయచేసి సరైన పరిమాణం చెప్పండి (ఉదా: 20 కిలోల షుగర్).',
          romanText: 'Quantity negative undakudadu. Dayachesi correct quantity cheppandi.',
        };
      case 'ta':
        return {
          nativeText: 'அளவு மைனஸில் இருக்கக்கூடாது. சரியான அளவைச் சொல்லுங்கள் (எ.கா: 20 கிலோ சர்க்கரை).',
          romanText: 'Alavu negative il irukkakkudadhu. Sariyana alavai sollungal.',
        };
      case 'ml':
        return {
          nativeText: 'അളവ് നെഗറ്റീവ് ആകരുത്. ശരിയായ അളവ് പറയൂ (ഉദാ: 20 കിലോ പഞ്ചസാര).',
          romanText: 'Alavu negative akaruthu. Shariyaya alavu parayoo.',
        };
      case 'hi':
        return {
          nativeText: 'मात्रा माइनस नहीं हो सकती। कृपया सही मात्रा बोलें (जैसे: 20 किलो चीनी)।',
          romanText: 'Matra negative nahi ho sakti. Kripya sahi matra bolein.',
        };
      case 'mr':
        return {
          nativeText: 'प्रमाण उणे असू शकत नाही. कृपया योग्य प्रमाण सांगा (उदा: 20 किलो साखर).',
          romanText: 'Praman negative asu shakat nahi. Krupaya yogya praman sanga.',
        };
      default:
        return {
          nativeText: 'Quantity cannot be negative. Please say a positive quantity like 20 kg Sugar.',
          romanText: 'Quantity cannot be negative. Please say a positive quantity like 20 kg Sugar.',
        };
    }
  }

  if (reason === 'incompatible_unit') {
    const label = safeName || 'this item';
    switch (lang) {
      case 'kn':
        return {
          nativeText: `${label} ಗೆ ಹೇಳಿದ ಘಟಕ (unit) ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ಸರಿಯಾದ ಘಟಕದೊಂದಿಗೆ ಮತ್ತೆ ಹೇಳಿ.`,
          romanText: `${label} ge helida unit match aguthilla. Dayavittu sariyada unit jothe matte heli.`,
        };
      case 'te':
        return {
          nativeText: `${label} కు చెప్పిన యూనిట్ సరిపోలలేదు. దయచేసి సరైన యూనిట్‌తో మళ్ళీ చెప్పండి.`,
          romanText: `${label} ku cheppina unit match kaledu. Dayachesi correct unit tho malli cheppandi.`,
        };
      case 'ta':
        return {
          nativeText: `${label} க்கு சொன்ன அலகு பொருந்தவில்லை. சரியான அலகுடன் மீண்டும் சொல்லுங்கள்.`,
          romanText: `${label} kku sonna unit porundhavillai. Sariyana unit udan meendum sollungal.`,
        };
      case 'ml':
        return {
          nativeText: `${label} നു പറഞ്ഞ യൂണിറ്റ് യോജിക്കുന്നില്ല. ശരിയായ യൂണിറ്റോടെ വീണ്ടും പറയൂ.`,
          romanText: `${label} nu paranja unit yojikkunnilla. Shariyaya unit ode veendum parayoo.`,
        };
      case 'hi':
        return {
          nativeText: `${label} के लिए बोली गई इकाई मेल नहीं खाती। कृपया सही इकाई के साथ फिर से बोलें।`,
          romanText: `${label} ke liye boli gayi unit match nahi karti. Kripya sahi unit ke saath bolein.`,
        };
      case 'mr':
        return {
          nativeText: `${label} साठी सांगितलेले एकक जुळत नाही. कृपया योग्य एककासह पुन्हा सांगा.`,
          romanText: `${label} sathi sangitlele unit julat nahi. Krupaya yogya unit sobat sanga.`,
        };
      default:
        return {
          nativeText: `The spoken unit does not match ${label}. Please repeat with the correct unit.`,
          romanText: `The spoken unit does not match ${label}. Please repeat with the correct unit.`,
        };
    }
  }

  if (reason === 'missing_quantity' && safeName) {
    switch (lang) {
      case 'kn':
        return {
          nativeText: `${safeName} ಎಷ್ಟು ಕೆಜಿ ಅಥವಾ ಪ್ಯಾಕೆಟ್ ಸ್ಟಾಕ್ ಸೇರಿಸಬೇಕು? ದಯವಿಟ್ಟು ಪ್ರಮಾಣದೊಂದಿಗೆ ಮತ್ತೆ ಹೇಳಿ.`,
          romanText: `${safeName} eshtu kg athava packet stock serisabeku? Dayavittu matte heli.`,
        };
      case 'te':
        return {
          nativeText: `${safeName} ఎన్ని కిలోలు లేదా ప్యాకెట్లు స్టాక్‌లో చేర్చాలో చెప్పండి. దయచేసి మళ్ళీ చెప్పండి.`,
          romanText: `${safeName} enni kilos leda packets add cheyyalo cheppandi. Dayachesi malli cheppandi.`,
        };
      case 'ta':
        return {
          nativeText: `${safeName} எத்தனை கிலோ அல்லது பாக்கெட் சேர்க்க வேண்டும்? அளவுடன் மீண்டும் சொல்லுங்கள்.`,
          romanText: `${safeName} ethanai kilo alladhu packet serkka vendum? Alavudan meendum sollungal.`,
        };
      case 'ml':
        return {
          nativeText: `${safeName} എത്ര കിലോ അല്ലെങ്കിൽ പാക്കറ്റ് സ്റ്റോക്കിൽ ചേർക്കണം? ദയവായി അളവോടെ വീണ്ടും പറയൂ.`,
          romanText: `${safeName} ethra kilo allengil packet cherkkanam? Dayavayi veendum parayoo.`,
        };
      case 'hi':
        return {
          nativeText: `${safeName} का कितना किलो या पैकेट स्टॉक जोड़ना है? कृपया मात्रा के साथ फिर से बोलें।`,
          romanText: `${safeName} ka kitna kilo ya packet stock jodna hai? Kripya matra ke saath phir bolein.`,
        };
      case 'mr':
        return {
          nativeText: `${safeName} किती किलो किंवा पॅकेट स्टॉकमध्ये जोडायचे आहे? कृपया प्रमाणासह पुन्हा सांगा.`,
          romanText: `${safeName} kiti kilo kinva packet stock madhe jodayche? Krupaya punha sanga.`,
        };
      default:
        return {
          nativeText: `How many kilos or packets of ${safeName} should I add to stock? Please repeat with the quantity.`,
          romanText: `How many kilos or packets of ${safeName} should I add to stock? Please repeat with the quantity.`,
        };
    }
  }

  switch (lang) {
    case 'kn':
      return {
        nativeText: 'ವಸ್ತುವಿನ ಹೆಸರು ಮತ್ತು ಪ್ರಮಾಣ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಉದಾ: "25 kg ಅಕ್ಕಿ" ಎಂದು ಮತ್ತೆ ಹೇಳಿ.',
        romanText: 'Item hesaru mattu pramaana spashtavagi kelisalilla. Dayavittu 25 kg rice endu matte heli.',
      };
    case 'te':
      return {
        nativeText: 'వస్తువు పేరు మరియు పరిమాణం స్పష్టంగా వినిపించలేదు. దయచేసి "25 కిలో బియ్యం" అని మళ్ళీ చెప్పండి.',
        romanText: 'Vasthuvu peru mariyu parimanam vinipinchaledu. Dayachesi 25 kg biyyam ani malli cheppandi.',
      };
    case 'ta':
      return {
        nativeText: 'பொருள் பெயர் மற்றும் அளவு தெளிவாக இல்லை. தயவுசெய்து "25 கிலோ அரிசி" என மீண்டும் சொல்லுங்கள்.',
        romanText: 'Porul peyar matrum alavu thelivaga illai. Dayavuseidhu 25 kg arisi ena meendum sollungal.',
      };
    case 'ml':
      return {
        nativeText: 'സാധനത്തിന്റെ പേരും അളവും വ്യക്തമായില്ല. ദയവായി "25 കിലോ അരി" എന്ന് വീണ്ടും പറയൂ.',
        romanText: 'Sadhanathinte perum alavum vyakthamayilla. Dayavayi 25 kg ari ennu veendum parayoo.',
      };
    case 'hi':
      return {
        nativeText: 'सामान का नाम और मात्रा स्पष्ट नहीं समझ आई। कृपया "25 किलो चावल" जैसा फिर से बोलें।',
        romanText: 'Saman ka naam aur matra samajh nahi aayi. Kripya 25 kilo chawal phir se bolein.',
      };
    case 'mr':
      return {
        nativeText: 'वस्तूचे नाव आणि प्रमाण स्पष्ट समजले नाही. कृपया "25 किलो तांदूळ" असे पुन्हा सांगा.',
        romanText: 'Vastuche naav ani praman samajle nahi. Krupaya 25 kilo tandul ase punha sanga.',
      };
    default:
      return {
        nativeText: 'I did not catch the product name and quantity clearly. Please repeat, for example "25 kg Rice".',
        romanText: 'I did not catch the product name and quantity clearly. Please repeat, for example "25 kg Rice".',
      };
  }
}
