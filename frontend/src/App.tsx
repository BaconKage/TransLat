import React, { useEffect, useState } from "react";
import Header from "./components/Header";
import DocumentUpload from "./components/DocumentUpload";
import TranslationViewer from "./components/TranslationViewer";
import DocumentSummary from "./components/DocumentSummary";
import BlockchainVerification from "./components/BlockchainVerification";
import Glossary from "./components/Glossary";
import CaseIntelligence from "./components/CaseIntelligence";
import { Upload, FileText, BookOpen, Shield, BarChart3, ChevronRight, Brain } from "lucide-react";

// Keep these types for now (your components expect them)
import type { TranslationResult, TranslationSettings } from "./utils/translationService";

type ProcessingStage = "idle" | "processing" | "completed";

type StoredSession = {
  v: number;
  activeTab: string;
  docId: string | null;
  translationSettings: any | null;
  uploadedFileMeta: { name: string; size: number } | null;
  darkMode: boolean;
};

const STORAGE_KEY = "translat_session_v1";

function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [activeTab, setActiveTab] = useState("upload");

  // NOTE: After refresh, we cannot reconstruct the File object.
  // We store only metadata for display.
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedFileMeta, setUploadedFileMeta] = useState<{ name: string; size: number } | null>(null);

  const [translationSettings, setTranslationSettings] = useState<any>(null);

  // backend docId from /ingest
  const [docId, setDocId] = useState<string | null>(null);

  const [processingStage, setProcessingStage] = useState<ProcessingStage>("idle");
  const [translationResult, setTranslationResult] = useState<TranslationResult | null>(null);
  const [processingProgress, setProcessingProgress] = useState(0);

  /**
   * Restore session on first load
   * IMPORTANT: We DO NOT restore translationResult (by design: no retention).
   */
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved: StoredSession = JSON.parse(raw);

      setDarkMode(Boolean(saved.darkMode));
      setActiveTab(saved.activeTab || "upload");
      setDocId(saved.docId ?? null);
      setTranslationSettings(saved.translationSettings ?? null);
      setUploadedFileMeta(saved.uploadedFileMeta ?? null);

      // never restore translationResult (confidential / no retention)
      setTranslationResult(null);
      setProcessingStage("idle");
      setProcessingProgress(0);
    } catch {
      // ignore malformed storage
    }
  }, []);

  /**
   * Persist safe session state whenever it changes.
   */
  useEffect(() => {
    const payload: StoredSession = {
      v: 1,
      activeTab,
      docId,
      translationSettings,
      uploadedFileMeta,
      darkMode,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }, [activeTab, docId, translationSettings, uploadedFileMeta, darkMode]);

  // Called after DocumentUpload finishes /ingest (docId is inside settings.docId)
  const handleFileUpload = async (file: File, settings: any) => {
    setUploadedFile(file);
    setUploadedFileMeta({ name: file.name, size: file.size });

    // settings includes: docId, confidentialMode, sourceLanguage, targetLanguage, documentType, backend...
    setTranslationSettings(settings);

    if (settings?.docId) setDocId(settings.docId);

    setProcessingStage("idle");
    setProcessingProgress(0);

    // IMPORTANT: clear any previous translation result when a new file is uploaded
    setTranslationResult(null);

    setActiveTab("translation");
  };

  // tabs should unlock based on what we have
  const hasGlossary = Boolean((translationResult as any)?.keyTerms?.length);
  const hasSummary = Boolean((translationResult as any)?.summary);
  const hasCaseIntel = Boolean((translationResult as any)?.caseIntelligence);

  const tabs = [
    { id: "upload", name: "Upload", icon: Upload, enabled: true },
    { id: "translation", name: "Translation", icon: FileText, enabled: docId !== null },

    // These can be generated on-demand using docId
    { id: "case-intelligence", name: "Case Intelligence", icon: Brain, enabled: docId !== null },
    { id: "summary", name: "Summary", icon: BarChart3, enabled: docId !== null },

    // Glossary currently relies on translationResult.keyTerms
    { id: "glossary", name: "Glossary", icon: BookOpen, enabled: translationResult !== null && (hasGlossary || true) },

    // Verification depends on translationResult
    { id: "verification", name: "Blockchain", icon: Shield, enabled: translationResult !== null },
  ];

  const renderContent = () => {
    switch (activeTab) {
      case "upload":
        return <DocumentUpload darkMode={darkMode} onFileUpload={handleFileUpload} />;

      case "translation":
        return (
          <TranslationViewer
            darkMode={darkMode}
            translationResult={translationResult}
            translationSettings={translationSettings as TranslationSettings | null}
            // @ts-ignore - we are extending TranslationViewer props gradually
            docId={docId}
            onTranslated={(res: TranslationResult) => {
              setTranslationResult(res);
              setProcessingStage("completed");
              setProcessingProgress(100);
            }}
          />
        );

      case "case-intelligence":
        return (
          <CaseIntelligence
            darkMode={darkMode}
            translationResult={translationResult}
            // @ts-ignore
            docId={docId}
          />
        );

      case "summary":
        return <DocumentSummary darkMode={darkMode} translationResult={translationResult} />;

      case "glossary":
        return <Glossary darkMode={darkMode} keyTerms={(translationResult as any)?.keyTerms || []} />;

      case "verification":
        return <BlockchainVerification darkMode={darkMode} translationResult={translationResult} />;

      default:
        return <DocumentUpload darkMode={darkMode} onFileUpload={handleFileUpload} />;
    }
  };

  const currentName = uploadedFile?.name || uploadedFileMeta?.name;
  const currentSize = uploadedFile?.size || uploadedFileMeta?.size;

  return (
    <div className={`min-h-screen transition-colors ${darkMode ? "bg-gray-900" : "bg-gray-50"}`}>
      <Header darkMode={darkMode} setDarkMode={setDarkMode} />

      <div className="flex">
        {/* Sidebar Navigation */}
        <div
          className={`hidden lg:block w-64 min-h-screen border-r transition-colors ${
            darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"
          }`}
        >
          <div className="p-6">
            <div className="space-y-2">
              {tabs.map((tab) => {
                const IconComponent = tab.icon;
                const isActive = activeTab === tab.id;
                const isEnabled = tab.enabled;

                return (
                  <button
                    key={tab.id}
                    onClick={() => isEnabled && setActiveTab(tab.id)}
                    disabled={!isEnabled}
                    className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg text-left transition-all ${
                      isActive
                        ? darkMode
                          ? "bg-blue-900/30 text-blue-300 border border-blue-800"
                          : "bg-blue-50 text-blue-700 border border-blue-200"
                        : isEnabled
                        ? darkMode
                          ? "text-gray-300 hover:bg-gray-700 hover:text-white"
                          : "text-gray-700 hover:bg-gray-50 hover:text-gray-900"
                        : darkMode
                        ? "text-gray-600 cursor-not-allowed"
                        : "text-gray-400 cursor-not-allowed"
                    }`}
                  >
                    <IconComponent className="w-5 h-5 flex-shrink-0" />
                    <span className="font-medium">{tab.name}</span>
                    {isEnabled && !isActive && (
                      <ChevronRight className="w-4 h-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Processing UI reserved for backend stages */}
            {processingStage === "processing" && (
              <div
                className={`mt-6 p-4 rounded-lg border transition-colors ${
                  darkMode ? "bg-blue-900/10 border-blue-800" : "bg-blue-50 border-blue-200"
                }`}
              >
                <div className="flex items-center space-x-2 mb-2">
                  <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin flex-shrink-0"></div>
                  <span className={`text-sm font-medium transition-colors ${darkMode ? "text-blue-300" : "text-blue-700"}`}>
                    Processing Document
                  </span>
                  <span className={`text-xs transition-colors ${darkMode ? "text-blue-400" : "text-blue-600"}`}>
                    {Math.round(processingProgress)}%
                  </span>
                </div>
                <div className={`w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2`}>
                  <div
                    className="bg-gradient-to-r from-blue-500 to-blue-600 h-2 rounded-full transition-all duration-500 ease-out"
                    style={{ width: `${processingProgress}%` }}
                  ></div>
                </div>
                <div className={`text-xs transition-colors ${darkMode ? "text-blue-400" : "text-blue-600"}`}>
                  AI is processing your document securely.
                </div>
              </div>
            )}

            {(currentName || docId) && (
              <div
                className={`mt-6 p-4 rounded-lg border transition-colors ${
                  darkMode ? "bg-gray-900/50 border-gray-600" : "bg-gray-50 border-gray-200"
                }`}
              >
                <h4 className={`font-medium mb-2 transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
                  Current Document
                </h4>

                {currentName ? (
                  <>
                    <p className={`text-sm transition-colors ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
                      {currentName}
                    </p>
                    {typeof currentSize === "number" && (
                      <p className={`text-xs mt-1 transition-colors ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
                        {(currentSize / 1024 / 1024).toFixed(2)} MB
                      </p>
                    )}
                  </>
                ) : (
                  <p className={`text-sm transition-colors ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
                    (Session restored — re-upload required to reprocess)
                  </p>
                )}

                {translationSettings && (
                  <div className="mt-2 space-y-1">
                    <div className={`text-xs transition-colors ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
                      {translationSettings.sourceLanguage === "auto"
                        ? "Auto-detect"
                        : String(translationSettings.sourceLanguage).toUpperCase()}
                      {" → "}
                      {String(translationSettings.targetLanguage).toUpperCase()}
                    </div>

                    <div className={`text-xs transition-colors ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
                      Type: {translationSettings.documentType}
                    </div>

                    {translationSettings.confidentialMode && (
                      <div className="flex items-center space-x-1 text-xs text-amber-600 dark:text-amber-400">
                        <Shield className="w-3 h-3" />
                        <span>Confidential Mode</span>
                      </div>
                    )}

                    {docId && (
                      <div className={`text-[11px] mt-1 break-all transition-colors ${darkMode ? "text-gray-500" : "text-gray-500"}`}>
                        docId: {docId}
                      </div>
                    )}

                    <div className={`text-[11px] mt-2 transition-colors ${darkMode ? "text-gray-500" : "text-gray-500"}`}>
                      Note: Translation output is not stored. Refresh may require re-translation.
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile Navigation */}
        <div
          className={`lg:hidden fixed bottom-0 left-0 right-0 z-50 border-t transition-colors ${
            darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"
          }`}
        >
          <div className="flex justify-around py-2">
            {tabs.slice(0, 4).map((tab) => {
              const IconComponent = tab.icon;
              const isActive = activeTab === tab.id;
              const isEnabled = tab.enabled;

              return (
                <button
                  key={tab.id}
                  onClick={() => isEnabled && setActiveTab(tab.id)}
                  disabled={!isEnabled}
                  className={`flex flex-col items-center space-y-1 px-3 py-2 rounded-lg transition-all ${
                    isActive
                      ? darkMode
                        ? "text-blue-300"
                        : "text-blue-700"
                      : isEnabled
                      ? darkMode
                        ? "text-gray-300 hover:text-white"
                        : "text-gray-700 hover:text-gray-900"
                      : darkMode
                      ? "text-gray-600 cursor-not-allowed"
                      : "text-gray-400 cursor-not-allowed"
                  }`}
                >
                  <IconComponent className="w-5 h-5" />
                  <span className="text-xs font-medium">{tab.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 p-4 lg:p-6 pb-20 lg:pb-6">
          <div className="max-w-7xl mx-auto">{renderContent()}</div>
        </div>
      </div>
    </div>
  );
}

export default App;
