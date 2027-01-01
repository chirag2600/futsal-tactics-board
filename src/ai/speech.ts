/**
 * Voice input through the browser's Web Speech API. The browser turns speech into text
 * (Chrome and Edge send the audio to their speech service), and the text then goes through
 * the same command pipeline as typing. Nothing here talks to the model directly.
 */
export const VOICE_LANGUAGES: { code: string; label: string }[] = [
  { code: "en-IN", label: "English (India)" },
  { code: "en-US", label: "English (US)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "hi-IN", label: "हिन्दी Hindi" },
  { code: "mr-IN", label: "मराठी Marathi" },
  { code: "bn-IN", label: "বাংলা Bengali" },
  { code: "ta-IN", label: "தமிழ் Tamil" },
  { code: "te-IN", label: "తెలుగు Telugu" },
  { code: "es-ES", label: "Español" },
  { code: "pt-BR", label: "Português (Brasil)" },
  { code: "fr-FR", label: "Français" },
  { code: "nl-BE", label: "Nederlands (België)" },
  { code: "it-IT", label: "Italiano" },
  { code: "de-DE", label: "Deutsch" },
  { code: "ar-SA", label: "العربية Arabic" },
];

/** The parts of SpeechRecognition this app uses. */
export interface Recognizer {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type RecognizerCtor = new () => Recognizer;

export function speechSupported(w: unknown = globalThis): boolean {
  return getRecognizerCtor(w) !== null;
}

function getRecognizerCtor(w: unknown): RecognizerCtor | null {
  const g = w as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor };
  return g?.SpeechRecognition ?? g?.webkitSpeechRecognition ?? null;
}

/** Plain-language messages for the errors the Web Speech API reports. */
export function speechErrorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "The microphone is blocked. Allow it in the browser's site settings, or type the command.";
    case "no-speech":
      return "I didn't hear anything. Try again a little closer to the microphone.";
    case "audio-capture":
      return "No microphone was found.";
    case "network":
      return "Speech recognition needs a network connection in this browser.";
    case "language-not-supported":
      return "This browser can't recognise that language. Try another language or type the command.";
    case "aborted":
      return "";
    default:
      return `Voice input stopped (${code}).`;
  }
}

export interface ListenHandlers {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

/** Starts listening for one utterance. Returns a function that stops it. */
export function listen(lang: string, handlers: ListenHandlers, w: unknown = globalThis): () => void {
  const Ctor = getRecognizerCtor(w);
  if (!Ctor) {
    handlers.onError("Voice input needs Chrome, Edge or Safari.");
    handlers.onEnd();
    return () => {};
  }
  const rec = new Ctor();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = "";
  rec.onresult = (e) => {
    let partial = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const result = e.results[i];
      if (result.isFinal) finalText += result[0].transcript;
      else partial += result[0].transcript;
    }
    handlers.onPartial((finalText + partial).trim());
  };
  rec.onerror = (e) => {
    const message = speechErrorMessage(e.error);
    if (message) handlers.onError(message);
  };
  rec.onend = () => {
    if (finalText.trim()) handlers.onFinal(finalText.trim());
    handlers.onEnd();
  };
  try {
    rec.start();
  } catch {
    handlers.onError("Voice input couldn't start here. Type the command instead.");
    handlers.onEnd();
  }
  return () => rec.stop();
}
