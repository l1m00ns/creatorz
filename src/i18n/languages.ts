/**
 * The language list used by onboarding and Settings.
 *
 * A flag is only a visual cue: languages do not belong to one country, so each entry uses a
 * representative flag. The code is an ISO 639-1/639-3 tag and doubles as the language instruction
 * sent to the agent and as the document language.
 */
export interface Language {
  code: string;
  name: string;
  native: string;
  flag: string;
}

export const LANGUAGES: Language[] = [
  { code: "en", name: "English", native: "English", flag: "🇬🇧" },
  { code: "fr", name: "French", native: "Français", flag: "🇫🇷" },
  { code: "es", name: "Spanish", native: "Español", flag: "🇪🇸" },
  { code: "de", name: "German", native: "Deutsch", flag: "🇩🇪" },
  { code: "pt", name: "Portuguese", native: "Português", flag: "🇵🇹" },
  { code: "it", name: "Italian", native: "Italiano", flag: "🇮🇹" },
  { code: "nl", name: "Dutch", native: "Nederlands", flag: "🇳🇱" },
  { code: "pl", name: "Polish", native: "Polski", flag: "🇵🇱" },
  { code: "ru", name: "Russian", native: "Русский", flag: "🇷🇺" },
  { code: "uk", name: "Ukrainian", native: "Українська", flag: "🇺🇦" },
  { code: "tr", name: "Turkish", native: "Türkçe", flag: "🇹🇷" },
  { code: "ar", name: "Arabic", native: "العربية", flag: "🇸🇦" },
  { code: "he", name: "Hebrew", native: "עברית", flag: "🇮🇱" },
  { code: "fa", name: "Persian", native: "فارسی", flag: "🇮🇷" },
  { code: "hi", name: "Hindi", native: "हिन्दी", flag: "🇮🇳" },
  { code: "bn", name: "Bengali", native: "বাংলা", flag: "🇧🇩" },
  { code: "ur", name: "Urdu", native: "اردو", flag: "🇵🇰" },
  { code: "zh", name: "Chinese", native: "中文", flag: "🇨🇳" },
  { code: "ja", name: "Japanese", native: "日本語", flag: "🇯🇵" },
  { code: "ko", name: "Korean", native: "한국어", flag: "🇰🇷" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt", flag: "🇻🇳" },
  { code: "th", name: "Thai", native: "ไทย", flag: "🇹🇭" },
  { code: "id", name: "Indonesian", native: "Bahasa Indonesia", flag: "🇮🇩" },
  { code: "ms", name: "Malay", native: "Bahasa Melayu", flag: "🇲🇾" },
  { code: "fil", name: "Filipino", native: "Filipino", flag: "🇵🇭" },
  { code: "sv", name: "Swedish", native: "Svenska", flag: "🇸🇪" },
  { code: "no", name: "Norwegian", native: "Norsk", flag: "🇳🇴" },
  { code: "da", name: "Danish", native: "Dansk", flag: "🇩🇰" },
  { code: "fi", name: "Finnish", native: "Suomi", flag: "🇫🇮" },
  { code: "is", name: "Icelandic", native: "Íslenska", flag: "🇮🇸" },
  { code: "cs", name: "Czech", native: "Čeština", flag: "🇨🇿" },
  { code: "sk", name: "Slovak", native: "Slovenčina", flag: "🇸🇰" },
  { code: "hu", name: "Hungarian", native: "Magyar", flag: "🇭🇺" },
  { code: "ro", name: "Romanian", native: "Română", flag: "🇷🇴" },
  { code: "bg", name: "Bulgarian", native: "Български", flag: "🇧🇬" },
  { code: "el", name: "Greek", native: "Ελληνικά", flag: "🇬🇷" },
  { code: "hr", name: "Croatian", native: "Hrvatski", flag: "🇭🇷" },
  { code: "sr", name: "Serbian", native: "Српски", flag: "🇷🇸" },
  { code: "sl", name: "Slovenian", native: "Slovenščina", flag: "🇸🇮" },
  { code: "bs", name: "Bosnian", native: "Bosanski", flag: "🇧🇦" },
  { code: "mk", name: "Macedonian", native: "Македонски", flag: "🇲🇰" },
  { code: "sq", name: "Albanian", native: "Shqip", flag: "🇦🇱" },
  { code: "lt", name: "Lithuanian", native: "Lietuvių", flag: "🇱🇹" },
  { code: "lv", name: "Latvian", native: "Latviešu", flag: "🇱🇻" },
  { code: "et", name: "Estonian", native: "Eesti", flag: "🇪🇪" },
  { code: "ga", name: "Irish", native: "Gaeilge", flag: "🇮🇪" },
  { code: "cy", name: "Welsh", native: "Cymraeg", flag: "🏴" },
  { code: "ca", name: "Catalan", native: "Català", flag: "🇦🇩" },
  { code: "eu", name: "Basque", native: "Euskara", flag: "🇪🇸" },
  { code: "gl", name: "Galician", native: "Galego", flag: "🇪🇸" },
  { code: "mt", name: "Maltese", native: "Malti", flag: "🇲🇹" },
  { code: "lb", name: "Luxembourgish", native: "Lëtzebuergesch", flag: "🇱🇺" },
  { code: "af", name: "Afrikaans", native: "Afrikaans", flag: "🇿🇦" },
  { code: "sw", name: "Swahili", native: "Kiswahili", flag: "🇰🇪" },
  { code: "am", name: "Amharic", native: "አማርኛ", flag: "🇪🇹" },
  { code: "yo", name: "Yoruba", native: "Yorùbá", flag: "🇳🇬" },
  { code: "ig", name: "Igbo", native: "Igbo", flag: "🇳🇬" },
  { code: "ha", name: "Hausa", native: "Hausa", flag: "🇳🇬" },
  { code: "zu", name: "Zulu", native: "isiZulu", flag: "🇿🇦" },
  { code: "xh", name: "Xhosa", native: "isiXhosa", flag: "🇿🇦" },
  { code: "so", name: "Somali", native: "Soomaali", flag: "🇸🇴" },
  { code: "km", name: "Khmer", native: "ខ្មែរ", flag: "🇰🇭" },
  { code: "lo", name: "Lao", native: "ລາວ", flag: "🇱🇦" },
  { code: "my", name: "Burmese", native: "မြန်မာ", flag: "🇲🇲" },
  { code: "ne", name: "Nepali", native: "नेपाली", flag: "🇳🇵" },
  { code: "si", name: "Sinhala", native: "සිංහල", flag: "🇱🇰" },
  { code: "ta", name: "Tamil", native: "தமிழ்", flag: "🇮🇳" },
  { code: "te", name: "Telugu", native: "తెలుగు", flag: "🇮🇳" },
  { code: "ml", name: "Malayalam", native: "മലയാളം", flag: "🇮🇳" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ", flag: "🇮🇳" },
  { code: "mr", name: "Marathi", native: "मराठी", flag: "🇮🇳" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી", flag: "🇮🇳" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", flag: "🇮🇳" },
  { code: "kk", name: "Kazakh", native: "Қазақша", flag: "🇰🇿" },
  { code: "ky", name: "Kyrgyz", native: "Кыргызча", flag: "🇰🇬" },
  { code: "uz", name: "Uzbek", native: "Oʻzbekcha", flag: "🇺🇿" },
  { code: "az", name: "Azerbaijani", native: "Azərbaycanca", flag: "🇦🇿" },
  { code: "hy", name: "Armenian", native: "Հայերեն", flag: "🇦🇲" },
  { code: "ka", name: "Georgian", native: "ქართული", flag: "🇬🇪" },
  { code: "mn", name: "Mongolian", native: "Монгол", flag: "🇲🇳" },
  { code: "be", name: "Belarusian", native: "Беларуская", flag: "🇧🇾" },
  { code: "tg", name: "Tajik", native: "Тоҷикӣ", flag: "🇹🇯" },
  { code: "tk", name: "Turkmen", native: "Türkmençe", flag: "🇹🇲" },
  { code: "ps", name: "Pashto", native: "پښتو", flag: "🇦🇫" },
  { code: "ku", name: "Kurdish", native: "Kurdî", flag: "🏳️" },
  { code: "eo", name: "Esperanto", native: "Esperanto", flag: "🌍" },
];

export const DEFAULT_LANGUAGE = "en";

/** Representative country for the flag image. Windows has no colour country-flag emoji, so the
 * picker uses flagcdn images with the emoji as an offline fallback. */
const COUNTRY: Record<string, string> = {
  en: "gb", fr: "fr", es: "es", de: "de", pt: "pt", it: "it", nl: "nl", pl: "pl", ru: "ru", uk: "ua",
  tr: "tr", ar: "sa", he: "il", fa: "ir", hi: "in", bn: "bd", ur: "pk", zh: "cn", ja: "jp", ko: "kr",
  vi: "vn", th: "th", id: "id", ms: "my", fil: "ph", sv: "se", no: "no", da: "dk", fi: "fi", is: "is",
  cs: "cz", sk: "sk", hu: "hu", ro: "ro", bg: "bg", el: "gr", hr: "hr", sr: "rs", sl: "si", bs: "ba",
  mk: "mk", sq: "al", lt: "lt", lv: "lv", et: "ee", ga: "ie", cy: "gb-wls", ca: "ad", eu: "es", gl: "es",
  mt: "mt", lb: "lu", af: "za", sw: "ke", am: "et", yo: "ng", ig: "ng", ha: "ng", zu: "za", xh: "za",
  so: "so", km: "kh", lo: "la", my: "mm", ne: "np", si: "lk", ta: "in", te: "in", ml: "in", kn: "in",
  mr: "in", gu: "in", pa: "in", kk: "kz", ky: "kg", uz: "uz", az: "az", hy: "am", ka: "ge", mn: "mn",
  be: "by", tg: "tj", tk: "tm", ps: "af", ku: "iq", eo: "un",
};

export function flagUrl(code: string): string | null {
  const country = COUNTRY[code];
  return country && country !== "un" ? `https://flagcdn.com/w40/${country}.png` : null;
}

export function languageFor(code: string | undefined): Language {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

/** Instruction added to every agent prompt so replies match the chosen language. */
export function languageInstruction(code: string | undefined): string {
  const l = languageFor(code);
  return `Reply to the user in ${l.name} (${l.native}). Keep code, identifiers, file paths and technical names unchanged.`;
}

export function applyLanguage(code: string | undefined) {
  const l = languageFor(code);
  if (typeof document === "undefined") return;
  document.documentElement.lang = l.code;
}
