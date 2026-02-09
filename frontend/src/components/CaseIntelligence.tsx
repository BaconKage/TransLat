import React, { useEffect, useMemo, useState } from "react";
import {
  Brain,
  Filter,
  Download,
  Clock,
  BarChart3,
  AlertCircle,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Hash,
  Building,
} from "lucide-react";
import { TranslationResult } from "../utils/translationService";
import { apiPostJson } from "../api/client";

type DomainOverride = "auto" | "legal" | "medical" | "technical";

type BackendCaseIntel = {
  entities: string[];
  risks: string[];
  insights: string[];
  recommended_actions: string[];
};

interface CaseIntelligenceProps {
  darkMode: boolean;
  translationResult: TranslationResult | null;
}

export default function CaseIntelligence({ darkMode, translationResult }: CaseIntelligenceProps) {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedDomain, setSelectedDomain] = useState<DomainOverride>("auto");
  const [showFilters, setShowFilters] = useState(false);

  const [caseIntel, setCaseIntel] = useState<BackendCaseIntel | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const docId = (translationResult as any)?.docId as string | undefined;

  // If backend already returned it in translationResult, use it.
  useEffect(() => {
    const ci = (translationResult as any)?.caseIntelligence;
    if (ci && typeof ci === "object") setCaseIntel(ci);
    else setCaseIntel(null);
  }, [translationResult]);

  const derivedDocType = useMemo(() => {
    const fromResult = ((translationResult as any)?.documentType || "general").toLowerCase();
    if (selectedDomain !== "auto") return selectedDomain;
    if (fromResult.includes("legal")) return "legal";
    if (fromResult.includes("medical")) return "medical";
    if (fromResult.includes("tech")) return "technical";
    return "general";
  }, [translationResult, selectedDomain]);

  const fetchCaseIntelFromBackend = async () => {
    if (!docId) {
      setErr("Missing docId. Please re-upload the document and translate again.");
      return;
    }

    setErr(null);
    setIsAnalyzing(true);

    try {
      // Try to pass languages if available (backend will still fall back to stored values)
      const sourceLang =
        (translationResult as any)?.detectedLanguage ||
        (translationResult as any)?.sourceLanguage ||
        "auto";

      const targetLang =
        (translationResult as any)?.targetLanguage ||
        "en";

      const res = await apiPostJson<any>("/translate", {
        docId,
        mode: "hybrid",
        extras: { glossary: false, case_intel: true, summary: false },
        source_language: sourceLang,
        target_language: targetLang,
        document_type: derivedDocType, // domain override actually affects the backend now
      });

      const ci = res?.caseIntelligence;
      if (!ci) {
        const backendReason =
          res?.meta?.extras_error ||
          "No caseIntelligence returned. Gemini extras may have failed (JSON parse / overload / key missing).";
        throw new Error(backendReason);
      }

      setCaseIntel(ci);
    } catch (e: any) {
      setErr(e?.message || "Case intelligence failed. Check backend logs and try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Auto-run once when translationResult arrives (only if we don't already have caseIntel)
  useEffect(() => {
    if (!translationResult) return;
    if (caseIntel) return;
    fetchCaseIntelFromBackend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [translationResult]);

  const entityList = caseIntel?.entities ?? [];
  const risksList = caseIntel?.risks ?? [];
  const insightsList = caseIntel?.insights ?? [];
  const actionsList = caseIntel?.recommended_actions ?? [];

  const getEntityIcon = (text: string) => {
    const t = text.toLowerCase();
    if (t.includes("court") || t.includes("supreme")) return Building;
    return Hash;
  };

  const exportResults = () => {
    if (!caseIntel) return;

    const exportData = {
      docId: docId ?? null,
      domain: derivedDocType,
      caseIntelligence: caseIntel,
      timestamp: new Date().toISOString(),
    };

    const dataStr = JSON.stringify(exportData, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `case-intelligence-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!translationResult) {
    return (
      <div className={`text-center py-12 transition-colors ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
        <Brain className="w-12 h-12 mx-auto mb-4 opacity-50" />
        <p>No document available for case intelligence analysis.</p>
        <p className="text-sm mt-2">Please upload and translate a document first.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-3">
            <div className="bg-gradient-to-r from-purple-600 to-blue-600 p-2 rounded-lg">
              <Brain className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 className={`text-xl font-bold transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
                Case Intelligence Analysis
              </h3>
              <p className={`text-sm transition-colors ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
                AI-powered entities, risks, insights & actions
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={exportResults}
              disabled={!caseIntel}
              className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center space-x-2 transition-colors ${
                caseIntel
                  ? darkMode
                    ? "bg-blue-900/30 text-blue-300 hover:bg-blue-900/50"
                    : "bg-blue-100 text-blue-700 hover:bg-blue-200"
                  : "opacity-50 cursor-not-allowed bg-gray-100 dark:bg-gray-700 text-gray-400"
              }`}
            >
              <Download className="w-4 h-4" />
              <span>Export</span>
            </button>

            <button
              onClick={fetchCaseIntelFromBackend}
              disabled={isAnalyzing}
              className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center space-x-2 transition-colors ${
                darkMode ? "bg-purple-900/30 text-purple-300 hover:bg-purple-900/50" : "bg-purple-100 text-purple-700 hover:bg-purple-200"
              }`}
            >
              {isAnalyzing ? (
                <div className="w-4 h-4 border-2 border-purple-600 border-t-transparent rounded-full animate-spin" />
              ) : (
                <Brain className="w-4 h-4" />
              )}
              <span>{isAnalyzing ? "Analyzing..." : "Re-analyze"}</span>
            </button>
          </div>
        </div>

        {/* Domain */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
          <div>
            <label className={`block text-sm font-medium mb-2 transition-colors ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
              Domain Override
            </label>
            <select
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value as DomainOverride)}
              className={`w-full px-3 py-2 text-sm rounded-lg border transition-colors focus:ring-2 focus:ring-purple-500 focus:border-purple-500 ${
                darkMode ? "bg-gray-700 border-gray-600 text-white" : "bg-white border-gray-300 text-gray-900"
              }`}
            >
              <option value="auto">Auto-detect</option>
              <option value="legal">⚖️ Legal</option>
              <option value="medical">🏥 Medical</option>
              <option value="technical">💻 Technical</option>
            </select>
            <div className={`text-xs mt-2 ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
              Using: <span className="font-semibold">{derivedDocType}</span>
            </div>
          </div>
        </div>

        {/* Advanced filters toggle */}
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`flex items-center space-x-2 text-sm font-medium transition-colors ${
            darkMode ? "text-purple-300 hover:text-purple-200" : "text-purple-700 hover:text-purple-800"
          }`}
        >
          <Filter className="w-4 h-4" />
          <span>Advanced Filters</span>
          {showFilters ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showFilters && (
          <div className="mt-4 p-4 rounded-lg bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-700">
            <div className={`text-sm ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
              This page is backend-driven. If Gemini returns invalid JSON, the backend will set <code>meta.extras_error</code>,
              and we will show it here now.
            </div>
          </div>
        )}
      </div>

      {/* Error */}
      {err && (
        <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
          <div className="flex items-start gap-3">
            <AlertCircle className="w-6 h-6 text-red-500 mt-0.5" />
            <div>
              <div className={`font-semibold ${darkMode ? "text-white" : "text-gray-900"}`}>Case intelligence failed</div>
              <div className={`text-sm mt-1 ${darkMode ? "text-gray-300" : "text-gray-700"}`}>{err}</div>
              <div className={`text-xs mt-2 ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
                Tip: If you see overload / 503, wait 30–60 seconds and click <b>Re-analyze</b>.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Loading */}
      {isAnalyzing && (
        <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
          <div className="text-center">
            <div className="w-12 h-12 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <h4 className={`font-medium mb-2 transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>Analyzing Case Intelligence…</h4>
            <p className={`text-sm transition-colors ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
              Extracting entities, risks, insights, and recommended actions…
            </p>
          </div>
        </div>
      )}

      {/* Results */}
      {caseIntel && (
        <>
          {/* Overview */}
          <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
            <h3 className={`font-semibold mb-4 transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>Analysis Overview</h3>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <div className={`p-4 rounded-lg transition-colors ${darkMode ? "bg-purple-900/20" : "bg-purple-50"}`}>
                <div className={`text-base lg:text-2xl font-bold transition-colors ${darkMode ? "text-purple-300" : "text-purple-700"}`}>
                  {derivedDocType}
                </div>
                <div className={`text-sm transition-colors ${darkMode ? "text-purple-400" : "text-purple-600"}`}>Domain</div>
              </div>

              <div className={`p-4 rounded-lg transition-colors ${darkMode ? "bg-blue-900/20" : "bg-blue-50"}`}>
                <div className={`text-base lg:text-2xl font-bold transition-colors ${darkMode ? "text-blue-300" : "text-blue-700"}`}>
                  {entityList.length}
                </div>
                <div className={`text-sm transition-colors ${darkMode ? "text-blue-400" : "text-blue-600"}`}>Entities</div>
              </div>

              <div className={`p-4 rounded-lg transition-colors ${darkMode ? "bg-red-900/20" : "bg-red-50"}`}>
                <div className={`text-base lg:text-2xl font-bold transition-colors ${darkMode ? "text-red-300" : "text-red-700"}`}>
                  {risksList.length}
                </div>
                <div className={`text-sm transition-colors ${darkMode ? "text-red-400" : "text-red-600"}`}>Risks</div>
              </div>

              <div className={`p-4 rounded-lg transition-colors ${darkMode ? "bg-green-900/20" : "bg-green-50"}`}>
                <div className={`text-base lg:text-2xl font-bold transition-colors ${darkMode ? "text-green-300" : "text-green-700"}`}>
                  {actionsList.length}
                </div>
                <div className={`text-sm transition-colors ${darkMode ? "text-green-400" : "text-green-600"}`}>Recommended Actions</div>
              </div>
            </div>

            <div className="mt-2 text-xs text-gray-500 dark:text-gray-400 flex items-center gap-2">
              <CheckCircle className="w-4 h-4" />
              Backend response loaded (docId: <span className="font-mono">{docId ?? "unknown"}</span>)
            </div>
          </div>

          {/* Entities */}
          <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
            <h3 className={`font-semibold mb-4 transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
              Extracted Entities ({entityList.length})
            </h3>

            <div className="flex flex-wrap gap-2">
              {entityList.map((entity, idx) => {
                const Icon = getEntityIcon(entity);
                return (
                  <button
                    key={idx}
                    onClick={() => navigator.clipboard.writeText(entity)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-colors hover:shadow-md ${
                      darkMode ? "bg-gray-900/50 border-gray-600 text-gray-200 hover:border-gray-500" : "bg-white border-gray-200 text-gray-800 hover:border-gray-300"
                    }`}
                    title="Click to copy"
                  >
                    <Icon className="w-4 h-4 text-gray-400" />
                    <span className="text-sm font-medium">{entity}</span>
                  </button>
                );
              })}
            </div>

            {entityList.length === 0 && (
              <div className={`text-center py-8 transition-colors ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
                <Hash className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No entities returned by backend.</p>
              </div>
            )}
          </div>

          {/* Risks */}
          <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
            <h3 className={`font-semibold mb-4 transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
              Risks ({risksList.length})
            </h3>
            <div className="space-y-3">
              {risksList.map((r, i) => (
                <div
                  key={i}
                  className={`flex items-start gap-3 p-4 rounded-lg transition-colors ${
                    darkMode ? "bg-red-900/10 border border-red-800" : "bg-red-50 border border-red-200"
                  }`}
                >
                  <AlertCircle className={`${darkMode ? "text-red-300" : "text-red-600"} w-5 h-5 mt-0.5`} />
                  <div className={`text-sm ${darkMode ? "text-red-200" : "text-red-700"}`}>{r}</div>
                </div>
              ))}
              {risksList.length === 0 && <div className={`text-sm ${darkMode ? "text-gray-400" : "text-gray-600"}`}>No risks returned.</div>}
            </div>
          </div>

          {/* Insights */}
          <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
            <h3 className={`font-semibold mb-4 transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
              Insights ({insightsList.length})
            </h3>
            <div className="space-y-3">
              {insightsList.map((insight, index) => (
                <div
                  key={index}
                  className={`flex items-start space-x-3 p-4 rounded-lg transition-colors ${
                    darkMode ? "bg-blue-900/10 border border-blue-800" : "bg-blue-50 border border-blue-200"
                  }`}
                >
                  <div
                    className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                      darkMode ? "bg-blue-900/30 text-blue-300" : "bg-blue-100 text-blue-700"
                    }`}
                  >
                    <span className="text-xs font-bold">{index + 1}</span>
                  </div>
                  <p className={`text-sm transition-colors ${darkMode ? "text-blue-300" : "text-blue-700"}`}>{insight}</p>
                </div>
              ))}
              {insightsList.length === 0 && <div className={`text-sm ${darkMode ? "text-gray-400" : "text-gray-600"}`}>No insights returned.</div>}
            </div>

            <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
              <div className="flex items-center space-x-4 text-sm">
                <div className="flex items-center space-x-2">
                  <Clock className="w-4 h-4 text-gray-400" />
                  <span className={`${darkMode ? "text-gray-400" : "text-gray-600"}`}>Analysis</span>
                </div>

                <div className="flex items-center space-x-2">
                  <BarChart3 className="w-4 h-4 text-gray-400" />
                  <span className={`${darkMode ? "text-gray-400" : "text-gray-600"}`}>
                    {entityList.length + risksList.length + insightsList.length + actionsList.length} total items
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Recommended Actions */}
          <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
            <h3 className={`font-semibold mb-4 transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
              Recommended Actions ({actionsList.length})
            </h3>
            <div className="space-y-3">
              {actionsList.map((a, i) => (
                <div
                  key={i}
                  className={`flex items-start gap-3 p-4 rounded-lg transition-colors ${
                    darkMode ? "bg-green-900/10 border border-green-800" : "bg-green-50 border border-green-200"
                  }`}
                >
                  <CheckCircle className={`${darkMode ? "text-green-300" : "text-green-700"} w-5 h-5 mt-0.5`} />
                  <div className={`text-sm ${darkMode ? "text-green-200" : "text-green-700"}`}>{a}</div>
                </div>
              ))}
              {actionsList.length === 0 && <div className={`text-sm ${darkMode ? "text-gray-400" : "text-gray-600"}`}>No actions returned.</div>}
            </div>
          </div>
        </>
      )}

      {/* No results yet */}
      {!isAnalyzing && !caseIntel && !err && (
        <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
          <div className={`text-center py-8 transition-colors ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
            <Brain className="w-10 h-10 mx-auto mb-3 opacity-50" />
            <p className="text-sm">No Case Intelligence data yet.</p>
            <button
              onClick={fetchCaseIntelFromBackend}
              className={`mt-3 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                darkMode ? "bg-purple-900/30 text-purple-300 hover:bg-purple-900/50" : "bg-purple-100 text-purple-700 hover:bg-purple-200"
              }`}
            >
              Run Analysis
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
