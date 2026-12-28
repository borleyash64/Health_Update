import React, { useMemo, useState } from 'react';
import { Moon, Plus, Edit2, Trash2, Clock, Sparkles, Info, X } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { useHealthData } from '../context/HealthDataContext';
import { getUserFriendlyError } from '../lib/api';
import { formatDuration, getTodayDateStr, SleepQuality, SleepRecord } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

function calcSleepMinutes(sleepTime: string, wakeTime: string): number {
  const [sh, sm] = sleepTime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  if (!Number.isFinite(sh) || !Number.isFinite(sm) || !Number.isFinite(wh) || !Number.isFinite(wm)) return 0;
  let start = sh * 60 + sm;
  let end = wh * 60 + wm;
  if (end <= start) end += 24 * 60;
  return Math.min(1440, end - start);
}

const QUALITY_META: Record<SleepQuality, { label: string; className: string }> = {
  poor: { label: 'Poor', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  fair: { label: 'Fair', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  good: { label: 'Good', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  excellent: { label: 'Excellent', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

const HYGIENE_TIPS = [
  'Keep a consistent bedtime and wake-up schedule, even on weekends.',
  'Dim bright screens at least 45–60 minutes before going to sleep.',
  'Avoid heavy meals, caffeine, or nicotine close to bedtime.',
  'Keep your bedroom cool, quiet, and comfortably dark.',
];

export function SleepTracker() {
  const { sleepRecords, addSleepRecord, updateSleepRecord, deleteSleepRecord } = useHealthData();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SleepRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [form, setForm] = useState({
    date: getTodayDateStr(),
    sleepTime: '22:30',
    wakeTime: '06:30',
    quality: 'good' as SleepQuality,
    notes: '',
  });

  const computedMinutes = calcSleepMinutes(form.sleepTime, form.wakeTime);

  const openEdit = (rec: SleepRecord) => {
    setForm({
      date: rec.date,
      sleepTime: rec.sleepTime,
      wakeTime: rec.wakeTime,
      quality: rec.quality,
      notes: rec.notes || '',
    });
    setEditingId(rec.id);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSaving(true);
    try {
      const payload = {
        date: form.date,
        sleepTime: form.sleepTime,
        wakeTime: form.wakeTime,
        durationMinutes: computedMinutes,
        quality: form.quality,
        notes: form.notes,
      };
      if (editingId) {
        await updateSleepRecord(editingId, payload);
      } else {
        await addSleepRecord(payload);
      }
      setEditingId(null);
      setForm({ date: getTodayDateStr(), sleepTime: '22:30', wakeTime: '06:30', quality: 'good', notes: '' });
      setShowForm(false);
    } catch (err) {
      setErrorMsg(getUserFriendlyError(err, 'Could not save your sleep record. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const last7Records = useMemo(() => sleepRecords.slice(0, 7).reverse(), [sleepRecords]);
  const chartData = useMemo(
    () =>
      last7Records.map((r) => ({
        date: r.date.slice(5),
        hours: Number((r.durationMinutes / 60).toFixed(1)),
      })),
    [last7Records]
  );

  const avgMinutes = useMemo(() => {
    if (last7Records.length === 0) return 0;
    return Math.round(last7Records.reduce((acc, r) => acc + r.durationMinutes, 0) / last7Records.length);
  }, [last7Records]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="glass-card rounded-3xl p-6 md:p-8 shadow-lg space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white shadow-md shrink-0">
              <Moon className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">Sleep Tracker</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Log your nightly rest manually to review consistency, duration, and sleep quality over time.
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              setEditingId(null);
              setForm({ date: getTodayDateStr(), sleepTime: '22:30', wakeTime: '06:30', quality: 'good', notes: '' });
              setShowForm(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            Log Sleep
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-3 flex items-center gap-2.5 text-xs text-slate-600">
          <Info className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Sleep durations are entered manually by you — this app does not measure sleep automatically without a connected wearable or sensor.</span>
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* Add/Edit Form */}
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
              <h3 className="text-base font-bold text-slate-900">{editingId ? 'Edit Sleep Log' : 'Log Sleep Record'}</h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="slp-date" className="text-xs font-semibold text-slate-700">
                  Wake-up Date
                </label>
                <input
                  id="slp-date"
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="slp-start" className="text-xs font-semibold text-slate-700">
                  Sleep Time
                </label>
                <input
                  id="slp-start"
                  type="time"
                  required
                  value={form.sleepTime}
                  onChange={(e) => setForm({ ...form, sleepTime: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="slp-end" className="text-xs font-semibold text-slate-700">
                  Wake-up Time
                </label>
                <input
                  id="slp-end"
                  type="time"
                  required
                  value={form.wakeTime}
                  onChange={(e) => setForm({ ...form, wakeTime: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="slp-quality" className="text-xs font-semibold text-slate-700">
                  Sleep Quality
                </label>
                <select
                  id="slp-quality"
                  value={form.quality}
                  onChange={(e) => setForm({ ...form, quality: e.target.value as SleepQuality })}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                >
                  <option value="excellent">Excellent</option>
                  <option value="good">Good</option>
                  <option value="fair">Fair</option>
                  <option value="poor">Poor</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-xl px-4 py-2.5 w-fit">
              <Clock className="w-4 h-4" />
              Total duration: {formatDuration(computedMinutes)}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="slp-notes" className="text-xs font-semibold text-slate-700">
                Daily Notes (optional)
              </label>
              <textarea
                id="slp-notes"
                rows={2}
                maxLength={1000}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Woke up refreshed, late caffeine, screen time, etc."
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
              />
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Update Sleep Log' : 'Save Sleep Log'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Summary + Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-card rounded-3xl p-6 shadow-md space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Recent Summary</h3>
          <div className="space-y-3">
            <div className="bg-indigo-50/70 border border-indigo-100 rounded-2xl p-4">
              <p className="text-xs font-medium text-indigo-700">Average Sleep Duration</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1">
                {last7Records.length > 0 ? formatDuration(avgMinutes) : '—'}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {last7Records.length > 0 ? `Based on last ${last7Records.length} logged night${last7Records.length === 1 ? '' : 's'}` : 'No records yet'}
              </p>
            </div>
            <div className="bg-slate-50/80 border border-slate-100 rounded-2xl p-4 space-y-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                Sleep Hygiene Tips
              </h4>
              <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                {HYGIENE_TIPS.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 glass-card rounded-3xl p-6 shadow-md space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Sleep Duration History (Hours)</h3>
          {chartData.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 12]} tick={{ fontSize: 11 }} width={30} />
                  <Tooltip />
                  <Bar dataKey="hours" name="Hours Slept" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-52 flex flex-col items-center justify-center bg-slate-50/70 rounded-2xl border border-slate-100 text-center p-6 space-y-2">
              <Moon className="w-9 h-9 text-slate-300" />
              <p className="text-xs font-medium text-slate-600">Log your first night of sleep to see trends here.</p>
            </div>
          )}
        </div>
      </div>

      {/* History List */}
      <div className="glass-card rounded-3xl p-6 md:p-8 shadow-md space-y-4">
        <h3 className="text-base font-bold text-slate-900">Sleep History</h3>
        {sleepRecords.length === 0 ? (
          <p className="text-xs text-slate-500">No sleep records logged yet.</p>
        ) : (
          <div className="space-y-3">
            {sleepRecords.map((rec) => {
              const qMeta = QUALITY_META[rec.quality] || QUALITY_META.good;
              return (
                <div
                  key={rec.id}
                  className="bg-white/80 border border-slate-100 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{rec.date}</span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${qMeta.className}`}>
                        {qMeta.label}
                      </span>
                      <span className="text-xs font-semibold text-indigo-600">{formatDuration(rec.durationMinutes)}</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {rec.sleepTime} → {rec.wakeTime}
                      {rec.notes ? ` · ${rec.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => openEdit(rec)}
                      aria-label="Edit sleep record"
                      className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(rec)}
                      aria-label="Delete sleep record"
                      className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Sleep Record"
        message={`Remove the sleep log for ${deleteTarget?.date || ''}?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            try {
              setErrorMsg('');
              await deleteSleepRecord(deleteTarget.id);
            } catch (err) {
              setErrorMsg(getUserFriendlyError(err, 'Could not delete this sleep record. Please try again.'));
            }
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
