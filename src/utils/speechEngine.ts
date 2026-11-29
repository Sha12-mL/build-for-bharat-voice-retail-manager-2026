import { VoiceLangCode } from '../types';

export type SpeechSpeed = 'slow' | 'normal';

export interface VoiceMatchStatus {
  supported: boolean;
  targetLang: VoiceLangCode;
  voice: SpeechSynthesisVoice | null;
  matchQuality:
    | 'exact'
    | 'language_prefix'
    | 'cloud_neural'
    | 'closest_fallback'
    | 'default_browser'
    | 'unavailable';
  voiceName: string;
  voiceLang: string;
  limitationNotice: string | null;
}

export interface SpeakOptions {
  text: string;
  fallbackSpeechText?: string;
  lang: VoiceLangCode;
  speed: SpeechSpeed;
  enabled: boolean;
  dedupeKey?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
  onStatusChange?: (status: VoiceMatchStatus) => void;
}

const LANG_HUMAN_NAME: Record<VoiceLangCode, string> = {
  'kn-IN': 'Kannada',
  'te-IN': 'Telugu',
  'ta-IN': 'Tamil',
  'ml-IN': 'Malayalam',
  'hi-IN': 'Hindi',
  'mr-IN': 'Marathi',
  'en-IN': 'English',
};

const LANG_NAME_KEYWORDS: Record<string, string[]> = {
  kn: ['kannada', 'ಕನ್ನಡ'],
  te: ['telugu', 'తెలుగు'],
  ta: ['tamil', 'தமிழ்'],
  ml: ['malayalam', 'മലയാളം'],
  hi: ['hindi', 'हिन्दी', 'हिंदी'],
  mr: ['marathi', 'मराठी'],
  en: ['english'],
};

let cachedVoices: SpeechSynthesisVoice[] = [];
let lastSpokenSignature = '';
let lastSpokenAt = 0;
let activeEndTimer: number | null = null;
let activeUtteranceRef: SpeechSynthesisUtterance | null = null;
let activeAudioRef: HTMLAudioElement | null = null;
let activeAbortController: AbortController | null = null;
let speechGenerationId = 0;

// Assume server-side Gemini Neural TTS is available in full-stack runtime until proven unavailable (e.g. offline/no key)
let cloudTtsAvailable = true;
let cloudProbePromise: Promise<boolean> | null = null;
const cloudAudioBlobUrlCache = new Map<string, string>();
const MAX_AUDIO_CACHE_ENTRIES = 60;

function refreshVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  try {
    const list = window.speechSynthesis.getVoices();
    if (list && list.length > 0) {
      cachedVoices = list;
    }
    return cachedVoices;
  } catch {
    return [];
  }
}

export async function probeCloudTtsAvailability(onChanged?: () => void): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return cloudTtsAvailable;
  }
  if (!cloudProbePromise) {
    cloudProbePromise = fetch('/api/voice/tts/status')
      .then(async (res) => {
        if (!res.ok) return false;
        const data = await res.json();
        return Boolean(data?.available);
      })
      .catch(() => false)
      .then((available) => {
        if (cloudTtsAvailable !== available) {
          cloudTtsAvailable = available;
          onChanged?.();
        }
        return available;
      });
  }
  return cloudProbePromise;
}

export function subscribeVoicesChanged(cb: () => void): () => void {
  probeCloudTtsAvailability(cb);
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return () => {};
  }
  refreshVoices();
  const handler = () => {
    refreshVoices();
    cb();
  };
  try {
    window.speechSynthesis.addEventListener('voiceschanged', handler);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', handler);
  } catch {
    const prev = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = handler;
    return () => {
      if (window.speechSynthesis.onvoiceschanged === handler) {
        window.speechSynthesis.onvoiceschanged = prev || null;
      }
    };
  }
}

export function getSpeechSynthesisSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const hasWebSpeech =
    'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined';
  const hasHtmlAudio = typeof window.Audio !== 'undefined';
  return hasWebSpeech || (cloudTtsAvailable && hasHtmlAudio);
}

export function selectBestVoice(targetLang: VoiceLangCode): VoiceMatchStatus {
  const webSpeechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';
  const langName = LANG_HUMAN_NAME[targetLang] || targetLang;

  if (!webSpeechSupported && !cloudTtsAvailable) {
    return {
      supported: false,
      targetLang,
      voice: null,
      matchQuality: 'unavailable',
      voiceName: 'Unavailable',
      voiceLang: '',
      limitationNotice:
        'Browser speech synthesis is unavailable — responses will be shown as text.',
    };
  }

  const voices = webSpeechSupported ? refreshVoices() : [];
  const targetLower = targetLang.toLowerCase();
  const prefix = targetLower.split('-')[0];
  const keywords = LANG_NAME_KEYWORDS[prefix] || [];

  const scoreVoice = (v: SpeechSynthesisVoice) => {
    const name = v.name.toLowerCase();
    let score = 0;
    if (name.includes('google')) score += 4;
    if (name.includes('natural') || name.includes('neural')) score += 3;
    if (name.includes('microsoft')) score += 2;
    if (v.localService) score += 1;
    return score;
  };

  // 1. Exact lang code match (e.g. kn-IN)
  const exactMatches = voices
    .filter((v) => v.lang.toLowerCase().replace('_', '-') === targetLower)
    .sort((a, b) => scoreVoice(b) - scoreVoice(a));

  if (exactMatches.length > 0) {
    const chosen = exactMatches[0];
    return {
      supported: true,
      targetLang,
      voice: chosen,
      matchQuality: 'exact',
      voiceName: chosen.name,
      voiceLang: chosen.lang,
      limitationNotice: null,
    };
  }

  // 2. Prefix or voice-name match (e.g. kn, kn-*, "Google ಕನ್ನಡ", "Kannada India")
  const prefixMatches = voices
    .filter((v) => {
      const vl = v.lang.toLowerCase().replace('_', '-');
      const vn = v.name.toLowerCase();
      return (
        vl === prefix ||
        vl.startsWith(`${prefix}-`) ||
        keywords.some((kw) => vn.includes(kw))
      );
    })
    .sort((a, b) => scoreVoice(b) - scoreVoice(a));

  if (prefixMatches.length > 0) {
    const chosen = prefixMatches[0];
    return {
      supported: true,
      targetLang,
      voice: chosen,
      matchQuality: 'language_prefix',
      voiceName: chosen.name,
      voiceLang: chosen.lang,
      limitationNotice: null,
    };
  }

  const fallbackVoice =
    voices.find((v) => v.lang.toLowerCase().replace('_', '-') === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en-')) ||
    voices[0] ||
    null;

  // 3. When the device lacks a local/OS voice for this regional language (e.g. Windows has only Microsoft Ravi en-IN),
  // use Cloud Neural TTS so Kannada, Telugu, Tamil, Malayalam, Hindi, etc. speak natively without errors or fallback notices.
  if (cloudTtsAvailable && typeof window !== 'undefined' && typeof window.Audio !== 'undefined') {
    return {
      supported: true,
      targetLang,
      voice: fallbackVoice,
      matchQuality: 'cloud_neural',
      voiceName: `Cloud ${langName} Neural`,
      voiceLang: targetLang,
      limitationNotice: null,
    };
  }

  if (voices.length === 0 || !fallbackVoice) {
    return {
      supported: true,
      targetLang,
      voice: null,
      matchQuality: 'default_browser',
      voiceName: 'Browser Default',
      voiceLang: targetLang,
      limitationNotice: `Voice list loading or managed by OS for ${langName} (${targetLang}).`,
    };
  }

  return {
    supported: true,
    targetLang,
    voice: fallbackVoice,
    matchQuality: 'closest_fallback',
    voiceName: fallbackVoice.name,
    voiceLang: fallbackVoice.lang,
    limitationNotice: `Exact ${langName} (${targetLang}) voice not installed on this device — speaking via closest available voice (${fallbackVoice.name}, ${fallbackVoice.lang}).`,
  };
}

export function stopSpeaking(): void {
  speechGenerationId += 1;
  if (activeEndTimer !== null) {
    window.clearTimeout(activeEndTimer);
    activeEndTimer = null;
  }
  if (activeAbortController) {
    try {
      activeAbortController.abort();
    } catch {
      // Ignore abort errors
    }
    activeAbortController = null;
  }
  if (activeAudioRef) {
    try {
      activeAudioRef.onplay = null;
      activeAudioRef.onended = null;
      activeAudioRef.onerror = null;
      activeAudioRef.pause();
      activeAudioRef.currentTime = 0;
    } catch {
      // Ignore audio cleanup errors
    }
    activeAudioRef = null;
  }
  activeUtteranceRef = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors
    }
  }
}

export function getRateValue(speed: SpeechSpeed): number {
  return speed === 'slow' ? 0.8 : 1.0;
}

function hasNonAsciiScript(text: string): boolean {
  return /[^\x00-\x7F]/.test(text);
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

function speakWithBrowserSpeechSynthesis({
  cleanText,
  fallbackSpeechText,
  lang,
  speed,
  status,
  genId,
  onStart,
  onEnd,
  onError,
}: {
  cleanText: string;
  fallbackSpeechText?: string;
  lang: VoiceLangCode;
  speed: SpeechSpeed;
  status: VoiceMatchStatus;
  genId: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}) {
  if (genId !== speechGenerationId) return;

  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof window.SpeechSynthesisUtterance === 'undefined'
  ) {
    onError?.('Speech synthesis is unavailable in this browser — showing text response.');
    onEnd?.();
    return;
  }

  const usesEnglishFallbackVoice =
    Boolean(status.voice) &&
    status.voice!.lang.toLowerCase().startsWith('en') &&
    !lang.toLowerCase().startsWith('en') &&
    hasNonAsciiScript(cleanText) &&
    Boolean(fallbackSpeechText?.trim());

  const spokenPayload = usesEnglishFallbackVoice ? fallbackSpeechText!.trim() : cleanText;

  try {
    const utterance = new SpeechSynthesisUtterance(spokenPayload);
    activeUtteranceRef = utterance;
    utterance.lang =
      status.voice && status.matchQuality !== 'exact' && status.matchQuality !== 'language_prefix'
        ? status.voice.lang
        : lang;
    if (status.voice) {
      utterance.voice = status.voice;
    }
    utterance.rate = getRateValue(speed);
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    let finished = false;
    const finishOnce = () => {
      if (finished || genId !== speechGenerationId) return;
      finished = true;
      if (activeEndTimer !== null) {
        window.clearTimeout(activeEndTimer);
        activeEndTimer = null;
      }
      if (activeUtteranceRef === utterance) {
        activeUtteranceRef = null;
      }
      onEnd?.();
    };

    utterance.onstart = () => {
      if (genId === speechGenerationId) {
        onStart?.();
      }
    };

    utterance.onend = () => {
      finishOnce();
    };

    utterance.onerror = (event) => {
      if (genId !== speechGenerationId) return;
      const errCode = event?.error || '';
      if (errCode !== 'interrupted' && errCode !== 'canceled') {
        onError?.(`Voice output error (${errCode || 'unknown'}) — text response shown.`);
      }
      finishOnce();
    };

    const estimatedMs = Math.max(
      2800,
      Math.min(35000, Math.round((spokenPayload.length * 105) / getRateValue(speed)))
    );
    activeEndTimer = window.setTimeout(() => {
      finishOnce();
    }, estimatedMs);

    window.speechSynthesis.speak(utterance);
  } catch {
    onError?.('Unable to play voice output — text response shown.');
    onEnd?.();
  }
}

async function speakWithCloudNeuralTts({
  cleanText,
  fallbackSpeechText,
  lang,
  speed,
  status,
  genId,
  onStart,
  onEnd,
  onError,
  onStatusChange,
}: {
  cleanText: string;
  fallbackSpeechText?: string;
  lang: VoiceLangCode;
  speed: SpeechSpeed;
  status: VoiceMatchStatus;
  genId: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
  onStatusChange?: (status: VoiceMatchStatus) => void;
}) {
  const cacheKey = `${lang.toLowerCase()}::${cleanText}`;
  let blobUrl = cloudAudioBlobUrlCache.get(cacheKey);

  if (!blobUrl) {
    const controller = new AbortController();
    activeAbortController = controller;

    try {
      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText, lang }),
        signal: controller.signal,
      });

      if (genId !== speechGenerationId) return;

      if (!res.ok) {
        if (res.status === 503) {
          cloudTtsAvailable = false;
          const downgraded = selectBestVoice(lang);
          onStatusChange?.(downgraded);
          speakWithBrowserSpeechSynthesis({
            cleanText,
            fallbackSpeechText,
            lang,
            speed,
            status: downgraded,
            genId,
            onStart,
            onEnd,
            onError,
          });
          return;
        }
        throw new Error(`TTS HTTP ${res.status}`);
      }

      const data = await res.json();
      if (genId !== speechGenerationId) return;

      if (!data?.audioBase64) {
        throw new Error('Empty audio payload');
      }

      blobUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      if (cloudAudioBlobUrlCache.size >= MAX_AUDIO_CACHE_ENTRIES) {
        const oldestKey = cloudAudioBlobUrlCache.keys().next().value;
        if (oldestKey) {
          const oldUrl = cloudAudioBlobUrlCache.get(oldestKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          cloudAudioBlobUrlCache.delete(oldestKey);
        }
      }
      cloudAudioBlobUrlCache.set(cacheKey, blobUrl);
    } catch (err) {
      if (genId !== speechGenerationId) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      // Graceful local fallback without leaving the shopkeeper silent
      speakWithBrowserSpeechSynthesis({
        cleanText,
        fallbackSpeechText,
        lang,
        speed,
        status,
        genId,
        onStart,
        onEnd,
        onError,
      });
      return;
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
    }
  }

  if (genId !== speechGenerationId) return;

  try {
    const audio = new Audio(blobUrl);
    activeAudioRef = audio;
    audio.playbackRate = getRateValue(speed);

    let finished = false;
    const finishOnce = () => {
      if (finished || genId !== speechGenerationId) return;
      finished = true;
      if (activeEndTimer !== null) {
        window.clearTimeout(activeEndTimer);
        activeEndTimer = null;
      }
      if (activeAudioRef === audio) {
        activeAudioRef = null;
      }
      onEnd?.();
    };

    audio.onplay = () => {
      if (genId === speechGenerationId) {
        onStart?.();
      }
    };
    audio.onended = () => finishOnce();
    audio.onerror = () => {
      if (genId !== speechGenerationId) return;
      finishOnce();
    };

    const estimatedCloudMs = Math.max(
      15000,
      Math.min(45000, Math.round((cleanText.length * 130) / getRateValue(speed)))
    );
    activeEndTimer = window.setTimeout(() => {
      finishOnce();
    }, estimatedCloudMs);

    await audio.play();
  } catch {
    if (genId !== speechGenerationId) return;
    // Fallback if browser autoplay policy blocks <audio> playback
    speakWithBrowserSpeechSynthesis({
      cleanText,
      fallbackSpeechText,
      lang,
      speed,
      status,
      genId,
      onStart,
      onEnd,
      onError,
    });
  }
}

export function speakVoiceResponse({
  text,
  fallbackSpeechText,
  lang,
  speed,
  enabled,
  dedupeKey,
  onStart,
  onEnd,
  onError,
  onStatusChange,
}: SpeakOptions): VoiceMatchStatus {
  const status = selectBestVoice(lang);
  const cleanText = text.trim();

  if (!cleanText) {
    onEnd?.();
    return status;
  }

  // Deduplicate rapid repeated triggers of the exact same spoken phrase
  const now = Date.now();
  const sig = `${dedupeKey || cleanText}::${lang}`;
  if (sig === lastSpokenSignature && now - lastSpokenAt < 1100) {
    return status;
  }
  lastSpokenSignature = sig;
  lastSpokenAt = now;

  if (!enabled) {
    stopSpeaking();
    onEnd?.();
    return status;
  }

  if (!status.supported) {
    onError?.(
      status.limitationNotice ||
        'Speech output is unavailable in this browser — showing text response.'
    );
    onEnd?.();
    return status;
  }

  // Always stop any previous speech before starting a new utterance
  stopSpeaking();
  const genId = speechGenerationId;

  if (status.matchQuality === 'cloud_neural') {
    void speakWithCloudNeuralTts({
      cleanText,
      fallbackSpeechText,
      lang,
      speed,
      status,
      genId,
      onStart,
      onEnd,
      onError,
      onStatusChange,
    });
    return status;
  }

  speakWithBrowserSpeechSynthesis({
    cleanText,
    fallbackSpeechText,
    lang,
    speed,
    status,
    genId,
    onStart,
    onEnd,
    onError,
  });

  return status;
}

