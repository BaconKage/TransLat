import React, { useEffect, useMemo, useState } from "react";
import { FileText, AlertCircle, CheckCircle, Download } from "lucide-react";
import { TranslationResult } from "../utils/translationService";
import { apiPostJson } from "../api/client";

type BackendSummary = {
  summary: string;
  confidence: number; // 0-100
  risk_score: number; // 0-100
  recommendations: string[];
};

interface DocumentSummaryProps {
  darkMode: boolean;
  translationResult: TranslationResult | null;
}

export default function DocumentSummary({ darkMode, translationResult }: DocumentSummaryProps) {
  const [summaryData, setSummaryData] = useState<BackendSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const docId = (translationResult as any)?.docId as string | undefined;

  // If backend already returned summary in translationResult, use it.
  useEffect(() => {
    const s = (translationResult as any)?.summary;
    if (s && typeof s === "object" && typeof s.summary === "string") {
      setSummaryData(s);
    } else {
      setSummaryData(null);
    }
  }, [translationResult]);

  const fetchSummaryFromBackend = async () => {
    if (!docId) {
      setErr("Missing docId. Please re-upload the document and translate again.");
      return;
    }

    setErr(null);
    setIsLoading(true);
    try {
      const res = await apiPostJson<any>("/translate", {
        docId,
        mode: "hybrid",
        extras: { glossary: false, case_intel: false, summary: true },
        document_type: (translationResult as any)?.documentType ?? "general",
      });

      const s = res?.summary;
      if (!s) throw new Error("Backend returned no summary. Ensure Gemini is enabled and summary extra is checked.");
      setSummaryData(s);
    } catch (e: any) {
      setErr(e?.message || "Summary failed. Check backend logs and try again.");
    } finally {
      setIsLoading(false);
    }
  };

  // Auto-run once if we don't have summary yet
  useEffect(() => {
    if (!translationResult) return;
    if (summaryData) return;
    fetchSummaryFromBackend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [translationResult]);

  const riskLabel = useMemo(() => {
    const r = summaryData?.risk_score ?? 0;
    if (r >= 70) return { label: "High", cls: darkMode ? "bg-red-900/30 text-red-200" : "bg-red-100 text-red-800" };
    if (r >= 40) return { label: "Medium", cls: darkMode ? "bg-amber-900/30 text-amber-200" : "bg-amber-100 text-amber-800" };
    return { label: "Low", cls: darkMode ? "bg-green-900/30 text-green-200" : "bg-green-100 text-green-800" };
  }, [summaryData, darkMode]);

  const exportResults = () => {
    if (!summaryData) return;

    const exportData = {
      docId: docId ?? null,
      summary: summaryData,
      timestamp: new Date().toISOString(),
    };

    const dataStr = JSON.stringify(exportData, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `summary-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!translationResult) {
    return (
      <div className={`text-center py-12 transition-colors ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
        <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
        <p>No document summary available. Please translate a document first.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <FileText className="w-5 h-5 text-blue-600" />
              <h3 className={`font-semibold ${darkMode ? "text-white" : "text-gray-900"}`}>Document Summary</h3>
            </div>
            <p className={`text-sm ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
              Overall summary of the entire document
            </p>
          </div>

          <button
            onClick={exportResults}
            disabled={!summaryData}
            className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors ${
              summaryData
                ? darkMode
                  ? "bg-blue-900/30 text-blue-300 hover:bg-blue-900/50"
                  : "bg-blue-100 text-blue-700 hover:bg-blue-200"
                : "opacity-50 cursor-not-allowed bg-gray-100 dark:bg-gray-700 text-gray-400"
            }`}
          >
            <Download className="w-4 h-4" />
            Export
          </button>
        </div>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
          <div className="text-center">
            <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <h4 className={`font-medium mb-2 ${darkMode ? "text-white" : "text-gray-900"}`}>Generating summary…</h4>
            <p className={`text-sm ${darkMode ? "text-gray-400" : "text-gray-600"}`}>This may take a few seconds.</p>
          </div>
        </div>
      )}

      {/* Error */}
      {err && !isLoading && (
        <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
          <div className="flex items-start gap-3">
            <AlertCircle className="w-6 h-6 text-red-500 mt-0.5" />
            <div>
              <div className={`font-semibold ${darkMode ? "text-white" : "text-gray-900"}`}>Summary failed</div>
              <div className={`text-sm mt-1 ${darkMode ? "text-gray-300" : "text-gray-700"}`}>{err}</div>
              <div className={`text-xs mt-2 ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
                If you see “model overloaded (503)”, wait 30–60 seconds and refresh / re-run.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Summary content */}
      {summaryData && !isLoading && (
        <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-500" />
              <span className={`text-sm ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
                Confidence: <b>{summaryData.confidence}%</b>
              </span>
            </div>

            <span className={`px-3 py-1 rounded-full text-sm font-medium ${riskLabel.cls}`}>
              Risk: {riskLabel.label} ({summaryData.risk_score}%)
            </span>
          </div>

          <div className="mb-6">
            <h4 className={`font-medium mb-2 ${darkMode ? "text-white" : "text-gray-900"}`}>Summary</h4>
            <p className={`text-sm leading-relaxed ${darkMode ? "text-gray-300" : "text-gray-700"}`}>{summaryData.summary}</p>
          </div>

          <div>
            <h4 className={`font-medium mb-2 ${darkMode ? "text-white" : "text-gray-900"}`}>Recommendations</h4>
            {summaryData.recommendations?.length ? (
              <ul className="space-y-2">
                {summaryData.recommendations.map((rec, i) => (
                  <li key={i} className={`text-sm flex items-start ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
                    <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-xs font-medium mr-2 flex-shrink-0 mt-0.5 ${
                      darkMode ? "bg-green-900/30 text-green-300" : "bg-green-100 text-green-700"
                    }`}>
                      {i + 1}
                    </span>
                    {rec}
                  </li>
                ))}
              </ul>
            ) : (
              <div className={`text-sm ${darkMode ? "text-gray-400" : "text-gray-600"}`}>No recommendations returned.</div>
            )}
          </div>

          <div className="mt-4 text-xs text-gray-500 dark:text-gray-400">
            Document ID (docId: <span className="font-mono">{docId ?? "unknown"}</span>)
          </div>
        </div>
      )}
    </div>
  );
}
