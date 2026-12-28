import React, { useState, useRef } from 'react';
import {
  FileUp,
  FileText,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  Download,
  BookmarkPlus,
  Trash2,
  HelpCircle,
  CheckCircle2,
  Link2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useHealthData } from '../context/HealthDataContext';
import { apiPostJson, getUserFriendlyError } from '../lib/api';
import { LabResultItem, LabStatus, MedicalReportRecord, getTodayDateStr } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface AnalyzedReportDraft {
  title: string;
  reportType: string;
  reportDate: string;
  fileName: string;
  imageQualityNote: string;
  summary: string;
  disclaimer: string;
  results: LabResultItem[];
  doctorQuestions: string[];
}

const STATUS_BADGE: Record<LabStatus, { label: string; className: string }> = {
  within_range: { label: 'Within range', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  below_range: { label: 'Below range', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  above_range: { label: 'Above range', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  unable_to_determine: { label: 'Unable to determine', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function downloadReportSummary(report: AnalyzedReportDraft | MedicalReportRecord) {
  const lines = [
    `HEALTH UPDATE 2.0 — EDUCATIONAL REPORT SUMMARY`,
    `================================================`,
    `Title: ${report.title}`,
    `Report Type: ${report.reportType}`,
    `Report Date: ${report.reportDate || 'Not specified'}`,
    `Source File: ${report.fileName}`,
    ``,
    `IMPORTANT DISCLAIMER`,
    report.disclaimer,
    ``,
    ...(report.imageQualityNote ? [`IMAGE / DOCUMENT QUALITY NOTE`, report.imageQualityNote, ``] : []),
    `EXTRACTED TEST RESULTS (FACTUAL DATA FROM REPORT)`,
    `------------------------------------------------`,
    ...report.results.map(
      (r) =>
        `• ${r.testName}: ${r.value} ${r.unit} | Ref: ${r.referenceRange} | Status: ${STATUS_BADGE[r.status]?.label || r.status}\n  Plain-language note: ${r.explanation}`
    ),
    ``,
    `AI EDUCATIONAL SUMMARY`,
    `----------------------`,
    report.summary,
    ``,
    `QUESTIONS TO ASK YOUR DOCTOR`,
    `----------------------------`,
    ...report.doctorQuestions.map((q, i) => `${i + 1}. ${q}`),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(report.title || 'medical-report').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 50)}_summary.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function MedicalReportAnalyzer() {
  const {
    medicalReports,
    addMedicalReport,
    deleteMedicalReport,
    addHistoryRecord,
    updateMedicalReportLink,
    user,
  } = useHealthData();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AnalyzedReportDraft | null>(null);
  const [activeSaved, setActiveSaved] = useState<MedicalReportRecord | null>(null);
  const [savingMsg, setSavingMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MedicalReportRecord | null>(null);

  const displayedReport = draft || activeSaved;

  const handleFileChange = (file: File | null) => {
    setError(null);
    setSavingMsg('');
    if (!file) return;

    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
    if (!allowed.includes(file.type.toLowerCase())) {
      setError('Unsupported file format. Please select a PDF, JPG, JPEG, or PNG file.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setError('Please upload a file smaller than 6 MB for reliable analysis.');
      return;
    }
    setSelectedFile(file);
  };

  const handleAnalyze = async () => {
    if (!selectedFile) return;
    setIsAnalyzing(true);
    setError(null);
    setDraft(null);
    setActiveSaved(null);
    setSavingMsg('');

    try {
      const base64Data = await readFileAsBase64(selectedFile);
      const data = await apiPostJson<AnalyzedReportDraft>('/api/report-analyze', {
        fileName: selectedFile.name,
        mimeType: selectedFile.type,
        base64Data,
      });
      setDraft(data);
    } catch (err: any) {
      setError(err.message || 'An error occurred while analyzing the report.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveDraft = async (alsoAddToHistory: boolean) => {
    if (!draft) return;
    setSavingMsg('');
    try {
      const reportId = await addMedicalReport({
        ...draft,
        reportDate: draft.reportDate || getTodayDateStr(),
        linkedHistoryId: '',
      });

      if (alsoAddToHistory) {
        const histId = await addHistoryRecord({
          title: draft.title,
          category: 'report',
          date: draft.reportDate || getTodayDateStr(),
          provider: draft.reportType,
          notes: draft.summary.slice(0, 1000),
          linkedReportId: reportId,
        });
        await updateMedicalReportLink(reportId, histId);
      }

      setSavingMsg(
        alsoAddToHistory
          ? 'Report summary saved and linked to your Medical History timeline (original file was NOT stored).'
          : 'Report summary saved to your records (original file was NOT stored).'
      );
      setDraft(null);
      setSelectedFile(null);
    } catch (err) {
      setError(getUserFriendlyError(err, 'Unable to save the report summary right now.'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Upload Area */}
      <div className="glass-card rounded-3xl p-6 md:p-8 shadow-lg space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center text-white shadow-md shrink-0">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">AI Medical Report Analyzer</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Upload a lab report (PDF, JPG, JPEG, or PNG) to extract values, compare against the lab's supplied ranges, and understand terms simply.
              </p>
            </div>
          </div>
        </div>

        {/* Privacy note */}
        <div className="bg-emerald-50/70 border border-emerald-200/70 rounded-2xl p-4 flex items-start gap-3 text-xs text-emerald-900">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Privacy-First Processing:</strong> Your uploaded document is processed transiently by our server-side AI provider (Google Gemini) to extract text and is <strong>not stored</strong> on our server or database. You may optionally save only the compact structured summary below to {user ? 'your private account' : 'this browser'}.
          </p>
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFileChange(e.dataTransfer.files?.[0] || null);
          }}
          className="border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-white/60 rounded-2xl p-8 text-center space-y-3 transition-colors"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            className="sr-only"
            onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
          />
          <FileUp className="w-10 h-10 text-indigo-500 mx-auto" />
          <div>
            <p className="text-sm font-semibold text-slate-800">
              {selectedFile ? selectedFile.name : 'Choose or drag & drop your medical report'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Supports CBC, Lipid Profile, Blood Sugar, Thyroid, LFT, KFT, Vitamin tests & general lab reports (PDF/JPG/PNG, max 6 MB)
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl shadow-xs cursor-pointer"
            >
              {selectedFile ? 'Choose Another File' : 'Browse File'}
            </button>
            <button
              type="button"
              disabled={!selectedFile || isAnalyzing}
              onClick={handleAnalyze}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analyzing Report...
                </>
              ) : (
                'Analyze Report'
              )}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-center gap-3 text-sm"
            >
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </motion.div>
          )}
          {savingMsg && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl p-4 flex items-center gap-3 text-sm"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{savingMsg}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Displayed Report Analysis */}
      {displayedReport && (
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-3xl p-6 md:p-8 shadow-lg space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                {displayedReport.reportType}
              </span>
              <h3 className="text-xl font-bold text-slate-900 mt-1">{displayedReport.title}</h3>
              <p className="text-xs text-slate-500 mt-1">
                Date: {displayedReport.reportDate || 'Not specified'} · File: {displayedReport.fileName}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => downloadReportSummary(displayedReport)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Summary
              </button>
              {draft && (
                <>
                  <button
                    onClick={() => handleSaveDraft(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Save Summary
                  </button>
                  <button
                    onClick={() => handleSaveDraft(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Save & Add to History
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Disclaimer */}
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{displayedReport.disclaimer}</p>
          </div>

          {/* Image Quality Note */}
          {displayedReport.imageQualityNote && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-700">
              <strong className="text-slate-900">Document Quality Note: </strong>
              {displayedReport.imageQualityNote}
            </div>
          )}

          {/* Extracted Table (Factual Data) */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-slate-900">
              Extracted Laboratory Facts
              <span className="ml-2 text-[11px] font-medium text-slate-500">
                (Compared only against reference ranges shown on the document)
              </span>
            </h4>
            {displayedReport.results.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-100">
                No structured test rows could be reliably extracted from this file. Please try uploading a clearer image or PDF.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-2xl bg-white">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px] tracking-wide">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Test Name</th>
                      <th className="py-3 px-4 font-semibold">Result</th>
                      <th className="py-3 px-4 font-semibold">Reference Range</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedReport.results.map((item, idx) => {
                      const badge = STATUS_BADGE[item.status] || STATUS_BADGE.unable_to_determine;
                      return (
                        <tr key={idx} className="hover:bg-slate-50/60 align-top">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">{item.testName}</p>
                            {item.explanation && (
                              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                <span className="font-medium text-indigo-600">Educational note: </span>
                                {item.explanation}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                            {item.value || '—'} {item.unit}
                          </td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                            {item.referenceRange || 'Not provided'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badge.className}`}>
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* AI Educational Summary vs Questions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-5 space-y-2">
              <h4 className="text-xs font-bold text-indigo-800 uppercase tracking-wide">
                AI Educational Interpretation (Not a Diagnosis)
              </h4>
              <p className="text-sm text-slate-700 leading-relaxed">{displayedReport.summary}</p>
            </div>

            <div className="bg-teal-50/60 border border-teal-100 rounded-2xl p-5 space-y-2">
              <h4 className="text-xs font-bold text-teal-800 uppercase tracking-wide flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5" />
                Questions to Ask Your Doctor
              </h4>
              <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                {displayedReport.doctorQuestions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          </div>
        </motion.div>
      )}

      {/* Saved Summaries */}
      <div className="glass-card rounded-3xl p-6 md:p-8 shadow-md space-y-4">
        <h3 className="text-base font-bold text-slate-900">Saved Report Summaries</h3>
        {medicalReports.length === 0 ? (
          <p className="text-xs text-slate-500">No saved report summaries yet. Analyze a report above and click "Save Summary" to keep its structured breakdown.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {medicalReports.map((rep) => (
              <div
                key={rep.id}
                className="bg-white/80 border border-slate-100 rounded-2xl p-4 flex items-center justify-between gap-3 hover:shadow-sm transition-all"
              >
                <button
                  onClick={() => {
                    setDraft(null);
                    setActiveSaved(rep);
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{rep.title}</p>
                  <p className="text-xs text-slate-500">
                    {rep.reportType} · {rep.reportDate || 'No date'} · {rep.results.length} tests
                  </p>
                </button>
                <button
                  onClick={() => setDeleteTarget(rep)}
                  aria-label="Delete report summary"
                  className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Report Summary"
        message={`Remove "${deleteTarget?.title || ''}" from your saved report summaries?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteMedicalReport(deleteTarget.id);
            if (activeSaved?.id === deleteTarget.id) setActiveSaved(null);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
