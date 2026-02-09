import React, { useState, useRef } from "react";
import {
  Upload,
  Lock,
  Shield,
  AlertTriangle,
  CheckCircle,
  Loader2,
} from "lucide-react";
import { apiPostForm } from "../api/client";

interface DocumentUploadProps {
  darkMode: boolean;
  onFileUpload: (file: File, settings: any) => void;
}

type IngestResponse = {
  docId: string;
  filename: string;
  used_ocr?: boolean;
  extract_kind?: string;
  stored: boolean;
  ttl_seconds?: number;
  path?: string;
};

export default function DocumentUpload({ darkMode, onFileUpload }: DocumentUploadProps) {
  const [dragActive, setDragActive] = useState(false);
  const [confidentialMode, setConfidentialMode] = useState(false);

  const [sourceLanguage, setSourceLanguage] = useState("auto");
  const [targetLanguage, setTargetLanguage] = useState("en");
  const [documentType, setDocumentType] = useState("legal");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const files = e.dataTransfer.files;
    if (files && files[0]) {
      void handleFile(files[0]);
    }
  };

  const validateFile = (file: File): string | null => {
    // 50MB limit
    const maxSize = 50 * 1024 * 1024;
    if (file.size > maxSize) return "File size too large. Please upload a file smaller than 50MB.";

    const supportedTypes = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/msword",
      "text/plain",
    ];

    const supportedExtensions = [".pdf", ".docx", ".doc", ".txt"];
    const isValidType =
      supportedTypes.includes(file.type) ||
      supportedExtensions.some((ext) => file.name.toLowerCase().endsWith(ext));

    if (!isValidType) return "Unsupported file type. Please upload PDF, DOCX, DOC, or TXT files.";

    return null;
  };

  const handleFile = async (file: File) => {
    setUploadError(null);

    const err = validateFile(file);
    if (err) {
      alert(err);
      return;
    }

    try {
      setUploading(true);

      // Call backend /ingest
      const form = new FormData();
      form.append("file", file);
      form.append("source_language", sourceLanguage);
      form.append("target_language", targetLanguage);
      form.append("document_type", documentType);
      form.append("confidential_mode", String(confidentialMode));

      const ingest = await apiPostForm<IngestResponse>("/ingest", form);

      setUploadedFile(file);

      // Pass docId + settings to parent (App) so other pages can use it
      onFileUpload(file, {
        docId: ingest.docId,
        confidentialMode,
        sourceLanguage,
        targetLanguage,
        documentType,

        backend: {
          stored: ingest.stored,
          filename: ingest.filename,
          path: ingest.path,
          used_ocr: ingest.used_ocr,
          extract_kind: ingest.extract_kind,
          ttl_seconds: ingest.ttl_seconds,
        },
      });

      console.log("Ingest OK:", ingest);
    } catch (e: any) {
      console.error(e);
      setUploadError(e?.message || "Upload failed. Please check the backend and try again.");
      setUploadedFile(null);
    } finally {
      setUploading(false);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      void handleFile(e.target.files[0]);
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-6">
      {/* Settings */}
      <div className={`p-6 rounded-xl border transition-colors ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
        <div className="flex items-center space-x-2 mb-4">
          <Shield className="w-5 h-5 text-blue-600" />
          <h3 className={`font-semibold transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
            Document Settings
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div>
              <label className={`block text-sm font-medium mb-2 transition-colors ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
                Source Language
              </label>
              <select
                value={sourceLanguage}
                onChange={(e) => setSourceLanguage(e.target.value)}
                disabled={uploading}
                className={`w-full px-3 py-2 text-sm lg:text-base rounded-lg border transition-colors focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                  darkMode ? "bg-gray-700 border-gray-600 text-white" : "bg-white border-gray-300 text-gray-900"
                } ${uploading ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                <option value="auto">Auto-detect</option>
                <option value="en">English</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="kn">Kannada (ಕನ್ನಡ)</option>
                <option value="ta">Tamil (தமிழ்)</option>
                <option value="te">Telugu (తెలుగు)</option>
                <option value="zh">Chinese</option>
                <option value="ja">Japanese</option>
                <option value="pt">Portuguese</option>
                <option value="it">Italian</option>
                <option value="ru">Russian</option>
              </select>
            </div>

            <div>
              <label className={`block text-sm font-medium mb-2 transition-colors ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
                Target Language
              </label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                disabled={uploading}
                className={`w-full px-3 py-2 text-sm lg:text-base rounded-lg border transition-colors ${
                  darkMode ? "bg-gray-700 border-gray-600 text-white" : "bg-white border-gray-300 text-gray-900"
                } ${uploading ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                <option value="en">English</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="kn">Kannada (ಕನ್ನಡ)</option>
                <option value="ta">Tamil (தமிழ்)</option>
                <option value="te">Telugu (తెలుగు)</option>
                <option value="zh">Chinese</option>
                <option value="ja">Japanese</option>
                <option value="pt">Portuguese</option>
                <option value="it">Italian</option>
                <option value="ru">Russian</option>
              </select>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className={`block text-sm font-medium mb-2 transition-colors ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
                Document Type
              </label>
              <select
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value)}
                disabled={uploading}
                className={`w-full px-3 py-2 text-sm lg:text-base rounded-lg border transition-colors ${
                  darkMode ? "bg-gray-700 border-gray-600 text-white" : "bg-white border-gray-300 text-gray-900"
                } ${uploading ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                <option value="legal">Legal Document</option>
                <option value="medical">Medical Document</option>
                <option value="technical">Technical Manual</option>
                <option value="financial">Financial Report</option>
                <option value="general">General Document</option>
              </select>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20">
              <div className="flex items-center space-x-2 flex-1">
                <Lock className="w-4 h-4 text-amber-600" />
                <div>
                  <p className="text-xs sm:text-sm font-medium text-amber-800 dark:text-amber-200">
                    Confidential Mode
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-300 hidden sm:block">
                    Process in memory only
                  </p>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                <input
                  type="checkbox"
                  checked={confidentialMode}
                  onChange={(e) => setConfidentialMode(e.target.checked)}
                  disabled={uploading}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Upload Area */}
      <div
        className={`relative p-4 sm:p-8 rounded-xl border-2 border-dashed transition-all ${
          dragActive
            ? "border-blue-500 bg-blue-50 dark:bg-blue-900/10"
            : darkMode
            ? "border-gray-600 bg-gray-800 hover:border-gray-500"
            : "border-gray-300 bg-gray-50 hover:border-gray-400"
        } ${uploading ? "opacity-70 pointer-events-none" : ""}`}
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragActive(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragActive(false);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={handleDrop}
      >
        <div className="text-center">
          {uploading ? (
            <div className="space-y-4">
              <Loader2 className="mx-auto w-12 h-12 animate-spin text-blue-600" />
              <div>
                <h3 className={`text-lg font-semibold transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
                  Uploading document…
                </h3>
                <p className={`text-sm transition-colors ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
                  Preparing your file for translation
                </p>
              </div>
            </div>
          ) : uploadedFile ? (
            <div className="space-y-4">
              <CheckCircle className="mx-auto w-12 h-12 text-green-600" />
              <div>
                <h3 className={`text-lg font-semibold transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
                  File ready
                </h3>
                <p className={`text-sm transition-colors ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
                  {uploadedFile.name} ({(uploadedFile.size / 1024 / 1024).toFixed(2)} MB)
                </p>
              </div>
              <div className="flex items-center justify-center space-x-2">
                <Shield className="w-4 h-4 text-green-600" />
                <span className="text-sm text-green-600 font-medium">Secured</span>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <Upload className={`mx-auto w-12 h-12 transition-colors ${dragActive ? "text-blue-600" : darkMode ? "text-gray-400" : "text-gray-500"}`} />
              <div>
                <h3 className={`text-lg font-semibold transition-colors ${darkMode ? "text-white" : "text-gray-900"}`}>
                  Upload a document
                </h3>
                <p className={`text-sm transition-colors ${darkMode ? "text-gray-400" : "text-gray-600"}`}>
                  Drag & drop your document here, or click to browse
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 text-xs text-gray-500">
                <span className="px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded text-xs">PDF (up to 50MB)</span>
                <span className="px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded">DOCX</span>
                <span className="px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded">DOC</span>
                <span className="px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded">TXT</span>
              </div>
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          accept=".pdf,.doc,.docx,.txt"
          onChange={handleFileInput}
          disabled={uploading}
        />
      </div>

      {uploadError && (
        <div className={`p-4 rounded-lg border-l-4 border-red-500 transition-colors ${darkMode ? "bg-red-900/20" : "bg-red-50"}`}>
          <div className="flex">
            <AlertTriangle className="w-5 h-5 text-red-500 mr-2 flex-shrink-0 mt-0.5" />
            <div>
              <h4 className={`font-medium transition-colors ${darkMode ? "text-red-200" : "text-red-800"}`}>Upload failed</h4>
              <p className={`text-sm transition-colors ${darkMode ? "text-red-300" : "text-red-700"}`}>{uploadError}</p>
            </div>
          </div>
        </div>
      )}

      {confidentialMode && (
        <div className={`p-4 rounded-lg border-l-4 border-amber-500 transition-colors ${darkMode ? "bg-amber-900/20" : "bg-amber-50"}`}>
          <div className="flex">
            <AlertTriangle className="w-5 h-5 text-amber-500 mr-2 flex-shrink-0 mt-0.5" />
            <div>
              <h4 className={`font-medium transition-colors ${darkMode ? "text-amber-200" : "text-amber-800"}`}>
                Confidential Mode enabled
              </h4>
              <p className={`text-sm transition-colors ${darkMode ? "text-amber-300" : "text-amber-700"}`}>
                Your document will be processed in memory. It can still be translated, but it is not stored on disk.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
