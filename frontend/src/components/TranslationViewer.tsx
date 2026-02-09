import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  MessageCircle,
  CheckCircle2,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { apiPostJson } from "../api/client";
import {
  TranslationResult,
  TranslationSettings,
  LANGUAGES,
} from "../utils/translationService";

type Mode = "offline" | "gemini" | "hybrid";

interface Extras {
  glossary: boolean;
  case_intel: boolean;
  summary: boolean;
}

interface TranslationViewerProps {
  darkMode: boolean;
  translationResult: TranslationResult | null;
  translationSettings: TranslationSettings | null;
  docId?: string | null;
  onTranslated?: (result: TranslationResult) => void;
}

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export default function TranslationViewer({
  darkMode,
  translationResult,
  translationSettings,
  docId,
  onTranslated,
}: TranslationViewerProps) {
  const [selectedTerm, setSelectedTerm] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // If parent already has it, use that; else use local
  const [localResult, setLocalResult] = useState<TranslationResult | null>(null);
  const resultToShow = translationResult || localResult;

  // Pull mode/extras from settings first (single source of truth)
  const settingsMode = (translationSettings as any)?.mode as Mode | undefined;
  const settingsExtras = (translationSettings as any)?.extras as Extras | undefined;

  const [mode, setMode] = useState<Mode>(settingsMode ?? "offline");
  const [extras, setExtras] = useState<Extras>(
    settingsExtras ?? { glossary: false, case_intel: false, summary: false }
  );

  // If you refresh page, translationResult disappears.
  // This lets user re-run translation with one click.
  const [autoRun, setAutoRun] = useState(true);

  // Sync local mode/extras if settings change (e.g. new upload)
  useEffect(() => {
    if (settingsMode) setMode(settingsMode);
    if (settingsExtras) setExtras(settingsExtras);
    setSelectedTerm(null);
    setErr(null);
    setLocalResult(null);
  }, [docId, settingsMode, settingsExtras]);

  // Hard rule: offline => no extras (prevents "ghost extras" in state)
  useEffect(() => {
    if (mode === "offline") {
      setExtras({ glossary: false, case_intel: false, summary: false });
      setSelectedTerm(null);
    }
  }, [mode]);

  const getLanguageInfo = (code: string) => {
    const fromMap = LANGUAGES[code as keyof typeof LANGUAGES];
    if (fromMap) return fromMap;
    return { code, name: code.toUpperCase(), flag: "🌐" } as any;
  };

  const sourceLanguage = useMemo(() => {
    const code =
      (resultToShow as any)?.detectedLanguage ||
      translationSettings?.sourceLanguage ||
      "auto";
    return getLanguageInfo(code);
  }, [resultToShow, translationSettings]);

  const targetLanguage = useMemo(() => {
    const code = translationSettings?.targetLanguage || "en";
    return getLanguageInfo(code);
  }, [translationSettings]);

  const renderTextWithTerms = (text: string) => {
    if (!resultToShow) return escapeHtml(text);

    // Escape first so we never inject raw HTML
    let rendered = escapeHtml(text);

    const terms = [...((resultToShow as any).keyTerms || [])].sort(
      (a, b) => String(b.term || "").length - String(a.term || "").length
    );

    terms.forEach((keyTerm: any) => {
      const t = String(keyTerm.term || "").trim();
      if (!t) return;

      const cls =
        darkMode
          ? "bg-blue-900/40 text-blue-300 hover:bg-blue-900/60"
          : "bg-blue-100 text-blue-800 hover:bg-blue-200";

      // ✅ Better matching:
      // - supports multi-word terms (spaces)
      // - avoids failing on punctuation
      const escaped = escapeRegex(t).replace(/\s+/g, "\\s+");

      // Unicode-aware boundary: match term surrounded by non-letters/digits or start/end
      const regex = new RegExp(
        `(^|[^\\p{L}\\p{N}_])(${escaped})(?=[^\\p{L}\\p{N}_]|$)`,
        "giu"
      );

      rendered = rendered.replace(
        regex,
        (_m, lead, hit) =>
          `${lead}<span class="term-highlight cursor-pointer px-1 py-0.5 rounded ${cls} transition-colors" data-term="${escapeHtml(
            t
          )}">${hit}</span>`
      );
    });

    return rendered;
  };

  async function runTranslate() {
    if (!docId || !translationSettings) return;

    setErr(null);
    setLoading(true);

    try {
      // ✅ Force glossary ON so highlighting always has terms
      const forcedExtras: Extras = {
        ...extras,
        glossary: true,
      };

      const res = await apiPostJson<any>("/translate", {
        docId,
        source_language: translationSettings.sourceLanguage,
        target_language: translationSettings.targetLanguage,
        document_type: translationSettings.documentType,
        confidential_mode: Boolean((translationSettings as any)?.confidentialMode),

        mode,
        extras: forcedExtras,
      });

      setLocalResult(res);
      onTranslated?.(res);
    } catch (e: any) {
      setErr(
        e?.message || "Translation failed. Check backend logs and try again."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!autoRun) return;
    if (!docId || !translationSettings) return;
    if (translationResult || localResult) return; // already have a result
    runTranslate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, docId, translationSettings]);

  // Loading state
  if (loading) {
    return (
      <div
        className={`text-center py-12 transition-colors ${
          darkMode ? "text-gray-300" : "text-gray-600"
        }`}
      >
        <Loader2 className="w-10 h-10 mx-auto mb-4 animate-spin" />
        <p className="font-medium">Processing via backend…</p>
        <p className={`text-sm mt-2 ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
          docId: {docId}
        </p>
        <p className={`text-xs mt-2 ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
          Mode: {mode.toUpperCase()}{" "}
          {mode !== "offline" ? "• Optional insights enabled where selected" : ""}
        </p>
      </div>
    );
  }

  // Error state
  if (err) {
    return (
      <div
        className={`p-6 rounded-xl border transition-colors ${
          darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"
        }`}
      >
        <div className="flex items-start space-x-3">
          <AlertTriangle className="w-6 h-6 text-red-500 mt-0.5" />
          <div className="flex-1">
            <h3 className={`font-semibold ${darkMode ? "text-white" : "text-gray-900"}`}>
              Translation failed
            </h3>
            <p className={`text-sm mt-1 ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
              {err}
            </p>
            <p className={`text-xs mt-2 ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
              Endpoint: <code>/translate</code>
            </p>

            <button
              onClick={runTranslate}
              className={`mt-4 inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                darkMode
                  ? "bg-blue-600 text-white hover:bg-blue-500"
                  : "bg-blue-600 text-white hover:bg-blue-700"
              }`}
            >
              Retry Translation
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Empty state (no settings/docId)
  if (!translationSettings || !docId) {
    return (
      <div
        className={`text-center py-12 transition-colors ${
          darkMode ? "text-gray-400" : "text-gray-500"
        }`}
      >
        <BookOpen className="w-12 h-12 mx-auto mb-4 opacity-50" />
        <p>No document loaded. Please upload a document first.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header (kept), removed the top bar controls */}
      <div
        className={`p-4 rounded-xl border transition-colors ${
          darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"
        }`}
      >
        <div className={`font-semibold ${darkMode ? "text-white" : "text-gray-900"}`}>
          Translation
        </div>
      </div>

      {/* Main content grid */}
      {!resultToShow ? (
        <div
          className={`text-center py-12 transition-colors ${
            darkMode ? "text-gray-400" : "text-gray-500"
          }`}
        >
          <BookOpen className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>
            Ready. Click <b>Run</b> to translate.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
          {/* Original Document */}
          <div
            className={`p-6 rounded-xl border transition-colors ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <h3
                className={`text-sm lg:text-base font-semibold flex items-center transition-colors ${
                  darkMode ? "text-white" : "text-gray-900"
                }`}
              >
                <BookOpen className="w-5 h-5 mr-2" />
                Original Document
              </h3>
              <span className="px-2 py-1 bg-gray-200 dark:bg-gray-700 text-xs rounded flex items-center space-x-1 flex-shrink-0">
                <span>{(sourceLanguage as any).flag}</span>
                <span>{String((sourceLanguage as any).code || "").toUpperCase()}</span>
              </span>
            </div>

            <div
              className={`prose max-w-none text-xs sm:text-sm transition-colors ${
                darkMode ? "text-gray-300" : "text-gray-700"
              }`}
            >
              <div
                dangerouslySetInnerHTML={{
                  __html: renderTextWithTerms(
                    String((resultToShow as any).originalText || "")
                  ),
                }}
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  const term = (target as any).dataset?.term;
                  if (term) setSelectedTerm(String(term));
                }}
              />
            </div>
          </div>

          {/* Translated Document */}
          <div
            className={`p-6 rounded-xl border transition-colors ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <h3
                className={`text-sm lg:text-base font-semibold flex items-center transition-colors ${
                  darkMode ? "text-white" : "text-gray-900"
                }`}
              >
                <MessageCircle className="w-5 h-5 mr-2" />
                Translation
              </h3>
              <span className="px-2 py-1 bg-green-200 dark:bg-green-800 text-xs rounded text-green-800 dark:text-green-200 flex items-center space-x-1 flex-shrink-0">
                <span>{(targetLanguage as any).flag}</span>
                <span>{String((targetLanguage as any).code || "").toUpperCase()}</span>
              </span>
            </div>

            <div
              className={`prose max-w-none text-xs sm:text-sm transition-colors ${
                darkMode ? "text-gray-300" : "text-gray-700"
              }`}
            >
              <div style={{ whiteSpace: "pre-wrap" }}>
                {String((resultToShow as any).translatedText || "")}
              </div>
            </div>
          </div>

          {/* Term Explanation Panel */}
          <div
            className={`p-6 rounded-xl border transition-colors ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"
            }`}
          >
            <h3
              className={`text-sm lg:text-base font-semibold mb-4 transition-colors ${
                darkMode ? "text-white" : "text-gray-900"
              }`}
            >
              Term Explanations
            </h3>

            {selectedTerm &&
            ((resultToShow as any).keyTerms || []).find(
              (t: any) => t.term === selectedTerm
            ) ? (
              <div className="space-y-4">
                {(() => {
                  const term = ((resultToShow as any).keyTerms || []).find(
                    (t: any) => t.term === selectedTerm
                  );
                  if (!term) return null;

                  return (
                    <div
                      className={`p-4 rounded-lg transition-colors ${
                        darkMode
                          ? "bg-blue-900/20 border border-blue-800"
                          : "bg-blue-50 border border-blue-200"
                      }`}
                    >
                      <h4 className={`font-medium text-blue-700 dark:text-blue-300 mb-2`}>
                        "{selectedTerm}"
                      </h4>
                      <p
                        className={`text-sm mb-2 transition-colors ${
                          darkMode ? "text-gray-300" : "text-gray-700"
                        }`}
                      >
                        <strong>Translation:</strong> {term.translation}
                      </p>
                      <p
                        className={`text-sm mb-2 transition-colors ${
                          darkMode ? "text-gray-300" : "text-gray-700"
                        }`}
                      >
                        <strong>Explanation:</strong> {term.explanation}
                      </p>
                      <p
                        className={`text-sm mb-2 transition-colors ${
                          darkMode ? "text-gray-300" : "text-gray-700"
                        }`}
                      >
                        <strong>Context:</strong> {term.context}
                      </p>
                      <div className="mt-3">
                        <p
                          className={`text-xs font-medium mb-2 transition-colors ${
                            darkMode ? "text-gray-400" : "text-gray-600"
                          }`}
                        >
                          Usage Examples:
                        </p>
                        <ul
                          className={`text-xs space-y-1 transition-colors ${
                            darkMode ? "text-gray-400" : "text-gray-600"
                          }`}
                        >
                          {(term.examples || []).map((example: string, index: number) => (
                            <li key={index} className="flex items-start">
                              <span className="w-1.5 h-1.5 bg-blue-600 rounded-full mt-1.5 mr-2 flex-shrink-0"></span>
                              {example}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div
                className={`text-center py-8 transition-colors ${
                  darkMode ? "text-gray-400" : "text-gray-500"
                }`}
              >
                <MessageCircle className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">
                  Click highlighted terms in the original document to see explanations
                </p>
              </div>
            )}

            <div className="mt-6 pt-4 border-t border-gray-200 dark:border-gray-700">
              <div className="flex items-center space-x-2 text-sm text-green-600 dark:text-green-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>Translation Quality: {(resultToShow as any).confidence ?? 90}%</span>
              </div>
              <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                Engine: <b>{mode}</b> • Insights:{" "}
                {mode === "offline"
                  ? "None"
                  : `${"Glossary "}${extras.case_intel ? "Case " : ""}${
                      extras.summary ? "Summary" : ""
                    }`.trim() || "Glossary"}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
