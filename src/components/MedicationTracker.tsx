import React, { useMemo, useState } from 'react';
import { Pill, Plus, Trash2, Check, Clock, Calendar, AlertTriangle, Edit2, Bell, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useHealthData } from '../context/HealthDataContext';
import { getUserFriendlyError } from '../lib/api';
import { getTodayDateStr, MedicationFrequency, MedicationRecord } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'night';

function isSlotLikelyMissed(slot: TimeSlot): boolean {
  const hour = new Date().getHours();
  if (slot === 'morning') return hour >= 12;
  if (slot === 'afternoon') return hour >= 17;
  if (slot === 'evening') return hour >= 21;
  return false;
}

export function MedicationTracker() {
  const {
    medications,
    medicationLogs,
    addMedication,
    updateMedication,
    deleteMedication,
    toggleMedicationDose,
  } = useHealthData();

  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MedicationRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [form, setForm] = useState({
    name: '',
    dosage: '',
    frequency: 'daily' as MedicationFrequency,
    morning: true,
    afternoon: false,
    evening: false,
    night: false,
    notes: '',
    reminderTime: '08:00',
  });

  const todayStr = getTodayDateStr();
  const todayTakenSet = useMemo(() => new Set(medicationLogs[todayStr] || []), [medicationLogs, todayStr]);

  const resetForm = () => {
    setForm({
      name: '',
      dosage: '',
      frequency: 'daily',
      morning: true,
      afternoon: false,
      evening: false,
      night: false,
      notes: '',
      reminderTime: '08:00',
    });
    setEditingId(null);
  };

  const openEdit = (med: MedicationRecord) => {
    setForm({
      name: med.name,
      dosage: med.dosage,
      frequency: med.frequency,
      morning: med.morning,
      afternoon: med.afternoon,
      evening: med.evening,
      night: med.night,
      notes: med.notes || '',
      reminderTime: med.reminderTime || '',
    });
    setEditingId(med.id);
    setShowAddForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.dosage.trim()) {
      setErrorMsg('Please enter both medication name and prescribed amount.');
      return;
    }
    if (!form.morning && !form.afternoon && !form.evening && !form.night) {
      setErrorMsg('Please select at least one time of day.');
      return;
    }

    setErrorMsg('');
    setSaving(true);
    try {
      if (editingId) {
        await updateMedication(editingId, form);
      } else {
        await addMedication(form);
      }
      resetForm();
      setShowAddForm(false);
    } catch (err) {
      setErrorMsg(getUserFriendlyError(err, 'Unable to save this medication right now. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDose = async (key: string) => {
    setErrorMsg('');
    try {
      await toggleMedicationDose(todayStr, key);
    } catch (err) {
      setErrorMsg(getUserFriendlyError(err, 'Could not update medication log. Please try again.'));
    }
  };

  const todayDoses = useMemo(() => {
    const doses: { med: MedicationRecord; time: TimeSlot }[] = [];
    medications.forEach((med) => {
      if (med.morning) doses.push({ med, time: 'morning' });
      if (med.afternoon) doses.push({ med, time: 'afternoon' });
      if (med.evening) doses.push({ med, time: 'evening' });
      if (med.night) doses.push({ med, time: 'night' });
    });
    return doses;
  }, [medications]);

  const completedCount = todayDoses.filter((d) => todayTakenSet.has(`${d.med.id}-${d.time}`)).length;
  const missedCount = todayDoses.filter(
    (d) => !todayTakenSet.has(`${d.med.id}-${d.time}`) && d.med.frequency === 'daily' && isSlotLikelyMissed(d.time)
  ).length;

  const completionPercent = todayDoses.length > 0 ? Math.round((completedCount / todayDoses.length) * 100) : 0;

  // History log days (last 7 days with any entries)
  const historyDays = useMemo(() => {
    return Object.entries(medicationLogs)
      .filter(([, keys]) => keys.length > 0)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 7);
  }, [medicationLogs]);

  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (completionPercent / 100) * circumference;

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="glass-card rounded-3xl p-6 md:p-8 shadow-lg flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center border border-blue-100/50 shrink-0">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Medication Tracker</h2>
            <p className="text-slate-600 text-xs sm:text-sm mt-0.5">
              Schedule medications, track daily adherence, and review missed doses safely.
            </p>
          </div>
        </div>

        {todayDoses.length > 0 && (
          <div className="flex items-center gap-4 bg-slate-50/70 py-3 px-5 rounded-2xl border border-slate-100">
            <div className="relative w-16 h-16 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90">
                <circle cx="32" cy="32" r={radius} className="stroke-slate-200 fill-transparent" strokeWidth="6" />
                <circle
                  cx="32"
                  cy="32"
                  r={radius}
                  className="stroke-blue-600 fill-transparent transition-all duration-500 ease-out"
                  strokeWidth="6"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                />
              </svg>
              <span className="absolute text-xs font-bold text-slate-800">{completionPercent}%</span>
            </div>
            <div>
              <p className="text-sm font-bold text-slate-800">
                {completedCount} of {todayDoses.length} Doses
              </p>
              <p className="text-[11px] text-slate-500">
                {missedCount > 0 ? `${missedCount} overdue today` : 'Today’s adherence'}
              </p>
            </div>
          </div>
        )}

        <button
          onClick={() => {
            resetForm();
            setShowAddForm((s) => !s);
          }}
          className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-sm transition-all shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Medication
        </button>
      </div>

      {/* Missed dose safety notice */}
      <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-900">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Safety Reminder:</strong> If you miss a scheduled dose, <strong>never take a double dose</strong> to make up for it unless explicitly instructed by your doctor or pharmacist. Browser reminders work only while this app tab is open and notification permission is granted.
        </p>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Add / Edit Form */}
      <AnimatePresence>
        {showAddForm && (
          <motion.form
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            onSubmit={handleSubmit}
            className="glass-card rounded-3xl p-6 md:p-8 shadow-lg space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Medication' : 'Add New Medication'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Medication Name *</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  placeholder="e.g., Paracetamol, Vitamin D3"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Prescribed Amount *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="e.g., 1 tablet, 5 ml"
                  value={form.dosage}
                  onChange={(e) => setForm({ ...form, dosage: e.target.value })}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Frequency</label>
                <select
                  value={form.frequency}
                  onChange={(e) => setForm({ ...form, frequency: e.target.value as MedicationFrequency })}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="as_needed">As needed</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Times of Day *</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['morning', 'afternoon', 'evening', 'night'] as const).map((slot) => (
                    <label
                      key={slot}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer text-xs font-semibold capitalize transition-all ${
                        form[slot]
                          ? 'bg-blue-50 border-blue-300 text-blue-700'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={form[slot]}
                        onChange={(e) => setForm({ ...form, [slot]: e.target.checked })}
                        className="sr-only"
                      />
                      <Clock className="w-3.5 h-3.5" />
                      {slot}
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-blue-500" />
                    In-App Reminder Time (while tab is open)
                  </label>
                  <input
                    type="time"
                    value={form.reminderTime}
                    onChange={(e) => setForm({ ...form, reminderTime: e.target.value })}
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Notes (optional)</label>
                  <input
                    type="text"
                    maxLength={500}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="e.g., After breakfast"
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Update Medication' : 'Save Schedule'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Today's Checklist */}
        <div className="lg:col-span-2 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            Today's Checklist
            <span className="text-xs font-normal text-slate-500 bg-slate-100 py-0.5 px-2 rounded-full">{todayStr}</span>
          </h3>

          {todayDoses.length === 0 ? (
            <div className="glass-card rounded-3xl p-10 text-center shadow-sm">
              <Pill className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-700 font-semibold text-sm">No doses scheduled for today</p>
              <p className="text-slate-500 text-xs mt-1">Click "Add Medication" to build your daily checklist.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {todayDoses.map(({ med, time }) => {
                const key = `${med.id}-${time}`;
                const isTaken = todayTakenSet.has(key);
                const overdue = !isTaken && med.frequency === 'daily' && isSlotLikelyMissed(time);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleToggleDose(key)}
                    className={`w-full text-left flex items-center justify-between p-4 bg-white/90 border rounded-2xl shadow-sm hover:shadow-md cursor-pointer transition-all ${
                      isTaken
                        ? 'border-emerald-200 bg-emerald-50/30'
                        : overdue
                          ? 'border-amber-300 bg-amber-50/30'
                          : 'border-slate-100 hover:border-blue-200'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all ${
                          isTaken
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                        }`}
                      >
                        <Check className={`w-5 h-5 ${isTaken ? 'opacity-100' : 'opacity-0'}`} />
                      </div>
                      <div>
                        <p className={`font-semibold text-sm ${isTaken ? 'text-slate-500 line-through' : 'text-slate-800'}`}>
                          {med.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {med.dosage}
                          {med.notes ? ` · ${med.notes}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full uppercase border ${
                          isTaken
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : overdue
                              ? 'bg-amber-100 text-amber-800 border-amber-300'
                              : 'bg-blue-50 text-blue-700 border-blue-100'
                        }`}
                      >
                        {time}
                      </span>
                      {overdue && <span className="text-[10px] font-semibold text-amber-700">Missed / Pending</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Adherence History */}
          {historyDays.length > 0 && (
            <div className="glass-card rounded-3xl p-5 shadow-sm space-y-3 mt-6">
              <h4 className="text-sm font-bold text-slate-900">Recent Adherence History</h4>
              <div className="space-y-2">
                {historyDays.map(([date, keys]) => (
                  <div key={date} className="flex items-center justify-between text-xs bg-white/80 border border-slate-100 rounded-xl px-4 py-2.5">
                    <span className="font-semibold text-slate-700">{date}</span>
                    <span className="text-emerald-700 font-semibold">{keys.length} dose{keys.length === 1 ? '' : 's'} logged</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Active Med List */}
        <div className="space-y-4">
          <h3 className="text-base font-bold text-slate-900">Manage Medications</h3>
          {medications.length === 0 ? (
            <div className="glass-card rounded-3xl p-6 text-center text-slate-500 text-xs">
              Your saved medications will appear here.
            </div>
          ) : (
            <div className="space-y-3">
              {medications.map((med) => (
                <div key={med.id} className="glass-card rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 bg-blue-50 rounded-lg flex items-center justify-center text-blue-600 shrink-0">
                        <Pill className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-slate-900 truncate">{med.name}</p>
                        <p className="text-[11px] text-slate-500 capitalize">
                          {med.dosage} · {med.frequency.replace('_', ' ')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openEdit(med)}
                        aria-label="Edit medication"
                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(med)}
                        aria-label="Delete medication"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['morning', 'afternoon', 'evening', 'night'] as const)
                      .filter((s) => med[s])
                      .map((s) => (
                        <span key={s} className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 capitalize">
                          {s}
                        </span>
                      ))}
                    {med.reminderTime && (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-700 inline-flex items-center gap-1">
                        <Bell className="w-2.5 h-2.5" />
                        {med.reminderTime}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Medication"
        message={`Remove "${deleteTarget?.name || ''}" from your schedule?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            try {
              setErrorMsg('');
              await deleteMedication(deleteTarget.id);
            } catch (err) {
              setErrorMsg(getUserFriendlyError(err, 'Could not delete this medication. Please try again.'));
            }
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
