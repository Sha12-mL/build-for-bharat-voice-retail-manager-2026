import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceLangCode } from '../types';
import { voiceCodeToAppLang } from './i18n';
import {
  detectPureListStartCommand,
  detectTrailingListTrigger,
  hasListTriggerPhrase,
  stripListTriggerPhrase,
} from './listTriggers';
import { stopSpeaking } from './speechEngine';
import { parseYesNoUtterance } from './voiceResponses';

export { stripListTriggerPhrase };

export type VoiceInputStatus = 'idle' | 'listening' | 'processing' | 'stopped' | 'error';

export interface VoiceCaptureOutput {
  audioBase64?: string;
  mimeType?: string;
  browserTranscript?: string;
  lowConfidenceNoise?: boolean;
}

interface UseVoiceRecorderOptions {
  lang: string;
  onCaptureComplete: (output: VoiceCaptureOutput) => Promise<void>;
  onError: (message: string) => void;
  autoSubmitOnListPhrase?: boolean;
  confirmMode?: boolean;
  autoListenKey?: number;
  cancelKey?: number;
}

const YES_NO_CONFIRM_REGEX =
  /(?:\b(?:h[ao]udu|howdu|hudu|yes|yeah|yep|yup|ok|okay|sure|confirm|add(?:\s+it)?|proceed|haan|ha|ji|theek\s+hai|thik\s+hai|jod\s+do|chahiye|avunu|sare|cherchu|kavali|aama?|aamaam|seri|ser|vendum|athe|shari|cherkkuka|venam|ho|hoy|sari|serisu|beku|madu|illa|illai|no|nope|cancel|stop|beda|serisabeda|madabeda|nahi|nahin|mat\s+jodo|nahi\s+chahiye|oddu|vaddu|vaddhu|vaddu\s+cherchaku|kaadu|kadu|vendaam|vendam|venda|serkka\s+vendam|cherkkaruthu|nako|don'?t\s+add|not\s+now)\b|(?:^|[\s.,!?;:।])(?:ಹೌದು(?:\s+ಸೇರಿಸು)?|ಸರಿ|ಸೇರಿಸು|ಬೇಕು|ಮಾಡು|ಇಲ್ಲ|ಬೇಡ|ಸೇರಿಸಬೇಡ|ಮಾಡಬೇಡ|అవును|సరే|చేర్చు|కావాలి|కాదు|వద్దు(?:\s+చేర్చకు)?|ஆம்|சரி|சேர்|வேண்டும்|இல்லை|வேண்டாம்|சேர்க்க\s+வேண்டாம்|അതെ|ശരി|ചേർക്കുക|വേണം|ഇല്ല|വേണ്ട|ചേർക്കരുത്|हाँ|हां|जी\s*हाँ|जी\s*हां|जी|ठीक\s*है|जोड़\s*दो|चाहिए|नहीं|नही|मत\s*जोड़ो|नहीं\s*चाहिए|होय|हो|नाही|नको)(?=$|[\s.,!?;:।]))/i;

const MAX_TOTAL_RECOGNITION_RESTARTS = 50;
const MAX_SILENT_RECOGNITION_RESTARTS = 5;
const MIN_AUDIO_BLOB_BYTES = 450;
const MIN_SPEECH_PEAK_RMS = 0.011;

/**
 * Builds browser-supported getUserMedia audio constraints favoring normal speaking volume
 * (autoGainControl) and shop background noise attenuation (echoCancellation, noiseSuppression).
 */
export function buildMicrophoneAudioConstraints(
  supported?: MediaTrackSupportedConstraints
): MediaTrackConstraints | boolean {
  const constraints: MediaTrackConstraints = {};
  if (!supported || supported.echoCancellation !== false) {
    constraints.echoCancellation = { ideal: true };
  }
  if (!supported || supported.noiseSuppression !== false) {
    constraints.noiseSuppression = { ideal: true };
  }
  if (!supported || supported.autoGainControl !== false) {
    constraints.autoGainControl = { ideal: true };
  }
  if (!supported || supported.channelCount !== false) {
    constraints.channelCount = { ideal: 1 };
  }
  return Object.keys(constraints).length > 0 ? constraints : true;
}

/**
 * Merges accumulated transcript segments across SpeechRecognition results/restarts without
 * overwriting earlier dictated items or duplicating trailing/leading overlaps.
 */
export function mergeTranscriptChunks(existing: string, incoming: string): string {
  const cleanExisting = existing.replace(/\s+/g, ' ').trim();
  const cleanIncoming = incoming.replace(/\s+/g, ' ').trim();

  if (!cleanExisting) return cleanIncoming;
  if (!cleanIncoming) return cleanExisting;

  const existingLower = cleanExisting.toLowerCase();
  const incomingLower = cleanIncoming.toLowerCase();

  if (incomingLower === existingLower || incomingLower.startsWith(`${existingLower} `)) {
    return cleanIncoming;
  }
  if (existingLower === incomingLower || existingLower.endsWith(` ${incomingLower}`)) {
    return cleanExisting;
  }

  const existingWords = cleanExisting.split(' ');
  const incomingWords = cleanIncoming.split(' ');
  const maxOverlap = Math.min(8, existingWords.length, incomingWords.length);

  const normalizeWord = (w: string) =>
    w.replace(/^[.,!?;:।]+|[.,!?;:।]+$/g, '').toLowerCase();

  let overlapLen = 0;
  for (let len = maxOverlap; len >= 1; len--) {
    const tail = existingWords.slice(-len).map(normalizeWord).join(' ');
    const head = incomingWords.slice(0, len).map(normalizeWord).join(' ');
    if (tail && tail === head) {
      overlapLen = len;
      break;
    }
  }

  const remainder = incomingWords.slice(overlapLen).join(' ');
  if (!remainder) return cleanExisting;
  return `${cleanExisting} ${remainder}`.replace(/\s+/g, ' ').trim();
}

function joinTranscriptPiecesDeduplicated(pieces: string[]): string {
  let acc = '';
  for (const p of pieces) {
    acc = mergeTranscriptChunks(acc, p);
  }
  return acc;
}

function hasUsableSpeechSignal(piece: string): boolean {
  if (parseYesNoUtterance(piece) !== null || YES_NO_CONFIRM_REGEX.test(piece)) {
    return true;
  }
  return (
    /\d/.test(piece) ||
    detectPureListStartCommand(piece).matched ||
    /(?:rice|sugar|oil|salt|dal|milk|atta|ragi|jeera|ghee|tea|coffee|onion|poha|soap|biscuit|jaggery|stock|restock|alert|rate|price|list|start|add|show|tell|what|which|kg|kilo|pkt|packet|ltr|yes|no|madu|cheyyi|pannu|cheyyoo|banao|karo|howdu|illa|avunu|oddu|aama|vendaam|athe|venda|haan|nahi|ಅಕ್ಕಿ|ಸಕ್ಕರೆ|ಎಣ್ಣೆ|ಉಪ್ಪು|ಬೇಳೆ|ಹಾಲು|ರಾಗಿ|ಬಿಲ್|ಲಿಸ್ಟ್|ಲಿಷ್ಟ್|ಪಟ್ಟಿ|ಸ್ಟಾಕ್|ಕಡಿಮೆ|ಅಲರ್ಟ್|ಸೇರಿಸು|ಮಾಡು|ಹೌದು|ಇಲ್ಲ|चावल|चीनी|तेल|नमक|दाल|दूध|लिस्ट|स्टॉक|कम|अलर्ट|जोड़ो|बनाओ|हाँ|नहीं|बिయ్యం|అన్నం|చక్కెర|షుగర్|నూనె|ఉప్పు|పప్పు|లిస్ట్|స్టాక్|తక్కువ|అలర్ట్|చేయి|జోడించు|అవును|వద్దు|அரிசி|சர்க்கரை|எண்ணெய்|உப்பு|பருப்பு|லிஸ்ட்|பட்டியல்|ஸ்டாக்|இருப்பு|குறை|பண்ணு|சேர்|ஆம்|வேண்டாம்|അരി|പഞ്ചസാര|എണ്ണ|ഉപ്പ്|പരിപ്പ്|ലിസ്റ്റ്|പട്ടിക|സ്റ്റോക്ക്|കുറ|ചെയ്യൂ|ചേർക്കൂ|അതെ|വേണ്ട)/i.test(
      piece
    )
  );
}

function getTriggerDebounceMs(triggerPhrase: string, hasFinalTrigger: boolean): number {
  const words = triggerPhrase.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    return hasFinalTrigger ? 1500 : 1850;
  }
  return hasFinalTrigger ? 750 : 1250;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read audio blob'));
    reader.readAsDataURL(blob);
  });
}

function mapMicErrorMessage(err: unknown): string {
  const errName = err instanceof Error ? err.name : '';
  if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
    return 'Microphone permission denied — allow mic access in browser settings or type below.';
  }
  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return 'No microphone detected on this device — connect a mic or type below.';
  }
  if (errName === 'NotReadableError' || errName === 'TrackStartError') {
    return 'Microphone is busy in another app/tab — close it and try again, or type below.';
  }
  if (errName === 'SecurityError') {
    return 'Microphone requires a secure HTTPS connection — please type below.';
  }
  return 'Could not start microphone — please try again or type below.';
}

export function useVoiceRecorder({
  lang,
  onCaptureComplete,
  onError,
  autoSubmitOnListPhrase = true,
  confirmMode = false,
  autoListenKey = 0,
  cancelKey = 0,
}: UseVoiceRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [voiceInputStatus, setVoiceInputStatus] = useState<VoiceInputStatus>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [interimText, setInterimText] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const langRef = useRef(lang);
  langRef.current = lang;
  const autoSubmitRef = useRef(autoSubmitOnListPhrase);
  autoSubmitRef.current = autoSubmitOnListPhrase;
  const confirmModeRef = useRef(confirmMode);
  confirmModeRef.current = confirmMode;
  const isProcessingRef = useRef(false);
  isProcessingRef.current = isProcessing;
  const onCaptureCompleteRef = useRef(onCaptureComplete);
  onCaptureCompleteRef.current = onCaptureComplete;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const isRecordingRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const accumulatedTranscriptRef = useRef<string>('');
  const currentSessionTranscriptRef = useRef<string>('');
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const safetyTimeoutRef = useRef<number | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const triggerDebounceRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const speechOnlyModeRef = useRef(false);
  const totalRestartsRef = useRef(0);
  const silentRestartCountRef = useRef(0);
  const hasNewSpeechInSessionRef = useRef(false);
  const consecutiveErrorCountRef = useRef(0);
  const disableSpeechRestartRef = useRef(false);
  const captureDispatchedRef = useRef(false);
  const lastSubmittedTranscriptRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const peakRmsRef = useRef(0);
  const speechActiveFramesRef = useRef(0);
  const lowConfidenceNoiseCountRef = useRef(0);
  const lastAutoListenKeyRef = useRef(autoListenKey);
  const lastCancelKeyRef = useRef(cancelKey);

  const getCombinedTranscript = useCallback(() => {
    return mergeTranscriptChunks(
      accumulatedTranscriptRef.current,
      currentSessionTranscriptRef.current
    );
  }, []);

  const cleanupStreams = useCallback(() => {
    isRecordingRef.current = false;

    if (safetyTimeoutRef.current) {
      window.clearTimeout(safetyTimeoutRef.current);
      safetyTimeoutRef.current = null;
    }
    if (timerIntervalRef.current) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (triggerDebounceRef.current) {
      window.clearTimeout(triggerDebounceRef.current);
      triggerDebounceRef.current = null;
    }
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      streamRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      cleanupStreams();
    };
  }, [cleanupStreams]);

  const dispatchCaptureOnce = useCallback(async (output: VoiceCaptureOutput) => {
    if (captureDispatchedRef.current) return;
    captureDispatchedRef.current = true;

    const cleanTranscript = (output.browserTranscript || '').trim().toLowerCase();
    const now = Date.now();
    if (
      cleanTranscript &&
      !output.audioBase64 &&
      cleanTranscript === lastSubmittedTranscriptRef.current.text &&
      now - lastSubmittedTranscriptRef.current.at < 2500
    ) {
      setVoiceInputStatus('stopped');
      return;
    }

    if (cleanTranscript) {
      lastSubmittedTranscriptRef.current = { text: cleanTranscript, at: now };
    }

    setIsProcessing(true);
    setVoiceInputStatus('processing');
    try {
      await onCaptureCompleteRef.current(output);
      setVoiceInputStatus('stopped');
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to process voice command.';
      setVoiceError(errMsg);
      setVoiceInputStatus('error');
    } finally {
      setIsProcessing(false);
      setInterimText('');
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (!isRecordingRef.current) return;
    isRecordingRef.current = false;

    if (triggerDebounceRef.current) {
      window.clearTimeout(triggerDebounceRef.current);
      triggerDebounceRef.current = null;
    }
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }

    if (currentSessionTranscriptRef.current) {
      accumulatedTranscriptRef.current = mergeTranscriptChunks(
        accumulatedTranscriptRef.current,
        currentSessionTranscriptRef.current
      );
      currentSessionTranscriptRef.current = '';
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        cleanupStreams();
        setIsRecording(false);
        setVoiceInputStatus('stopped');
      }
    } else {
      cleanupStreams();
      setIsRecording(false);
      setVoiceInputStatus('stopped');
    }
  }, [cleanupStreams]);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    isRecordingRef.current = false;
    setIsRecording(false);
    setInterimText('');
    setElapsedSeconds(0);
    setVoiceInputStatus('stopped');
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    cleanupStreams();
  }, [cleanupStreams]);

  const startSpeechRecognitionLoop = useCallback(() => {
    const SpeechRecognition =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

    if (!SpeechRecognition) return false;

    const launch = () => {
      if (!isRecordingRef.current || cancelledRef.current || disableSpeechRestartRef.current) {
        return;
      }

      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const recognition = new (SpeechRecognition as any)();
        recognition.lang = langRef.current;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        currentSessionTranscriptRef.current = '';
        hasNewSpeechInSessionRef.current = false;

        recognition.onstart = () => {
          if (isRecordingRef.current && !cancelledRef.current) {
            setVoiceInputStatus('listening');
            setVoiceError(null);
          }
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        recognition.onresult = (event: any) => {
          silentRestartCountRef.current = 0;
          consecutiveErrorCountRef.current = 0;

          const finalPieces: string[] = [];
          const interimPieces: string[] = [];
          let hasFinalYesNo = false;
          let hasFinalTrigger = false;

          const activeAppLang = voiceCodeToAppLang(langRef.current as VoiceLangCode);

          for (let i = 0; i < event.results.length; i++) {
            const res = event.results[i];
            const alt0 = res[0];
            const piece = String(alt0?.transcript || '').trim();
            if (!piece) continue;

            const confidence =
              typeof alt0?.confidence === 'number' ? alt0.confidence : 0;

            if (res.isFinal) {
              // Discard clear low-confidence background noise unless it contains recognizable grocery/number words
              if (confidence > 0 && confidence < 0.3 && !hasUsableSpeechSignal(piece)) {
                lowConfidenceNoiseCountRef.current += 1;
                continue;
              }
              finalPieces.push(piece);
              const snapshot = mergeTranscriptChunks(
                accumulatedTranscriptRef.current,
                joinTranscriptPiecesDeduplicated(finalPieces)
              );
              if (
                hasListTriggerPhrase(snapshot, activeAppLang) ||
                detectPureListStartCommand(snapshot, activeAppLang).matched
              ) {
                hasFinalTrigger = true;
              }
              if (YES_NO_CONFIRM_REGEX.test(piece) || parseYesNoUtterance(piece) !== null) {
                hasFinalYesNo = true;
              }
            } else {
              interimPieces.push(piece);
            }
          }

          const finalsJoined = joinTranscriptPiecesDeduplicated(finalPieces);
          const interimJoined = joinTranscriptPiecesDeduplicated(interimPieces);
          const sessionText = mergeTranscriptChunks(finalsJoined, interimJoined);

          if (sessionText) {
            hasNewSpeechInSessionRef.current = true;
          }

          currentSessionTranscriptRef.current = sessionText;
          const combined = getCombinedTranscript();
          setInterimText(combined);

          if (confirmModeRef.current) {
            const hasConfirmMatch =
              YES_NO_CONFIRM_REGEX.test(combined) ||
              parseYesNoUtterance(combined) !== null ||
              parseYesNoUtterance(sessionText) !== null;
            if (hasConfirmMatch) {
              if (triggerDebounceRef.current) {
                window.clearTimeout(triggerDebounceRef.current);
              }
              triggerDebounceRef.current = window.setTimeout(
                () => {
                  if (isRecordingRef.current && !cancelledRef.current) {
                    stopRecording();
                  }
                },
                hasFinalYesNo ? 350 : 600
              );
              return;
            }
          }

          const pureStartMatch =
            !confirmModeRef.current && autoSubmitRef.current
              ? detectPureListStartCommand(combined, activeAppLang)
              : { matched: false, phrase: '', lang: null };

          const triggerMatch = autoSubmitRef.current
            ? detectTrailingListTrigger(combined, activeAppLang)
            : { matched: false, phrase: '', lang: null };

          if (triggerMatch.matched || pureStartMatch.matched) {
            const itemsPart = stripListTriggerPhrase(combined);
            if (itemsPart.length >= 2 && !pureStartMatch.matched) {
              if (triggerDebounceRef.current) {
                window.clearTimeout(triggerDebounceRef.current);
              }
              triggerDebounceRef.current = window.setTimeout(
                () => {
                  if (isRecordingRef.current && !cancelledRef.current) {
                    stopRecording();
                  }
                },
                getTriggerDebounceMs(triggerMatch.phrase, hasFinalTrigger)
              );
            } else if (pureStartMatch.matched) {
              if (triggerDebounceRef.current) {
                window.clearTimeout(triggerDebounceRef.current);
              }
              triggerDebounceRef.current = window.setTimeout(
                () => {
                  if (isRecordingRef.current && !cancelledRef.current) {
                    stopRecording();
                  }
                },
                hasFinalTrigger ? 850 : 1350
              );
            }
          } else if (triggerDebounceRef.current) {
            window.clearTimeout(triggerDebounceRef.current);
            triggerDebounceRef.current = null;
          }
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        recognition.onerror = (ev: any) => {
          const errCode = ev?.error || 'unknown';
          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            disableSpeechRestartRef.current = true;
            if (speechOnlyModeRef.current && !cancelledRef.current) {
              const msg =
                'Microphone permission denied — allow mic access in browser settings or type below.';
              setVoiceError(msg);
              setVoiceInputStatus('error');
              isRecordingRef.current = false;
              setIsRecording(false);
              cleanupStreams();
              onErrorRef.current(msg);
            }
            return;
          }

          if (errCode === 'network') {
            disableSpeechRestartRef.current = true;
            if (speechOnlyModeRef.current && !cancelledRef.current) {
              const msg =
                'Browser speech recognition network unavailable — please type your command below.';
              setVoiceError(msg);
              setVoiceInputStatus('error');
              isRecordingRef.current = false;
              setIsRecording(false);
              cleanupStreams();
              onErrorRef.current(msg);
            }
            return;
          }

          if (errCode === 'audio-capture' && !speechOnlyModeRef.current) {
            // MediaRecorder holds mic stream; avoid conflicting recognition restarts while still recording audio
            disableSpeechRestartRef.current = true;
            return;
          }

          if (errCode === 'no-speech' || errCode === 'aborted') {
            consecutiveErrorCountRef.current += 1;
            if (consecutiveErrorCountRef.current >= MAX_SILENT_RECOGNITION_RESTARTS) {
              disableSpeechRestartRef.current = true;
              if (speechOnlyModeRef.current && !cancelledRef.current) {
                const msg = 'No speech heard — tap the mic to try again or type below.';
                setVoiceError(msg);
                setVoiceInputStatus('error');
                stopRecording();
              }
            }
          }
        };

        recognition.onend = async () => {
          if (currentSessionTranscriptRef.current) {
            accumulatedTranscriptRef.current = mergeTranscriptChunks(
              accumulatedTranscriptRef.current,
              currentSessionTranscriptRef.current
            );
            currentSessionTranscriptRef.current = '';
          }

          if (hasNewSpeechInSessionRef.current) {
            silentRestartCountRef.current = 0;
          } else {
            silentRestartCountRef.current += 1;
          }

          // Restart safely for natural multi-item pauses, but NEVER restart indefinitely
          if (
            isRecordingRef.current &&
            !cancelledRef.current &&
            !disableSpeechRestartRef.current &&
            totalRestartsRef.current < MAX_TOTAL_RECOGNITION_RESTARTS &&
            silentRestartCountRef.current < MAX_SILENT_RECOGNITION_RESTARTS
          ) {
            totalRestartsRef.current += 1;
            restartTimerRef.current = window.setTimeout(() => {
              if (
                isRecordingRef.current &&
                !cancelledRef.current &&
                !disableSpeechRestartRef.current
              ) {
                launch();
              }
            }, 180);
            return;
          }

          if (speechOnlyModeRef.current) {
            const rawCombined = getCombinedTranscript();
            const captured = confirmModeRef.current
              ? rawCombined
              : stripListTriggerPhrase(rawCombined);
            const finalTranscript =
              captured ||
              (hasListTriggerPhrase(rawCombined) ||
              detectPureListStartCommand(rawCombined).matched
                ? rawCombined
                : '');
            cleanupStreams();
            setIsRecording(false);
            setElapsedSeconds(0);

            if (!cancelledRef.current && finalTranscript) {
              await dispatchCaptureOnce({
                browserTranscript: finalTranscript,
                lowConfidenceNoise: lowConfidenceNoiseCountRef.current > 0 && !finalTranscript,
              });
            } else if (!cancelledRef.current) {
              const noSpeech =
                lowConfidenceNoiseCountRef.current > 0
                  ? 'Background noise made speech unclear — please repeat clearly or type below.'
                  : 'No clear speech detected — please speak normally and try again.';
              setVoiceError(noSpeech);
              setVoiceInputStatus('error');
              onErrorRef.current(noSpeech);
            } else {
              setVoiceInputStatus('stopped');
            }
          }
        };

        recognition.start();
        recognitionRef.current = recognition;
      } catch {
        // Ignore launch errors; MediaRecorder still captures audio cleanly
      }
    };

    launch();
    return true;
  }, [cleanupStreams, dispatchCaptureOnce, getCombinedTranscript, stopRecording]);

  const startRecording = useCallback(async () => {
    if (isRecordingRef.current || isProcessingRef.current) return;

    if (!confirmModeRef.current) {
      stopSpeaking();
    }

    cancelledRef.current = false;
    speechOnlyModeRef.current = false;
    totalRestartsRef.current = 0;
    silentRestartCountRef.current = 0;
    hasNewSpeechInSessionRef.current = false;
    consecutiveErrorCountRef.current = 0;
    disableSpeechRestartRef.current = false;
    captureDispatchedRef.current = false;
    peakRmsRef.current = 0;
    speechActiveFramesRef.current = 0;
    lowConfidenceNoiseCountRef.current = 0;
    accumulatedTranscriptRef.current = '';
    currentSessionTranscriptRef.current = '';
    setInterimText('');
    setElapsedSeconds(0);
    setVoiceError(null);
    setVoiceInputStatus('listening');
    chunksRef.current = [];

    // Avoid repeated failing calls if user already blocked microphone permission in browser
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const perm = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        if (perm.state === 'denied') {
          const msg =
            'Microphone permission is blocked in browser settings — allow mic access or type below.';
          setVoiceError(msg);
          setVoiceInputStatus('error');
          onErrorRef.current(msg);
          return;
        }
      } catch {
        // Permissions API for microphone not supported on all browsers; continue to getUserMedia
      }
    }

    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      try {
        const supported = navigator.mediaDevices.getSupportedConstraints?.();
        const preferredAudio = buildMicrophoneAudioConstraints(supported);

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: preferredAudio });
        } catch (constraintErr) {
          const errName = constraintErr instanceof Error ? constraintErr.name : '';
          if (errName === 'OverconstrainedError' || errName === 'TypeError') {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          } else {
            throw constraintErr;
          }
        }

        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length === 0) {
          stream.getTracks().forEach((t) => t.stop());
          throw Object.assign(new Error('No audio track'), { name: 'NotFoundError' });
        }

        streamRef.current = stream;
        audioTracks[0].onended = () => {
          if (isRecordingRef.current && !cancelledRef.current) {
            setVoiceError('Microphone disconnected — stopped listening.');
            stopRecording();
          }
        };

        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          analyser.smoothingTimeConstant = 0.65;
          source.connect(analyser);
          audioCtxRef.current = ctx;

          const timeData = new Uint8Array(analyser.fftSize);
          const tick = () => {
            analyser.getByteTimeDomainData(timeData);
            let sumSquares = 0;
            for (let i = 0; i < timeData.length; i++) {
              const normalized = (timeData[i] - 128) / 128;
              sumSquares += normalized * normalized;
            }
            const rms = Math.sqrt(sumSquares / timeData.length);
            if (rms > peakRmsRef.current) {
              peakRmsRef.current = rms;
            }
            if (rms >= 0.014) {
              speechActiveFramesRef.current += 1;
            }
            // Sensitive curve so normal & slightly soft voices clearly drive UI meter
            setAudioLevel(Math.min(1, rms * 8.5));
            rafRef.current = window.requestAnimationFrame(tick);
          };
          tick();
        } catch {
          // Ignore AudioContext visualizer errors
        }

        const preferredMime =
          typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

        let recorder: MediaRecorder;
        try {
          recorder = preferredMime
            ? new MediaRecorder(stream, { mimeType: preferredMime, audioBitsPerSecond: 48000 })
            : new MediaRecorder(stream, { audioBitsPerSecond: 48000 });
        } catch {
          recorder = preferredMime
            ? new MediaRecorder(stream, { mimeType: preferredMime })
            : new MediaRecorder(stream);
        }

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          const recordedMime = recorder.mimeType || preferredMime || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: recordedMime });
          const rawCombined = getCombinedTranscript();
          const capturedSpeech = confirmModeRef.current
            ? rawCombined
            : stripListTriggerPhrase(rawCombined) ||
              (hasListTriggerPhrase(rawCombined) ||
              detectPureListStartCommand(rawCombined).matched
                ? rawCombined
                : '');
          const peakRms = peakRmsRef.current;
          const activeFrames = speechActiveFramesRef.current;
          const lowConfCount = lowConfidenceNoiseCountRef.current;

          cleanupStreams();
          setIsRecording(false);
          setElapsedSeconds(0);

          if (cancelledRef.current) {
            setVoiceInputStatus('stopped');
            return;
          }

          const hasDetectedAudioEnergy =
            peakRms >= MIN_SPEECH_PEAK_RMS || activeFrames >= 3;

          if (
            !capturedSpeech &&
            (blob.size < MIN_AUDIO_BLOB_BYTES || !hasDetectedAudioEnergy)
          ) {
            const noAudioMsg =
              lowConfCount > 0
                ? 'Speech was unclear due to noise — please repeat clearly or type below.'
                : 'No clear speech heard — please speak normally and try again.';
            setVoiceError(noAudioMsg);
            setVoiceInputStatus('error');
            onErrorRef.current(noAudioMsg);
            return;
          }

          const audioBase64 =
            blob.size >= MIN_AUDIO_BLOB_BYTES ? await blobToBase64(blob) : undefined;
          await dispatchCaptureOnce({
            audioBase64,
            mimeType: recordedMime,
            browserTranscript: capturedSpeech || undefined,
            lowConfidenceNoise: lowConfCount > 0 && !capturedSpeech,
          });
        };

        mediaRecorderRef.current = recorder;
        isRecordingRef.current = true;
        setIsRecording(true);
        recorder.start(250);

        startSpeechRecognitionLoop();

        timerIntervalRef.current = window.setInterval(() => {
          setElapsedSeconds((s) => s + 1);
        }, 1000);

        safetyTimeoutRef.current = window.setTimeout(
          () => {
            stopRecording();
          },
          confirmModeRef.current ? 12000 : 180000
        );
        return;
      } catch (err) {
        cleanupStreams();
        const errName = err instanceof Error ? err.name : '';
        if (
          errName === 'NotAllowedError' ||
          errName === 'PermissionDeniedError' ||
          errName === 'NotFoundError' ||
          errName === 'DevicesNotFoundError' ||
          errName === 'NotReadableError' ||
          errName === 'TrackStartError' ||
          errName === 'SecurityError'
        ) {
          const msg = mapMicErrorMessage(err);
          setVoiceError(msg);
          setVoiceInputStatus('error');
          onErrorRef.current(msg);
          return;
        }
      }
    }

    // Fallback when getUserMedia/MediaRecorder is unavailable
    speechOnlyModeRef.current = true;
    isRecordingRef.current = true;
    const startedSpeech = startSpeechRecognitionLoop();
    if (startedSpeech) {
      setIsRecording(true);
      setVoiceInputStatus('listening');
      timerIntervalRef.current = window.setInterval(() => {
        setElapsedSeconds((s) => s + 1);
      }, 1000);
      safetyTimeoutRef.current = window.setTimeout(
        () => {
          stopRecording();
        },
        confirmModeRef.current ? 12000 : 180000
      );
      return;
    }

    isRecordingRef.current = false;
    const unavailableMsg = 'Microphone unavailable in this browser — please type below.';
    setVoiceError(unavailableMsg);
    setVoiceInputStatus('error');
    onErrorRef.current(unavailableMsg);
  }, [
    cleanupStreams,
    dispatchCaptureOnce,
    getCombinedTranscript,
    startSpeechRecognitionLoop,
    stopRecording,
  ]);

  useEffect(() => {
    if (autoListenKey > 0 && autoListenKey !== lastAutoListenKeyRef.current) {
      lastAutoListenKeyRef.current = autoListenKey;
      startRecording();
    }
  }, [autoListenKey, startRecording]);

  useEffect(() => {
    if (cancelKey > 0 && cancelKey !== lastCancelKeyRef.current) {
      lastCancelKeyRef.current = cancelKey;
      cancelRecording();
    }
  }, [cancelKey, cancelRecording]);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  return {
    isRecording,
    isProcessing,
    voiceInputStatus,
    voiceError,
    interimText,
    audioLevel,
    elapsedSeconds,
    startRecording,
    stopRecording,
    toggleRecording,
    cancelRecording,
  };
}
