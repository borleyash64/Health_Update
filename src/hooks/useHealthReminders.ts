import { useEffect, useState } from 'react';
import { AppointmentRecord, MedicationRecord, getTodayDateStr } from '../types';

export interface ActiveReminder {
  id: string;
  kind: 'appointment' | 'medication';
  title: string;
  detail: string;
}

const FIRED_STORAGE_KEY = 'hu2_fired_reminders_v1';

function readFiredIds(): Set<string> {
  try {
    const raw = sessionStorage.getItem(FIRED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveFiredIds(ids: Set<string>) {
  try {
    sessionStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-100)));
  } catch {
    // ignore storage quota errors
  }
}

function getCurrentHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function trySendBrowserNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body });
  } catch {
    // Some browsers disallow Notification constructor outside a service worker.
  }
}

/**
 * Lightweight, permission-respecting IN-APP reminder checker.
 *
 * IMPORTANT: Browser timers run ONLY while this tab stays open. These are NOT
 * guaranteed background/push medication or appointment notifications.
 */
export function useHealthReminders(
  appointments: AppointmentRecord[],
  medications: MedicationRecord[],
  medicationLogs: Record<string, string[]>,
  enabled: boolean
) {
  const [activeReminder, setActiveReminder] = useState<ActiveReminder | null>(null);

  useEffect(() => {
    if (!enabled) {
      setActiveReminder(null);
      return;
    }

    const checkReminders = () => {
      const todayStr = getTodayDateStr();
      const nowHHMM = getCurrentHHMM();
      const fired = readFiredIds();
      let changed = false;

      // 1. Check upcoming appointments scheduled for today at the current minute (or overdue today within 15 min)
      for (const apt of appointments) {
        if (apt.status !== 'upcoming' || !apt.reminderEnabled) continue;
        if (apt.date !== todayStr || !apt.time) continue;
        if (apt.time !== nowHHMM) continue;

        const key = `apt:${apt.id}:${todayStr}:${apt.time}`;
        if (fired.has(key)) continue;

        fired.add(key);
        changed = true;
        const title = `Appointment Reminder: ${apt.doctorName}`;
        const detail = `${apt.time}${apt.clinicName ? ` · ${apt.clinicName}` : ''}`;
        trySendBrowserNotification(title, detail);
        setActiveReminder({ id: key, kind: 'appointment', title, detail });
      }

      // 2. Check daily medications with a configured reminderTime
      const takenToday = new Set(medicationLogs[todayStr] || []);
      for (const med of medications) {
        if (med.frequency !== 'daily' || !med.reminderTime) continue;
        if (med.reminderTime !== nowHHMM) continue;

        const allSlots = (['morning', 'afternoon', 'evening', 'night'] as const).filter((s) => med[s]);
        const anyUntaken = allSlots.some((s) => !takenToday.has(`${med.id}-${s}`));
        if (!anyUntaken) continue;

        const key = `med:${med.id}:${todayStr}:${med.reminderTime}`;
        if (fired.has(key)) continue;

        fired.add(key);
        changed = true;
        const title = `Medication Reminder: ${med.name}`;
        const detail = `${med.dosage} · Scheduled at ${med.reminderTime}`;
        trySendBrowserNotification(title, detail);
        setActiveReminder({ id: key, kind: 'medication', title, detail });
      }

      if (changed) {
        saveFiredIds(fired);
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 30_000);
    return () => window.clearInterval(timer);
  }, [appointments, medications, medicationLogs, enabled]);

  return {
    activeReminder,
    dismissReminder: () => setActiveReminder(null),
  };
}
