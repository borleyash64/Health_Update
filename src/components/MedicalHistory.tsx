import React, { useMemo, useState } from 'react';
import {
  History,
  Plus,
  Search,
  Edit2,
  Trash2,
  FileText,
  X,
  ArrowUpDown,
  Stethoscope,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useHealthData } from '../context/HealthDataContext';
import { HistoryCategory, MedicalHistoryRecord, getTodayDateStr } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

const CATEGORY_OPTIONS: { value: HistoryCategory; label: string; badge: string }[] = [
  { value: 'illness', label: 'Previous Illness', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'condition', label: 'Medical Condition', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { value: 'surgery', label: 'Surgery', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
  { value: 'hospital_visit', label: 'Hospital Visit', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'allergy', label: 'Allergy', badge: 'bg-orange-50 text-orange-700 border-orange-200' },
  { value: 'report', label: 'Medical Report', badge: 'bg-violet-50 text-violet-700 border-violet-200' },
  { value: 'vaccination', label: 'Vaccination', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'event', label: 'Important Health Event', badge: 'bg-teal-50 text-teal-700 border-teal-200' },
];

export function MedicalHistory() {
  const { medicalHistory, medicalReports, addHistoryRecord, updateHistoryRecord, deleteHistoryRecord } = useHealthData();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | HistoryCategory>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MedicalHistoryRecord | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<MedicalHistoryRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [form, setForm] = useState({
    title: '',
    category: 'hospital_visit' as HistoryCategory,
    date: getTodayDateStr(),
    provider: '',
    notes: '',
    linkedReportId: '',
  });

  const resetForm = () => {
    setForm({
      title: '',
      category: 'hospital_visit',
      date: getTodayDateStr(),
      provider: '',
      notes: '',
      linkedReportId: '',
    });
    setEditingId(null);
    setErrorMsg('');
  };

  const openAdd = () => {
    resetForm();
    setShowForm(true);
  };

  const openEdit = (rec: MedicalHistoryRecord) => {
    setForm({
      title: rec.title,
      category: rec.category,
      date: rec.date,
      provider: rec.provider,
      notes: rec.notes,
      linkedReportId: rec.linkedReportId || '',
    });
    setEditingId(rec.id);
    setShowForm(true);
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setErrorMsg('Please enter a record title.');
      return;
    }
    if (!form.date) {
      setErrorMsg('Please choose a date for this record.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      if (editingId) {
        await updateHistoryRecord(editingId, form);
      } else {
        await addHistoryRecord(form);
      }
      resetForm();
      setShowForm(false);
    } catch {
      setErrorMsg('Unable to save this record. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medicalHistory
      .filter((r) => categoryFilter === 'all' || r.category === categoryFilter)
      .filter(
        (r) =>
          !q ||
          r.title.toLowerCase().includes(q) ||
          r.provider.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q)
      )
      .sort((a, b) => (sortOrder === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  }, [medicalHistory, search, categoryFilter, sortOrder]);

  const getCategoryMeta = (cat: HistoryCategory) =>
    CATEGORY_OPTIONS.find((c) => c.value === cat) || CATEGORY_OPTIONS[0];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="glass-card rounded-3xl p-6 md:p-8 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-white shadow-md shrink-0">
            <History className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Medical History</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              A chronological timeline of your illnesses, surgeries, vaccinations, visits, and linked reports.
            </p>
          </div>
        </div>
        <button
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Record
        </button>
      </div>

      {/* Add / Edit Form */}
      <AnimatePresence>
        {showForm && (
          <motion.form
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            onSubmit={handleSubmit}
            className="glass-card rounded-3xl p-6 md:p-8 shadow-lg space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Medical History Record' : 'New Medical History Record'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close form"
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">{errorMsg}</p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="hist-title" className="text-xs font-semibold text-slate-700">
                  Title *
                </label>
                <input
                  id="hist-title"
                  type="text"
                  required
                  maxLength={160}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., Annual Checkup, Tetanus Booster"
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="hist-category" className="text-xs font-semibold text-slate-700">
                  Category *
                </label>
                <select
                  id="hist-category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as HistoryCategory })}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="hist-date" className="text-xs font-semibold text-slate-700">
                  Date *
                </label>
                <input
                  id="hist-date"
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="hist-provider" className="text-xs font-semibold text-slate-700">
                  Doctor / Hospital (optional)
                </label>
                <input
                  id="hist-provider"
                  type="text"
                  maxLength={160}
                  value={form.provider}
                  onChange={(e) => setForm({ ...form, provider: e.target.value })}
                  placeholder="e.g., Dr. Sharma / City Hospital"
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {medicalReports.length > 0 && (
              <div className="space-y-1.5">
                <label htmlFor="hist-report" className="text-xs font-semibold text-slate-700">
                  Link Saved Medical Report (optional)
                </label>
                <select
                  id="hist-report"
                  value={form.linkedReportId}
                  onChange={(e) => setForm({ ...form, linkedReportId: e.target.value })}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">None</option>
                  {medicalReports.map((rep) => (
                    <option key={rep.id} value={rep.id}>
                      {rep.title} ({rep.reportDate || rep.reportType})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="hist-notes" className="text-xs font-semibold text-slate-700">
                Notes
              </label>
              <textarea
                id="hist-notes"
                rows={3}
                maxLength={2000}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Key outcomes, follow-up instructions, symptoms, or observations..."
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Update Record' : 'Save Record'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Filters & Search */}
      <div className="glass-card rounded-2xl p-4 shadow-sm flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search records by title, doctor, or notes..."
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | HistoryCategory)}
          aria-label="Filter by category"
          className="px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">All Categories</option>
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          onClick={() => setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-sm font-medium text-slate-700 cursor-pointer shrink-0"
        >
          <ArrowUpDown className="w-4 h-4" />
          {sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
        </button>
      </div>

      {/* Timeline List */}
      {filtered.length === 0 ? (
        <div className="glass-card rounded-3xl p-10 text-center space-y-3">
          <Stethoscope className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">No medical history records found</p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Add illnesses, surgeries, hospital visits, vaccinations, or link your saved report summaries to build a clear personal timeline.
          </p>
        </div>
      ) : (
        <div className="relative space-y-4 pl-6 before:content-[''] before:absolute before:left-2 before:top-4 before:bottom-4 before:w-0.5 before:bg-indigo-100">
          {filtered.map((rec) => {
            const meta = getCategoryMeta(rec.category);
            const linkedRep = medicalReports.find((r) => r.id === rec.linkedReportId);
            return (
              <div key={rec.id} className="relative">
                <span className="absolute -left-[21px] top-6 w-3 h-3 rounded-full bg-indigo-500 ring-4 ring-white" />
                <div className="glass-card rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${meta.badge}`}>
                          {meta.label}
                        </span>
                        <span className="text-xs font-semibold text-slate-500">{rec.date}</span>
                      </div>
                      <h4 className="text-base font-bold text-slate-900">{rec.title}</h4>
                      {rec.provider && <p className="text-xs text-slate-600">{rec.provider}</p>}
                      {rec.notes && (
                        <p className="text-sm text-slate-600 leading-relaxed line-clamp-2 pt-0.5">{rec.notes}</p>
                      )}
                      {linkedRep && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-lg mt-1">
                          <FileText className="w-3.5 h-3.5" />
                          Linked report: {linkedRep.title}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => setSelectedRecord(rec)}
                        className="px-3 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                      >
                        Details
                      </button>
                      <button
                        onClick={() => openEdit(rec)}
                        aria-label="Edit record"
                        className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(rec)}
                        aria-label="Delete record"
                        className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      <AnimatePresence>
        {selectedRecord && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${getCategoryMeta(selectedRecord.category).badge}`}>
                    {getCategoryMeta(selectedRecord.category).label}
                  </span>
                  <h3 className="text-lg font-bold text-slate-900 mt-2">{selectedRecord.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{selectedRecord.date}</p>
                </div>
                <button
                  onClick={() => setSelectedRecord(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {selectedRecord.provider && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">Provider / Facility</p>
                  <p className="text-sm text-slate-800">{selectedRecord.provider}</p>
                </div>
              )}
              <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase">Notes</p>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {selectedRecord.notes || 'No notes recorded.'}
                </p>
              </div>
              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setSelectedRecord(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-xl cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Medical History Record"
        message={`Are you sure you want to permanently delete "${deleteTarget?.title || ''}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteHistoryRecord(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
