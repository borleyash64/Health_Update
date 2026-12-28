import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Plus,
  Bell,
  Clock,
  MapPin,
  Phone,
  Edit2,
  Trash2,
  X,
  List,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Info,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useHealthData } from '../context/HealthDataContext';
import { getUserFriendlyError } from '../lib/api';
import { AppointmentRecord, AppointmentStatus, getTodayDateStr } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

const STATUS_STYLE: Record<AppointmentStatus, string> = {
  upcoming: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function AppointmentsManager() {
  const { appointments, addAppointment, updateAppointment, deleteAppointment } = useHealthData();
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppointmentRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [notifMsg, setNotifMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [calCursor, setCalCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const [form, setForm] = useState({
    doctorName: '',
    clinicName: '',
    date: getTodayDateStr(),
    time: '10:00',
    purpose: '',
    notes: '',
    contact: '',
    status: 'upcoming' as AppointmentStatus,
    reminderEnabled: false,
  });

  const resetForm = () => {
    setForm({
      doctorName: '',
      clinicName: '',
      date: getTodayDateStr(),
      time: '10:00',
      purpose: '',
      notes: '',
      contact: '',
      status: 'upcoming',
      reminderEnabled: false,
    });
    setEditingId(null);
    setErrorMsg('');
  };

  const openEdit = (apt: AppointmentRecord) => {
    setForm({
      doctorName: apt.doctorName,
      clinicName: apt.clinicName,
      date: apt.date,
      time: apt.time,
      purpose: apt.purpose,
      notes: apt.notes,
      contact: apt.contact,
      status: apt.status,
      reminderEnabled: apt.reminderEnabled,
    });
    setEditingId(apt.id);
    setShowForm(true);
    setErrorMsg('');
  };

  const handleEnableBrowserReminder = async (checked: boolean) => {
    if (!checked) {
      setForm((f) => ({ ...f, reminderEnabled: false }));
      return;
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const perm =
        Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (perm === 'granted') {
        setForm((f) => ({ ...f, reminderEnabled: true }));
        setNotifMsg('In-app reminder enabled. Note: browser alerts only appear while this app tab remains open and are not guaranteed when the app is closed.');
      } else {
        setForm((f) => ({ ...f, reminderEnabled: false }));
        setNotifMsg('Browser notification permission was denied. In-app banners can still appear only while this tab is open.');
      }
    } else {
      setForm((f) => ({ ...f, reminderEnabled: true }));
      setNotifMsg('Pop-up notifications are unsupported in this browser. Reminders will only show inside the app while this tab is open.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.doctorName.trim() || !form.date) {
      setErrorMsg('Please enter the doctor name and appointment date.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      if (editingId) {
        await updateAppointment(editingId, form);
      } else {
        await addAppointment(form);
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setErrorMsg(getUserFriendlyError(err, 'Could not save this appointment. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    return appointments
      .filter((a) => statusFilter === 'all' || a.status === statusFilter)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }, [appointments, statusFilter]);

  // Calendar grid generation
  const calendarDays = useMemo(() => {
    const firstDay = new Date(calCursor.year, calCursor.month, 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(calCursor.year, calCursor.month + 1, 0).getDate();
    const cells: { day: number | null; dateStr: string }[] = [];
    for (let i = 0; i < startOffset; i += 1) cells.push({ day: null, dateStr: '' });
    for (let d = 1; d <= daysInMonth; d += 1) {
      const m = String(calCursor.month + 1).padStart(2, '0');
      const dayStr = String(d).padStart(2, '0');
      cells.push({ day: d, dateStr: `${calCursor.year}-${m}-${dayStr}` });
    }
    return cells;
  }, [calCursor]);

  const monthLabel = new Date(calCursor.year, calCursor.month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const upcomingCount = appointments.filter((a) => a.status === 'upcoming').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="glass-card rounded-3xl p-6 md:p-8 shadow-lg space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center text-white shadow-md shrink-0">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">Doctor Appointment Manager</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Organize your upcoming visits, reminders, and past appointment history ({upcomingCount} upcoming).
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Appointment
          </button>
        </div>

        <div className="bg-blue-50/70 border border-blue-200/60 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-blue-900">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <p>
            This tracker organizes your personal schedule only — it does <strong>not</strong> automatically book appointments with external hospitals or clinics. Please confirm bookings directly with your provider.
          </p>
        </div>
      </div>

      {notifMsg && (
        <div className="bg-indigo-50 border border-indigo-200 text-indigo-800 rounded-2xl p-3.5 text-xs">{notifMsg}</div>
      )}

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
                {editingId ? 'Edit Appointment' : 'New Appointment'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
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
                <label htmlFor="apt-doc" className="text-xs font-semibold text-slate-700">
                  Doctor Name *
                </label>
                <input
                  id="apt-doc"
                  type="text"
                  required
                  maxLength={140}
                  value={form.doctorName}
                  onChange={(e) => setForm({ ...form, doctorName: e.target.value })}
                  placeholder="e.g., Dr. Meera Deshmukh"
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="apt-clinic" className="text-xs font-semibold text-slate-700">
                  Hospital or Clinic Name
                </label>
                <input
                  id="apt-clinic"
                  type="text"
                  maxLength={180}
                  value={form.clinicName}
                  onChange={(e) => setForm({ ...form, clinicName: e.target.value })}
                  placeholder="e.g., Sahyadri Clinic"
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="apt-date" className="text-xs font-semibold text-slate-700">
                  Date *
                </label>
                <input
                  id="apt-date"
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="apt-time" className="text-xs font-semibold text-slate-700">
                  Time
                </label>
                <input
                  id="apt-time"
                  type="time"
                  value={form.time}
                  onChange={(e) => setForm({ ...form, time: e.target.value })}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="apt-purpose" className="text-xs font-semibold text-slate-700">
                  Purpose
                </label>
                <input
                  id="apt-purpose"
                  type="text"
                  maxLength={240}
                  value={form.purpose}
                  onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                  placeholder="e.g., Follow-up, lab report review"
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="apt-contact" className="text-xs font-semibold text-slate-700">
                  Contact Details
                </label>
                <input
                  id="apt-contact"
                  type="text"
                  maxLength={120}
                  value={form.contact}
                  onChange={(e) => setForm({ ...form, contact: e.target.value })}
                  placeholder="Phone or clinic desk info"
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="apt-status" className="text-xs font-semibold text-slate-700">
                  Status
                </label>
                <select
                  id="apt-status"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as AppointmentStatus })}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.reminderEnabled}
                    onChange={(e) => handleEnableBrowserReminder(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <Bell className="w-4 h-4 text-indigo-500" />
                  Enable in-app reminder (open tab only)
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="apt-notes" className="text-xs font-semibold text-slate-700">
                Notes & Questions to Bring
              </label>
              <textarea
                id="apt-notes"
                rows={3}
                maxLength={1500}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Questions for your doctor, fasting instructions, reports to carry..."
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
                {saving ? 'Saving...' : editingId ? 'Update Appointment' : 'Save Appointment'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['all', 'upcoming', 'completed', 'cancelled'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold capitalize border transition-all cursor-pointer ${
                statusFilter === s
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex bg-white p-1 rounded-xl border border-slate-200 shadow-xs">
          <button
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              viewMode === 'list' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            List
          </button>
          <button
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              viewMode === 'calendar' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Calendar
          </button>
        </div>
      </div>

      {/* View Content */}
      {viewMode === 'list' ? (
        filtered.length === 0 ? (
          <div className="glass-card rounded-3xl p-10 text-center space-y-2">
            <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">No appointments to display</p>
            <p className="text-xs text-slate-500">Use "Add Appointment" to track your upcoming doctor visits.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((apt) => (
              <div key={apt.id} className="glass-card rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border capitalize ${STATUS_STYLE[apt.status]}`}>
                        {apt.status}
                      </span>
                      {apt.reminderEnabled && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600">
                          <Bell className="w-3 h-3" /> Reminder on
                        </span>
                      )}
                    </div>
                    <h4 className="text-base font-bold text-slate-900">{apt.doctorName}</h4>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-indigo-500" /> {apt.date}
                      </span>
                      {apt.time && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-indigo-500" /> {apt.time}
                        </span>
                      )}
                      {apt.clinicName && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-teal-500" /> {apt.clinicName}
                        </span>
                      )}
                      {apt.contact && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-slate-400" /> {apt.contact}
                        </span>
                      )}
                    </div>
                    {apt.purpose && <p className="text-sm text-slate-700 font-medium pt-0.5">{apt.purpose}</p>}
                    {apt.notes && <p className="text-xs text-slate-500 leading-relaxed">{apt.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => openEdit(apt)}
                      aria-label="Edit appointment"
                      className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(apt)}
                      aria-label="Delete appointment"
                      className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="glass-card rounded-3xl p-5 md:p-6 shadow-md space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">{monthLabel}</h3>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() =>
                  setCalCursor((c) => (c.month === 0 ? { year: c.year - 1, month: 11 } : { year: c.year, month: c.month - 1 }))
                }
                aria-label="Previous month"
                className="p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() =>
                  setCalCursor((c) => (c.month === 11 ? { year: c.year + 1, month: 0 } : { year: c.year, month: c.month + 1 }))
                }
                aria-label="Next month"
                className="p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-500">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarDays.map((cell, idx) => {
              const items = cell.dateStr ? filtered.filter((a) => a.date === cell.dateStr) : [];
              const isToday = cell.dateStr === getTodayDateStr();
              return (
                <div
                  key={idx}
                  className={`min-h-[76px] p-1.5 rounded-xl border text-left ${
                    cell.day
                      ? isToday
                        ? 'bg-indigo-50/70 border-indigo-300'
                        : 'bg-white/80 border-slate-100'
                      : 'bg-transparent border-transparent'
                  }`}
                >
                  {cell.day && (
                    <>
                      <span className={`text-[11px] font-bold ${isToday ? 'text-indigo-700' : 'text-slate-600'}`}>
                        {cell.day}
                      </span>
                      <div className="mt-1 space-y-1">
                        {items.map((item) => (
                          <button
                            key={item.id}
                            onClick={() => openEdit(item)}
                            className={`w-full text-left text-[10px] font-semibold px-1.5 py-0.5 rounded truncate border cursor-pointer ${STATUS_STYLE[item.status]}`}
                            title={`${item.doctorName} ${item.time}`}
                          >
                            {item.time ? `${item.time} ` : ''}
                            {item.doctorName}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Appointment"
        message={`Are you sure you want to delete your appointment with ${deleteTarget?.doctorName || ''} on ${deleteTarget?.date || ''}?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            try {
              setErrorMsg('');
              await deleteAppointment(deleteTarget.id);
            } catch (err) {
              setErrorMsg(getUserFriendlyError(err, 'Could not delete this appointment. Please try again.'));
            }
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
