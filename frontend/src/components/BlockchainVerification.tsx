import React, { useEffect, useMemo, useState } from "react";
import {
  Shield,
  CheckCircle,
  AlertTriangle,
  Clock,
  Hash,
  Download,
  Copy,
} from "lucide-react";

interface BlockchainVerificationProps {
  darkMode: boolean;
  translationResult?: any;
}

/**
 * Frontend-only "Security & Integrity" verification.
 * - Computes SHA-256 hashes locally (no backend, no storage)
 * - Generates a downloadable verification receipt JSON
 * - Lets user copy fingerprints
 */
export default function BlockchainVerification({
  darkMode,
  translationResult,
}: BlockchainVerificationProps) {
  const [verificationStatus, setVerificationStatus] = useState<
    "pending" | "verified" | "failed"
  >("pending");
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [originalHash, setOriginalHash] = useState<string>("");
  const [translatedHash, setTranslatedHash] = useState<string>("");
  const [timestamp, setTimestamp] = useState<string>("");

  // If you pass these in your translationResult, we’ll use them.
  const engine: string =
    translationResult?.engine ||
    translationResult?.mode ||
    translationResult?.provider ||
    "local";
  const sourceLanguage: string =
    translationResult?.sourceLanguage ||
    translationResult?.source_language ||
    translationResult?.detectedLanguage ||
    "auto";
  const targetLanguage: string =
    translationResult?.targetLanguage || translationResult?.target_language || "en";
  const confidentialMode: boolean = Boolean(
    translationResult?.confidential_mode ?? translationResult?.confidentialMode ?? true
  );

  const originalText = useMemo(() => {
    const t = translationResult?.originalText ?? translationResult?.original_text ?? "";
    return typeof t === "string" ? t : String(t ?? "");
  }, [translationResult]);

  const translatedText = useMemo(() => {
    const t =
      translationResult?.translatedText ?? translationResult?.translated_text ?? "";
    return typeof t === "string" ? t : String(t ?? "");
  }, [translationResult]);

  function bytesToHex(bytes: ArrayBuffer) {
    return Array.from(new Uint8Array(bytes))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  async function sha256String(input: string): Promise<string> {
    const enc = new TextEncoder();
    const data = enc.encode(input);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return `sha256:${bytesToHex(digest)}`;
  }

  const truncateHash = (hash: string) => {
    if (!hash) return "";
    return `${hash.substring(0, 18)}...${hash.substring(hash.length - 14)}`;
  };

  const formatTimestamp = (ts: string) => {
    try {
      return new Date(ts).toLocaleString();
    } catch {
      return ts;
    }
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback (older browsers)
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
  };

  const buildReceipt = () => {
    const receipt = {
      app: "SecureTranslate AI",
      type: "integrity_receipt",
      version: "1.0",
      timestamp,
      storage: "none",
      confidentiality_mode: confidentialMode,
      engine,
      source_language: sourceLanguage,
      target_language: targetLanguage,
      original_text_sha256: originalHash,
      translated_text_sha256: translatedHash,
    };
    return receipt;
  };

  const downloadJson = (obj: any, filename: string) => {
    const blob = new Blob([JSON.stringify(obj, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const startVerification = async () => {
    setIsVerifying(true);
    setVerificationStatus("pending");
    setErrorMsg(null);

    try {
      // Basic sanity: must have text to hash
      if (!originalText && !translatedText) {
        throw new Error(
          "No text available to verify. Please translate a document first."
        );
      }

      const now = new Date().toISOString();
      setTimestamp(now);

      const [oh, th] = await Promise.all([
        sha256String(originalText || ""),
        sha256String(translatedText || ""),
      ]);

      setOriginalHash(oh);
      setTranslatedHash(th);

      setVerificationStatus("verified");
    } catch (e: any) {
      setVerificationStatus("failed");
      setErrorMsg(e?.message || "Integrity verification failed.");
    } finally {
      setIsVerifying(false);
    }
  };

  useEffect(() => {
    if (!translationResult) return;
    // Auto-run verification on new result
    startVerification();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [translationResult]);

  if (!translationResult) {
    return (
      <div
        className={`text-center py-12 transition-colors ${
          darkMode ? "text-gray-400" : "text-gray-500"
        }`}
      >
        <Shield className="w-12 h-12 mx-auto mb-4 opacity-50" />
        <p>
          No document available for verification. Please upload and translate a
          document first.
        </p>
      </div>
    );
  }

  const cardBase = `p-6 rounded-xl border transition-colors ${
    darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"
  }`;

  return (
    <div className="space-y-6">
      {/* Status */}
      <div className={cardBase}>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-2">
            <Shield className="w-6 h-6 text-green-600" />
            <h3
              className={`text-lg font-semibold transition-colors ${
                darkMode ? "text-white" : "text-gray-900"
              }`}
            >
              Security & Integrity
            </h3>
          </div>

          {verificationStatus === "verified" && (
            <div className="flex items-center space-x-2 px-3 py-1 bg-green-100 dark:bg-green-900/30 rounded-full">
              <CheckCircle className="w-4 h-4 text-green-600" />
              <span className="text-sm font-medium text-green-700 dark:text-green-400">
                Verified Locally
              </span>
            </div>
          )}

          {verificationStatus === "pending" && (
            <div className="flex items-center space-x-2 px-3 py-1 bg-blue-100 dark:bg-blue-900/30 rounded-full">
              <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
              <span className="text-sm font-medium text-blue-700 dark:text-blue-400">
                {isVerifying ? "Verifying..." : "Pending"}
              </span>
            </div>
          )}

          {verificationStatus === "failed" && (
            <div className="flex items-center space-x-2 px-3 py-1 bg-red-100 dark:bg-red-900/30 rounded-full">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <span className="text-sm font-medium text-red-700 dark:text-red-400">
                Failed
              </span>
            </div>
          )}
        </div>

        {/* Pending UI */}
        {verificationStatus === "pending" && (
          <div
            className={`p-6 rounded-lg border transition-colors ${
              darkMode
                ? "bg-blue-900/10 border-blue-800"
                : "bg-blue-50 border-blue-200"
            }`}
          >
            <div className="text-center">
              <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
              <h4
                className={`font-medium mb-2 transition-colors ${
                  darkMode ? "text-blue-300" : "text-blue-700"
                }`}
              >
                Computing local fingerprints
              </h4>
              <p
                className={`text-sm transition-colors ${
                  darkMode ? "text-blue-400" : "text-blue-600"
                }`}
              >
                Hashing original + translated text inside your browser (no storage).
              </p>
            </div>
          </div>
        )}

        {/* Failed UI */}
        {verificationStatus === "failed" && (
          <div
            className={`p-6 rounded-lg border border-red-500 transition-colors ${
              darkMode ? "bg-red-900/10" : "bg-red-50"
            }`}
          >
            <div className="text-center">
              <AlertTriangle className="w-12 h-12 text-red-600 mx-auto mb-4" />
              <h4 className="font-medium mb-2 text-red-700 dark:text-red-400">
                Integrity verification failed
              </h4>
              <p
                className={`text-sm mb-4 transition-colors ${
                  darkMode ? "text-red-300" : "text-red-600"
                }`}
              >
                {errorMsg || "Unable to compute fingerprints. Please try again."}
              </p>
              <button
                onClick={startVerification}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  darkMode
                    ? "bg-red-900/30 text-red-300 hover:bg-red-900/50"
                    : "bg-red-100 text-red-700 hover:bg-red-200"
                }`}
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Verified UI */}
        {verificationStatus === "verified" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6">
              {/* Original hash */}
              <div
                className={`p-4 rounded-lg border transition-colors ${
                  darkMode
                    ? "bg-gray-900/50 border-gray-600"
                    : "bg-gray-50 border-gray-200"
                }`}
              >
                <div className="flex items-center space-x-2 mb-2">
                  <Hash className="w-4 h-4 text-blue-600" />
                  <span
                    className={`text-xs sm:text-sm font-medium transition-colors ${
                      darkMode ? "text-gray-300" : "text-gray-700"
                    }`}
                  >
                    Original Text Fingerprint
                  </span>
                </div>
                <p
                  className={`text-xs font-mono break-all transition-colors ${
                    darkMode ? "text-gray-400" : "text-gray-600"
                  }`}
                  title={originalHash}
                >
                  {truncateHash(originalHash)}
                </p>
                <button
                  onClick={() => copyToClipboard(originalHash)}
                  className="text-xs text-blue-600 hover:text-blue-700 mt-2 inline-flex items-center"
                >
                  <Copy className="w-3 h-3 mr-1" />
                  Copy
                </button>
              </div>

              {/* Translation hash */}
              <div
                className={`p-4 rounded-lg border transition-colors ${
                  darkMode
                    ? "bg-gray-900/50 border-gray-600"
                    : "bg-gray-50 border-gray-200"
                }`}
              >
                <div className="flex items-center space-x-2 mb-2">
                  <Hash className="w-4 h-4 text-purple-600" />
                  <span
                    className={`text-xs sm:text-sm font-medium transition-colors ${
                      darkMode ? "text-gray-300" : "text-gray-700"
                    }`}
                  >
                    Translation Fingerprint
                  </span>
                </div>
                <p
                  className={`text-xs font-mono break-all transition-colors ${
                    darkMode ? "text-gray-400" : "text-gray-600"
                  }`}
                  title={translatedHash}
                >
                  {truncateHash(translatedHash)}
                </p>
                <button
                  onClick={() => copyToClipboard(translatedHash)}
                  className="text-xs text-blue-600 hover:text-blue-700 mt-2 inline-flex items-center"
                >
                  <Copy className="w-3 h-3 mr-1" />
                  Copy
                </button>
              </div>

              {/* Timestamp / mode */}
              <div
                className={`p-4 rounded-lg border transition-colors ${
                  darkMode
                    ? "bg-gray-900/50 border-gray-600"
                    : "bg-gray-50 border-gray-200"
                }`}
              >
                <div className="flex items-center space-x-2 mb-2">
                  <Clock className="w-4 h-4 text-green-600" />
                  <span
                    className={`text-xs sm:text-sm font-medium transition-colors ${
                      darkMode ? "text-gray-300" : "text-gray-700"
                    }`}
                  >
                    Verification Details
                  </span>
                </div>
                <p
                  className={`text-xs sm:text-sm font-medium transition-colors ${
                    darkMode ? "text-white" : "text-gray-900"
                  }`}
                >
                  {formatTimestamp(timestamp)}
                </p>
                <p
                  className={`text-xs mt-1 transition-colors ${
                    darkMode ? "text-gray-400" : "text-gray-600"
                  }`}
                >
                  Engine: <b>{String(engine).toUpperCase()}</b>
                </p>
                <p
                  className={`text-xs transition-colors ${
                    darkMode ? "text-gray-400" : "text-gray-600"
                  }`}
                >
                  Confidentiality: <b>{confidentialMode ? "ON" : "OFF"}</b> • Storage:{" "}
                  <b>None</b>
                </p>
              </div>
            </div>

            {/* Receipt actions */}
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                onClick={() => downloadJson(buildReceipt(), "verification-receipt.json")}
                className={`px-3 lg:px-4 py-2 rounded-lg text-xs lg:text-sm font-medium transition-colors ${
                  darkMode
                    ? "bg-blue-900/30 text-blue-300 hover:bg-blue-900/50"
                    : "bg-blue-100 text-blue-700 hover:bg-blue-200"
                }`}
              >
                <Download className="w-4 h-4 inline mr-2" />
                Download Receipt (JSON)
              </button>

              <button
                onClick={() =>
                  copyToClipboard(
                    JSON.stringify(buildReceipt(), null, 2)
                  )
                }
                className={`px-3 lg:px-4 py-2 rounded-lg text-xs lg:text-sm font-medium transition-colors ${
                  darkMode
                    ? "bg-gray-900/40 text-gray-300 hover:bg-gray-700"
                    : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
                }`}
              >
                <Copy className="w-4 h-4 inline mr-2" />
                Copy Receipt
              </button>

              <button
                onClick={startVerification}
                className={`px-3 lg:px-4 py-2 rounded-lg text-xs lg:text-sm font-medium transition-colors ${
                  darkMode
                    ? "bg-green-900/30 text-green-300 hover:bg-green-900/50"
                    : "bg-green-100 text-green-700 hover:bg-green-200"
                }`}
              >
                Re-verify Now
              </button>
            </div>

            {/* Honest explanation */}
            <div
              className={`mt-6 p-4 rounded-lg border transition-colors ${
                darkMode
                  ? "bg-gray-900/30 border-gray-700 text-gray-300"
                  : "bg-gray-50 border-gray-200 text-gray-700"
              }`}
            >
              <p className="text-sm">
                <b>How this works:</b> Your browser computes SHA-256 fingerprints of the
                original and translated text. If either text is modified, the fingerprint
                changes immediately. No document contents are stored by this verification
                step.
              </p>
              <p className="text-xs mt-2 opacity-80">
                Tip: Save the downloaded receipt to prove integrity later (offline).
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
