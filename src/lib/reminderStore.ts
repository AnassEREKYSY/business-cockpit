import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { AppData } from '../types';
import { isoDate } from './format';
import { notices, type Notice, type ReminderRow, type ReminderState } from './reminders';
import { supabase } from './supabase';

/*
 * What happened to each reminder (read, done, emailed), kept in the `reminders` table so the app and
 * the daily email agree, or in this browser when Cockpit runs without Supabase.
 * Separate from the main data sync on purpose: it is small, append-mostly, and the server writes to it too.
 */

const LOCAL_KEY = 'cockpit-reminders';
let state: ReminderState = new Map();
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  state = new Map(state); // new identity so React sees the change
  listeners.forEach((f) => f());
};

function readLocal(): ReminderState {
  try {
    const rows = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]') as ReminderRow[];
    return new Map(rows.filter((r) => r && typeof r.key === 'string').map((r) => [r.key, r]));
  } catch {
    return new Map();
  }
}
function writeLocal() {
  try {
    // Keep the newest 2 000 rows: old sendings are of no use.
    localStorage.setItem(LOCAL_KEY, JSON.stringify([...state.values()].slice(-2000)));
  } catch {
    /* storage full or private mode: lasts for this visit */
  }
}

function load(): Promise<void> {
  if (loading) return loading;
  loading = (async () => {
    if (!supabase) {
      state = readLocal();
    } else {
      const { data, error } = await supabase.from('reminders').select('key, read_at, done_at, emailed_at').order('created_at', { ascending: false }).limit(5000);
      if (!error && data) state = new Map((data as ReminderRow[]).map((r) => [r.key, r]));
    }
    loaded = true;
    emit();
  })();
  return loading;
}

async function patch(keys: string[], fields: Partial<Omit<ReminderRow, 'key'>>) {
  if (!keys.length) return;
  for (const key of keys) state.set(key, { ...(state.get(key) ?? { key }), ...fields, key });
  emit();
  if (!supabase) return writeLocal();
  const { error } = await supabase.from('reminders').upsert(keys.map((key) => ({ key, ...fields })), { onConflict: 'user_id,key' });
  if (error) console.warn('Could not save reminder state:', error.message);
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
const snapshot = () => state;

export const markRead = (fireKeys: string[]) => patch(fireKeys.filter((k) => !state.get(k)?.read_at), { read_at: new Date().toISOString() });
export const markDone = (key: string, done = true) => patch([key], { done_at: done ? new Date().toISOString() : null });

/** Active reminders for the data, with their read state; re-renders when either changes. */
export function useReminders(data: AppData | null): { list: Notice[]; unread: number; ready: boolean } {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void load();
    // Another device may have read or done some: refresh when the tab comes back.
    const onFocus = () => {
      if (document.visibilityState !== 'visible') return;
      loading = null;
      void load();
    };
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, []);
  const today = isoDate();
  const list = useMemo(() => (data ? notices(data, today, s) : []), [data, s, today]);
  return { list, unread: list.filter((n) => !n.read).length, ready: loaded };
}

export const reminderState = () => state;
