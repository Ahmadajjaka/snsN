import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageCircle,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { FieldPresetsMap } from '../../shared/presets';
import { apiFetch } from '../lib/api';
import { APPT_STATUS_META, tr } from '../lib/i18n';
import { buildAppointmentReminderText, buildWhatsAppUrl } from '../lib/whatsapp';
import type { Appointment, AppointmentStatus, Lang, Patient, VisitClassification } from '../types';
import { PatientSearchPicker } from './PatientSearchPicker';
import PresetChips from './PresetChips';

const STATUSES: AppointmentStatus[] = [
  'Scheduled',
  'Confirmed',
  'Arrived',
  'In Treatment',
  'Completed',
  'Cancelled',
  'No Show',
];

const TIME_SLOTS: string[] = Array.from({ length: 24 }).map((_, i) => {
  const totalMin = 8 * 60 + 30 + i * 30; // 08:30 -> 20:00
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${hh}:${mm}`;
});

interface QueuedSlot {
  id: string;
  time: string;
  durationMin: number;
  treatmentType: string;
  notes: string;
}

interface AppointmentsViewProps {
  lang: Lang;
  patients: Patient[];
  presets?: FieldPresetsMap;
  onOpenPatient: (id: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function rangesOverlap(aStart: number, aDur: number, bStart: number, bDur: number): boolean {
  return aStart < bStart + bDur && bStart < aStart + aDur;
}

export function AppointmentsView({ lang, patients, presets, onOpenPatient, onNotify }: AppointmentsViewProps) {
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('week');
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [allAppointments, setAllAppointments] = useState<Appointment[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [saving, setSaving] = useState(false);

  // Interactive modal calendar month
  const [pickerMonth, setPickerMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [customTime, setCustomTime] = useState('10:00');
  const [slotQueue, setSlotQueue] = useState<QueuedSlot[]>([]);
  const [visitClass, setVisitClass] = useState<VisitClassification | null>(null);

  const [form, setForm] = useState({
    patientId: patients[0]?.id || '',
    treatmentType: 'فحص وتشخيص شامل',
    date: toDateStr(new Date()),
    time: '10:00',
    durationMin: 30,
    status: 'Scheduled' as AppointmentStatus,
    room: 'غرفة 1',
    notes: '',
  });

  const dateWindow = useMemo(() => {
    const startCandidates: Date[] = [
      new Date(pickerMonth.getFullYear(), pickerMonth.getMonth(), 1),
    ];
    const endCandidates: Date[] = [
      new Date(pickerMonth.getFullYear(), pickerMonth.getMonth() + 1, 0),
    ];
    if (viewMode === 'day') {
      startCandidates.push(new Date(anchorDate));
      endCandidates.push(new Date(anchorDate));
    } else if (viewMode === 'week') {
      const s = new Date(anchorDate);
      s.setDate(s.getDate() - 2);
      const e = new Date(anchorDate);
      e.setDate(e.getDate() + 8);
      startCandidates.push(s);
      endCandidates.push(e);
    } else {
      startCandidates.push(new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1));
      endCandidates.push(new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0));
    }
    const minDate = new Date(Math.min(...startCandidates.map((d) => d.getTime())));
    const maxDate = new Date(Math.max(...endCandidates.map((d) => d.getTime())));
    minDate.setDate(minDate.getDate() - 7);
    maxDate.setDate(maxDate.getDate() + 7);
    return { from: toDateStr(minDate), to: toDateStr(maxDate) };
  }, [viewMode, anchorDate, pickerMonth]);

  const load = async () => {
    try {
      const qsBase = `from=${encodeURIComponent(dateWindow.from)}&to=${encodeURIComponent(dateWindow.to)}&limit=500`;
      const [filteredRes, fullRes] = await Promise.all([
        apiFetch<{ appointments: Appointment[]; total?: number }>(
          `/api/appointments?status=${encodeURIComponent(statusFilter)}&${qsBase}`,
        ),
        apiFetch<{ appointments: Appointment[]; total?: number }>(`/api/appointments?status=all&${qsBase}`),
      ]);
      setAppointments(filteredRes.appointments);
      setAllAppointments(fullRes.appointments);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter, dateWindow.from, dateWindow.to]);

  useEffect(() => {
    if (!modalOpen || !form.patientId) {
      setVisitClass(null);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({ date: form.date });
    if (editing) qs.set('excludeApptId', editing.id);
    apiFetch<VisitClassification>(`/api/patients/${form.patientId}/visit-classification?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setVisitClass(res);
      })
      .catch(() => {
        if (!cancelled) setVisitClass(null);
      });
    return () => {
      cancelled = true;
    };
  }, [modalOpen, form.patientId, form.date, editing?.id]);

  const anchorStr = toDateStr(anchorDate);

  const visibleDays = useMemo(() => {
    if (viewMode === 'day') return [anchorDate];
    if (viewMode === 'week') {
      const start = new Date(anchorDate);
      start.setDate(start.getDate() - 1);
      return Array.from({ length: 7 }).map((_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const count = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0).getDate();
    return Array.from({ length: count }).map((_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1));
  }, [viewMode, anchorDate]);

  // Day counts across ALL non-cancelled appointments for the interactive modal calendar
  const dayCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of allAppointments) {
      if (a.status === 'Cancelled' || a.status === 'No Show') continue;
      if (editing && a.id === editing.id) continue;
      const ds = a.start_datetime.slice(0, 10);
      map[ds] = (map[ds] || 0) + 1;
    }
    return map;
  }, [allAppointments, editing]);

  const selectedDayAppointments = useMemo(() => {
    return allAppointments
      .filter(
        (a) =>
          a.start_datetime.slice(0, 10) === form.date &&
          a.status !== 'Cancelled' &&
          (!editing || a.id !== editing.id),
      )
      .sort((a, b) => a.start_datetime.localeCompare(b.start_datetime));
  }, [allAppointments, form.date, editing]);

  // Interactive month calendar grid cells (leading nulls + days)
  const pickerCells = useMemo(() => {
    const year = pickerMonth.getFullYear();
    const month = pickerMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Week starts Saturday in Arabic, Monday in English
    const rawDow = firstDay.getDay(); // 0=Sun..6=Sat
    const leadingBlanks = lang === 'ar' ? (rawDow + 1) % 7 : (rawDow + 6) % 7;
    const cells: Array<Date | null> = Array.from({ length: leadingBlanks }).map(() => null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(new Date(year, month, day));
    }
    return cells;
  }, [pickerMonth, lang]);

  const weekdayLabels = useMemo(
    () =>
      lang === 'ar'
        ? ['سبت', 'أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع']
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    [lang],
  );

  const shift = (dir: number) => {
    const d = new Date(anchorDate);
    if (viewMode === 'day') d.setDate(d.getDate() + dir);
    else if (viewMode === 'week') d.setDate(d.getDate() + dir * 7);
    else d.setMonth(d.getMonth() + dir);
    setAnchorDate(d);
  };

  const openCreate = (presetDate?: string) => {
    const dateStr = presetDate || anchorStr;
    const [yy, mm] = dateStr.split('-').map(Number);
    setEditing(null);
    setForm({
      patientId: patients[0]?.id || '',
      treatmentType: presets?.treatment_types?.[0] || 'فحص وتشخيص شامل',
      date: dateStr,
      time: '10:00',
      durationMin: 30,
      status: 'Scheduled',
      room: presets?.rooms?.[0] || 'غرفة 1',
      notes: '',
    });
    setPickerMonth(new Date(yy || new Date().getFullYear(), (mm || 1) - 1, 1));
    setSlotQueue([]);
    setCustomTime('10:00');
    setModalOpen(true);
  };

  const openEdit = (a: Appointment) => {
    const dateStr = a.start_datetime.slice(0, 10);
    const [yy, mm] = dateStr.split('-').map(Number);
    setEditing(a);
    setForm({
      patientId: a.patient_id,
      treatmentType: a.treatment_type,
      date: dateStr,
      time: a.start_datetime.slice(11, 16),
      durationMin: a.duration_min,
      status: a.status,
      room: a.room,
      notes: a.notes,
    });
    setPickerMonth(new Date(yy || new Date().getFullYear(), (mm || 1) - 1, 1));
    setSlotQueue([]);
    setCustomTime(a.start_datetime.slice(11, 16));
    setModalOpen(true);
  };

  const isSlotOccupied = (slotTime: string, dur: number, roomName: string): Appointment | undefined => {
    const sMin = timeToMinutes(slotTime);
    return selectedDayAppointments.find((a) => {
      if (a.room !== roomName) return false;
      const aMin = timeToMinutes(a.start_datetime.slice(11, 16));
      return rangesOverlap(sMin, dur, aMin, a.duration_min);
    });
  };

  const queueOverlapWarnings = useMemo(() => {
    const warnings: string[] = [];
    if (editing) {
      const conflict = isSlotOccupied(form.time, Number(form.durationMin), form.room);
      if (conflict) {
        warnings.push(
          tr(
            lang,
            `الوقت ${form.time} يتداخل مع موعد ${conflict.patient_name} (${conflict.start_datetime.slice(11, 16)}) في ${form.room}.`,
            `${form.time} overlaps with ${conflict.patient_name} (${conflict.start_datetime.slice(11, 16)}) in ${form.room}.`,
          ),
        );
      }
      return warnings;
    }

    for (let i = 0; i < slotQueue.length; i += 1) {
      const s = slotQueue[i];
      const existing = isSlotOccupied(s.time, s.durationMin, form.room);
      if (existing) {
        warnings.push(
          tr(
            lang,
            `الوقت ${s.time} يتداخل مع موعد قائم للمريض ${existing.patient_name} (${existing.start_datetime.slice(11, 16)}) في ${form.room}.`,
            `${s.time} overlaps with ${existing.patient_name} (${existing.start_datetime.slice(11, 16)}) in ${form.room}.`,
          ),
        );
      }
      for (let j = i + 1; j < slotQueue.length; j += 1) {
        const other = slotQueue[j];
        if (rangesOverlap(timeToMinutes(s.time), s.durationMin, timeToMinutes(other.time), other.durationMin)) {
          warnings.push(
            tr(
              lang,
              `تداخل بين الوقتين المختارين: ${s.time} و ${other.time}.`,
              `Overlap between selected times: ${s.time} and ${other.time}.`,
            ),
          );
        }
      }
    }
    return warnings;
  }, [slotQueue, form.room, form.time, form.durationMin, selectedDayAppointments, editing, lang]);

  const toggleOrSelectTimeSlot = (slotTime: string) => {
    if (editing) {
      setForm((f) => ({ ...f, time: slotTime }));
      setCustomTime(slotTime);
      return;
    }
    setSlotQueue((prev) => {
      const exists = prev.find((q) => q.time === slotTime);
      if (exists) return prev.filter((q) => q.time !== slotTime);
      return [
        ...prev,
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          time: slotTime,
          durationMin: Number(form.durationMin) || 30,
          treatmentType: form.treatmentType,
          notes: '',
        },
      ].sort((a, b) => a.time.localeCompare(b.time));
    });
  };

  const addCustomTimeToQueue = () => {
    if (!/^\d{2}:\d{2}$/.test(customTime)) return;
    if (editing) {
      setForm((f) => ({ ...f, time: customTime }));
      return;
    }
    setSlotQueue((prev) => {
      if (prev.some((q) => q.time === customTime)) {
        onNotify(tr(lang, `الوقت ${customTime} مضاف بالفعل في القائمة.`, `${customTime} is already in the queue.`), 'error');
        return prev;
      }
      if (prev.length >= 20) {
        onNotify(tr(lang, 'الحد الأقصى 20 موعداً في الحفظ الواحد.', 'Maximum 20 appointments per save.'), 'error');
        return prev;
      }
      return [
        ...prev,
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          time: customTime,
          durationMin: Number(form.durationMin) || 30,
          treatmentType: form.treatmentType,
          notes: '',
        },
      ].sort((a, b) => a.time.localeCompare(b.time));
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.patientId) {
      onNotify(tr(lang, 'يرجى إضافة مريض أولاً قبل حجز موعد.', 'Please add a patient first.'), 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const payload = {
          patientId: form.patientId,
          treatmentType: form.treatmentType,
          startDatetime: `${form.date}T${form.time}:00`,
          durationMin: Number(form.durationMin),
          status: form.status,
          room: form.room,
          notes: form.notes,
        };
        await apiFetch(`/api/appointments/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        onNotify(tr(lang, 'تم تحديث الموعد.', 'Appointment updated.'));
      } else {
        const slotsToCreate =
          slotQueue.length > 0
            ? slotQueue
            : [
                {
                  id: 'single',
                  time: customTime || form.time,
                  durationMin: Number(form.durationMin) || 30,
                  treatmentType: form.treatmentType,
                  notes: form.notes,
                },
              ];
        const res = await apiFetch<{ ok: boolean; count: number }>('/api/appointments/batch', {
          method: 'POST',
          body: JSON.stringify({
            patientId: form.patientId,
            treatmentType: form.treatmentType,
            room: form.room,
            status: form.status,
            notes: form.notes,
            slots: slotsToCreate.map((s) => ({
              startDatetime: `${form.date}T${s.time}:00`,
              durationMin: Number(s.durationMin) || 30,
              treatmentType: s.treatmentType.trim() || form.treatmentType,
              notes: s.notes || form.notes,
            })),
          }),
        });
        onNotify(
          res.count === 1
            ? tr(lang, 'تم حجز الموعد بنجاح.', 'Appointment scheduled.')
            : tr(lang, `تم حجز ${res.count} مواعيد في اليوم ${form.date} بنجاح.`, `Scheduled ${res.count} appointments on ${form.date}.`),
        );
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (id: string, status: AppointmentStatus) => {
    try {
      await apiFetch(`/api/appointments/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
      load();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const remove = async (id: string) => {
    try {
      await apiFetch(`/api/appointments/${id}`, { method: 'DELETE' });
      setModalOpen(false);
      load();
      onNotify(tr(lang, 'تم إلغاء وحذف الموعد.', 'Appointment removed.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const todayStr = toDateStr(new Date());

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => shift(-1)} className="p-2 rounded-md border border-[#E1E6EC] hover:bg-[#F3F5F7] cursor-pointer">
            {lang === 'ar' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <span className="text-sm font-semibold text-[#0F2A5C] min-w-[150px] text-center">
            {anchorDate.toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-GB', {
              year: 'numeric',
              month: 'long',
              ...(viewMode === 'day' ? { day: 'numeric' } : {}),
            })}
          </span>
          <button type="button" onClick={() => shift(1)} className="p-2 rounded-md border border-[#E1E6EC] hover:bg-[#F3F5F7] cursor-pointer">
            {lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(new Date())}
            className="px-3 py-1.5 text-xs font-medium text-[#174A78] bg-[#EAF1F8] rounded-md cursor-pointer"
          >
            {tr(lang, 'اليوم', 'Today')}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-md border border-[#E1E6EC] text-xs bg-[#FAFBFD]"
          >
            <option value="all">{tr(lang, 'جميع الحالات', 'All Statuses')}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{APPT_STATUS_META[s][lang]}</option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md">
            {(['day', 'week', 'month'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                  viewMode === m ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
                }`}
              >
                {m === 'day' ? tr(lang, 'يوم', 'Day') : m === 'week' ? tr(lang, 'أسبوع', 'Week') : tr(lang, 'شهر', 'Month')}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(lang, 'موعد جديد', 'New Appointment')}</span>
          </button>
        </div>
      </div>

      {/* Calendar Views */}
      {viewMode === 'day' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] divide-y divide-[#F0F2F5]">
          {appointments.filter((a) => a.start_datetime.slice(0, 10) === anchorStr).length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="text-sm text-[#5B6877]">{tr(lang, 'لا توجد مواعيد في هذا اليوم.', 'No appointments on this day.')}</div>
              <button
                type="button"
                onClick={() => openCreate(anchorStr)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#174A78] text-white rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr(lang, 'حجز موعد في هذا اليوم', 'Schedule on this day')}</span>
              </button>
            </div>
          ) : (
            appointments
              .filter((a) => a.start_datetime.slice(0, 10) === anchorStr)
              .map((a) => {
                const meta = APPT_STATUS_META[a.status];
                return (
                  <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[#FAFBFD]">
                    <div className="flex items-center gap-4">
                      <div className="font-mono text-sm font-bold text-[#0F2A5C] w-16 tabular-nums" dir="ltr">
                        {a.start_datetime.slice(11, 16)}
                      </div>
                      <div>
                        <button type="button" onClick={() => onOpenPatient(a.patient_id)} className="font-semibold text-[#174A78] hover:underline cursor-pointer">
                          {a.patient_name}
                        </button>
                        <div className="text-xs text-[#5B6877] tabular-nums">{a.treatment_type} · {a.duration_min} min · {a.room}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={a.status}
                        onChange={(e) => quickStatus(a.id, e.target.value as AppointmentStatus)}
                        className={`h-9 px-2.5 rounded-md text-xs font-medium border border-[#E1E6EC] ${meta.bg} ${meta.color}`}
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>{APPT_STATUS_META[s][lang]}</option>
                        ))}
                      </select>
                      {(() => {
                        const waUrl = a.patient_phone
                          ? buildWhatsAppUrl(
                              a.patient_phone,
                              buildAppointmentReminderText({
                                lang,
                                clinicName: tr(lang, 'عيادة د. ميسم لطب وتجميل الأسنان', 'DR MAYSAM Dental Clinic'),
                                patientName: a.patient_name || '',
                                date: a.start_datetime.slice(0, 10),
                                time: a.start_datetime.slice(11, 16),
                                procedure: a.treatment_type,
                              }),
                            )
                          : null;
                        return waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-9 px-2.5 inline-flex items-center gap-1 rounded-md border border-[#BFE6D7] bg-[#EAF7F2] text-[#227A58] hover:bg-[#DCF1E8] text-xs font-medium"
                            title={tr(lang, 'إرسال تذكير واتساب', 'Send WhatsApp reminder')}
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{tr(lang, 'واتساب', 'WA')}</span>
                          </a>
                        ) : null;
                      })()}
                      <button type="button" onClick={() => openEdit(a)} className="h-9 px-3 text-xs border border-[#E1E6EC] rounded-md cursor-pointer hover:bg-[#F3F5F7]">
                        {tr(lang, 'تعديل', 'Edit')}
                      </button>
                    </div>
                  </div>
                );
              })
          )}
        </div>
      )}

      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3">
          {visibleDays.map((d) => {
            const ds = toDateStr(d);
            const dayItems = appointments.filter((a) => a.start_datetime.slice(0, 10) === ds);
            const isToday = ds === todayStr;
            return (
              <div key={ds} className={`bg-white rounded-lg border min-h-[260px] flex flex-col ${isToday ? 'border-[#174A78]' : 'border-[#E1E6EC]'}`}>
                <div className={`px-3 py-2 border-b text-xs font-semibold flex items-center justify-between ${isToday ? 'bg-[#EAF1F8] text-[#174A78] border-[#C9DCEF]' : 'bg-[#F8FAFC] text-[#5B6877] border-[#E1E6EC]'}`}>
                  <span>{d.toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-GB', { weekday: 'short', day: 'numeric' })}</span>
                  <button type="button" onClick={() => openCreate(ds)} className="hover:text-[#174A78] cursor-pointer" title="+">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-2 space-y-2 flex-1">
                  {dayItems.map((a) => {
                    const meta = APPT_STATUS_META[a.status];
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => openEdit(a)}
                        className={`w-full text-start p-2 rounded-md border border-[#E1E6EC] ${meta.bg} cursor-pointer hover:opacity-90`}
                      >
                        <div className="font-mono text-[10px] font-bold text-[#0F2A5C] tabular-nums" dir="ltr">{a.start_datetime.slice(11, 16)} · {a.duration_min}m</div>
                        <div className="text-xs font-semibold text-[#29323D] truncate mt-0.5">{a.patient_name}</div>
                        <div className="text-[11px] text-[#5B6877] truncate">{a.treatment_type}</div>
                        <div className={`text-[10px] font-medium mt-1 ${meta.color}`}>{meta[lang]}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'month' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
          {visibleDays.map((d) => {
            const ds = toDateStr(d);
            const cnt = appointments.filter((a) => a.start_datetime.slice(0, 10) === ds).length;
            const isToday = ds === todayStr;
            return (
              <button
                key={ds}
                type="button"
                onClick={() => {
                  setAnchorDate(d);
                  setViewMode('day');
                }}
                className={`p-3 rounded-lg border text-start min-h-[76px] bg-white hover:border-[#174A78] cursor-pointer ${isToday ? 'border-[#174A78] bg-[#F5F9FD]' : 'border-[#E1E6EC]'}`}
              >
                <div className="font-mono text-xs font-semibold text-[#29323D] tabular-nums">{d.getDate()}</div>
                {cnt > 0 && (
                  <div className="mt-2 text-[11px] font-medium text-[#174A78] tabular-nums">
                    {cnt} {tr(lang, 'موعد', 'appt')}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive Calendar & Multi-Slot Scheduling Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            className="w-full max-w-5xl bg-white rounded-lg border border-[#E1E6EC] p-5 sm:p-6 max-h-[92vh] overflow-y-auto space-y-4"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E1E6EC]">
              <div>
                <h3 className="text-base font-bold text-[#0F2A5C] flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-[#174A78]" />
                  <span>
                    {editing
                      ? tr(lang, 'تعديل الموعد', 'Edit Appointment')
                      : tr(lang, 'حجز موعد أو عدة مواعيد من التقويم', 'Schedule Single or Multiple Appointments')}
                  </span>
                </h3>
                <p className="text-xs text-[#5B6877] mt-0.5">
                  {editing
                    ? tr(lang, 'اختر التاريخ والوقت الجديدين مع معاينة المواعيد القائمة.', 'Pick a new date and time while viewing existing bookings.')
                    : tr(
                        lang,
                        'اختر اليوم من التقويم ثم انقر على وقت واحد أو أكثر لإضافتها جميعاً في حفظ واحد.',
                        'Pick a date from the calendar, then select one or more times to save together.',
                      )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-[#5B6877] hover:bg-[#F3F5F7] rounded-md cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 2-Column Body */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Column 1: Interactive Calendar + Day Time Slots */}
              <div className="lg:col-span-6 space-y-4">
                {/* Month Calendar Picker */}
                <div className="border border-[#E1E6EC] rounded-lg p-3.5 bg-[#FAFBFD]">
                  <div className="flex items-center justify-between mb-3">
                    <button
                      type="button"
                      onClick={() => setPickerMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
                      className="p-1.5 rounded border border-[#E1E6EC] bg-white hover:bg-[#F3F5F7] cursor-pointer"
                      title={tr(lang, 'الشهر السابق', 'Previous month')}
                    >
                      {lang === 'ar' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#0F2A5C]">
                        {pickerMonth.toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-GB', {
                          year: 'numeric',
                          month: 'long',
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const now = new Date();
                          setPickerMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                          setForm((f) => ({ ...f, date: toDateStr(now) }));
                        }}
                        className="text-[11px] font-medium text-[#174A78] hover:underline cursor-pointer"
                      >
                        {tr(lang, 'اليوم', 'Today')}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
                      className="p-1.5 rounded border border-[#E1E6EC] bg-white hover:bg-[#F3F5F7] cursor-pointer"
                      title={tr(lang, 'الشهر التالي', 'Next month')}
                    >
                      {lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#5B6877] mb-1.5">
                    {weekdayLabels.map((w) => (
                      <div key={w} className="py-1">{w}</div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {pickerCells.map((cell, idx) => {
                      if (!cell) return <div key={`blank-${idx}`} />;
                      const ds = toDateStr(cell);
                      const isSelected = ds === form.date;
                      const isToday = ds === todayStr;
                      const cnt = dayCounts[ds] || 0;
                      return (
                        <button
                          key={ds}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, date: ds }))}
                          className={`h-11 rounded-md text-xs flex flex-col items-center justify-center transition-colors cursor-pointer border ${
                            isSelected
                              ? 'bg-[#174A78] text-white border-[#174A78] font-bold'
                              : isToday
                              ? 'bg-white text-[#174A78] border-[#174A78] font-semibold'
                              : 'bg-white text-[#29323D] border-transparent hover:border-[#C5D3E1]'
                          }`}
                        >
                          <span className="tabular-nums leading-none">{cell.getDate()}</span>
                          {cnt > 0 && (
                            <span
                              className={`text-[10px] mt-0.5 tabular-nums leading-none ${
                                isSelected ? 'text-white/85' : 'text-[#174A78] font-medium'
                              }`}
                            >
                              {cnt}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Time Slots Grid */}
                <div className="border border-[#E1E6EC] rounded-lg p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#0F2A5C] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#174A78]" />
                      <span className="tabular-nums">
                        {tr(lang, `أوقات اليوم (${form.date})`, `Time Slots (${form.date})`)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={customTime}
                        onChange={(e) => setCustomTime(e.target.value)}
                        dir="ltr"
                        className="h-8 px-2 rounded border border-[#E1E6EC] text-xs font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={addCustomTimeToQueue}
                        className="h-8 px-2.5 rounded bg-[#EAF1F8] hover:bg-[#DCE8F4] text-[#174A78] text-xs font-medium cursor-pointer whitespace-nowrap"
                      >
                        {editing ? tr(lang, 'تعيين', 'Set') : tr(lang, '+ إضافة وقت', '+ Add')}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                    {TIME_SLOTS.map((slot) => {
                      const occupied = isSlotOccupied(slot, Number(form.durationMin) || 30, form.room);
                      const isPicked = editing
                        ? form.time === slot
                        : slotQueue.some((q) => q.time === slot);
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => toggleOrSelectTimeSlot(slot)}
                          title={
                            occupied
                              ? `${tr(lang, 'محجوز:', 'Booked:')} ${occupied.patient_name} (${occupied.start_datetime.slice(11, 16)})`
                              : tr(lang, 'متاح — انقر للاختيار', 'Available — click to select')
                          }
                          dir="ltr"
                          className={`h-8 rounded text-[11px] font-mono tabular-nums border cursor-pointer transition-colors ${
                            isPicked
                              ? 'bg-[#174A78] text-white border-[#174A78] font-bold'
                              : occupied
                              ? 'bg-[#FCECEB] text-[#9A3431] border-[#F3C5C3] hover:bg-[#F9DADA]'
                              : 'bg-white text-[#29323D] border-[#E1E6EC] hover:border-[#174A78] hover:bg-[#F5F9FD]'
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5B6877] pt-1">
                    <span>{tr(lang, 'أبيض: متاح', 'White: Available')}</span>
                    <span>·</span>
                    <span className="text-[#174A78] font-medium">{tr(lang, 'أزرق: مختار للحفظ', 'Navy: Selected')}</span>
                    <span>·</span>
                    <span className="text-[#9A3431] font-medium">{tr(lang, 'أحمر خفيف: محجوز بنفس الغرفة', 'Light red: Occupied in room')}</span>
                  </div>
                </div>
              </div>

              {/* Column 2: Patient / Details / Selected Queue / Existing Day List */}
              <div className="lg:col-span-6 space-y-3.5">
                {patients.length === 0 ? (
                  <div className="p-3 rounded-md bg-[#FEF5E7] border border-[#F3D8AC] text-xs text-[#8A5B14]">
                    {tr(lang, 'لا يوجد مرضى مسجلون بعد. يرجى إضافة مريض من قسم المرضى أولاً.', 'No patients registered yet. Please add a patient first.')}
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'المريض', 'Patient')}</label>
                    <PatientSearchPicker
                      lang={lang}
                      value={form.patientId}
                      initialPatients={patients}
                      onSelect={(pt) => setForm({ ...form, patientId: pt?.id || '' })}
                      required
                    />
                  </div>
                )}

                {visitClass && (
                  <div className="p-2.5 rounded-md bg-[#F5F9FD] border border-[#C9DCEF] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-[#0F2A5C] tabular-nums">
                      <strong>{lang === 'ar' ? visitClass.labelAr : visitClass.labelEn}</strong>
                      {' · '}
                      {visitClass.isFirstVisit
                        ? tr(lang, 'أول زيارة', 'First visit')
                        : tr(
                            lang,
                            `بعد ${visitClass.daysSinceLastVisit} يوم من آخر زيارة (الحد: ${visitClass.thresholdDays} يوم)`,
                            `${visitClass.daysSinceLastVisit}d since last visit (limit: ${visitClass.thresholdDays}d)`,
                          )}
                      {' · '}
                      <span className="font-mono font-bold text-[#174A78]">${visitClass.suggestedPriceUsd}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          treatmentType: `${lang === 'ar' ? visitClass.labelAr : visitClass.labelEn} ($${visitClass.suggestedPriceUsd})`,
                        }))
                      }
                      className="px-2.5 py-1 rounded bg-[#174A78] hover:bg-[#123A5E] text-white text-[11px] font-medium cursor-pointer whitespace-nowrap"
                    >
                      {tr(lang, 'تطبيق كنوع الزيارة', 'Apply Visit Type')}
                    </button>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'نوع العلاج الافتراضي', 'Default Treatment')}</label>
                  <input
                    required
                    value={form.treatmentType}
                    onChange={(e) => setForm({ ...form, treatmentType: e.target.value })}
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm"
                  />
                  <PresetChips
                    options={presets?.treatment_types}
                    currentValue={form.treatmentType}
                    onSelect={(v) => setForm({ ...form, treatmentType: v })}
                    mode="replace"
                    lang={lang}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الغرفة', 'Room')}</label>
                    <input
                      value={form.room}
                      onChange={(e) => setForm({ ...form, room: e.target.value })}
                      className="w-full h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'المدة (دقيقة)', 'Duration (min)')}</label>
                    <input
                      type="number"
                      min={10}
                      max={240}
                      step={5}
                      value={form.durationMin}
                      onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })}
                      className="w-full h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الحالة', 'Status')}</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as AppointmentStatus })}
                      className="w-full h-9 px-2 rounded-md border border-[#E1E6EC] text-xs"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{APPT_STATUS_META[s][lang]}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <PresetChips
                  options={presets?.rooms}
                  currentValue={form.room}
                  onSelect={(v) => setForm({ ...form, room: v })}
                  mode="replace"
                  lang={lang}
                />

                {/* Conflict Warnings */}
                {queueOverlapWarnings.length > 0 && (
                  <div className="p-2.5 rounded-md bg-[#FEF5E7] border border-[#F3D8AC] space-y-1">
                    {queueOverlapWarnings.map((w, i) => (
                      <div key={i} className="text-[11px] text-[#8A5B14] flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Multi-Slot Queue (Create Mode) */}
                {!editing && (
                  <div className="border-t border-[#E1E6EC] pt-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#0F2A5C]">
                      <span>
                        {tr(lang, 'الأوقات المختارة للحفظ في هذا اليوم', 'Selected Times to Save')} ({slotQueue.length})
                      </span>
                      {slotQueue.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSlotQueue([])}
                          className="text-[11px] font-normal text-[#D9534F] hover:underline cursor-pointer"
                        >
                          {tr(lang, 'مسح الكل', 'Clear all')}
                        </button>
                      )}
                    </div>
                    {slotQueue.length === 0 ? (
                      <div className="text-xs text-[#5B6877] p-3 rounded-md bg-[#FAFBFD] border border-dashed border-[#CBD4DF]">
                        {tr(
                          lang,
                          `اختر وقتاً أو عدة أوقات من الشبكة المقابلة. عند عدم اختيار أوقات سيُحجز الوقت المحدد (${customTime}).`,
                          `Click one or more slots on the left. If none are queued, ${customTime} will be saved.`,
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pe-1">
                        {slotQueue.map((slot) => (
                          <div key={slot.id} className="grid grid-cols-12 gap-1.5 items-center p-2 rounded-md border border-[#E1E6EC] bg-[#FAFBFD]">
                            <input
                              type="time"
                              dir="ltr"
                              value={slot.time}
                              onChange={(e) =>
                                setSlotQueue((prev) =>
                                  prev.map((q) => (q.id === slot.id ? { ...q, time: e.target.value } : q)),
                                )
                              }
                              className="col-span-3 h-8 px-1.5 rounded border border-[#E1E6EC] bg-white text-[11px] font-mono tabular-nums"
                            />
                            <input
                              type="text"
                              value={slot.treatmentType}
                              onChange={(e) =>
                                setSlotQueue((prev) =>
                                  prev.map((q) => (q.id === slot.id ? { ...q, treatmentType: e.target.value } : q)),
                                )
                              }
                              placeholder={tr(lang, 'الإجراء', 'Procedure')}
                              className="col-span-5 h-8 px-2 rounded border border-[#E1E6EC] bg-white text-[11px]"
                            />
                            <input
                              type="number"
                              min={10}
                              max={240}
                              step={5}
                              value={slot.durationMin}
                              onChange={(e) =>
                                setSlotQueue((prev) =>
                                  prev.map((q) => (q.id === slot.id ? { ...q, durationMin: Number(e.target.value) } : q)),
                                )
                              }
                              className="col-span-3 h-8 px-1.5 rounded border border-[#E1E6EC] bg-white text-[11px] tabular-nums"
                              title={tr(lang, 'المدة بالدقائق', 'Duration (min)')}
                            />
                            <button
                              type="button"
                              onClick={() => setSlotQueue((prev) => prev.filter((q) => q.id !== slot.id))}
                              className="col-span-1 flex justify-center text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                              title={tr(lang, 'إزالة', 'Remove')}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Existing Booked Appointments on Selected Date */}
                <div className="border-t border-[#E1E6EC] pt-3 space-y-1.5">
                  <div className="text-xs font-semibold text-[#5B6877] tabular-nums">
                    {tr(lang, `المواعيد المحجوزة في ${form.date}`, `Existing Bookings on ${form.date}`)} ({selectedDayAppointments.length})
                  </div>
                  {selectedDayAppointments.length === 0 ? (
                    <div className="text-[11px] text-[#6B7A8C]">
                      {tr(lang, 'اليوم متاح بالكامل — لا توجد حجوزات قائمة.', 'Day is completely open — no bookings yet.')}
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-28 overflow-y-auto pe-1">
                      {selectedDayAppointments.map((a) => (
                        <div key={a.id} className="flex items-center justify-between gap-2 text-[11px] py-1 px-2 rounded bg-[#F8FAFC] border border-[#E1E6EC]">
                          <span className="font-mono font-semibold text-[#0F2A5C] tabular-nums" dir="ltr">
                            {a.start_datetime.slice(11, 16)} ({a.duration_min}m)
                          </span>
                          <span className="truncate flex-1 text-[#29323D]">{a.patient_name}</span>
                          <span className="text-[#5B6877] shrink-0">{a.room}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'ملاحظات (اختياري)', 'Notes (Optional)')}</label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full p-2 rounded-md border border-[#E1E6EC] text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-[#E1E6EC]">
              {editing ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => remove(editing.id)}
                    className="inline-flex items-center gap-1 text-xs text-[#D9534F] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'حذف الموعد', 'Delete')}</span>
                  </button>
                  {(() => {
                    const waUrl = editing.patient_phone
                      ? buildWhatsAppUrl(
                          editing.patient_phone,
                          buildAppointmentReminderText({
                            lang,
                            clinicName: tr(lang, 'عيادة د. ميسم لطب وتجميل الأسنان', 'DR MAYSAM Dental Clinic'),
                            patientName: editing.patient_name || '',
                            date: form.date,
                            time: form.time,
                            procedure: form.treatmentType,
                          }),
                        )
                      : null;
                    return waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#227A58] hover:underline"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'تذكير واتساب', 'WhatsApp Reminder')}</span>
                      </a>
                    ) : null;
                  })()}
                </div>
              ) : (
                <span className="text-[11px] text-[#5B6877] tabular-nums">
                  {tr(lang, 'التاريخ المختار:', 'Selected date:')} <strong className="text-[#0F2A5C]">{form.date}</strong>
                </span>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer"
                >
                  {tr(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving || patients.length === 0}
                  className="px-5 py-2 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer disabled:opacity-50"
                >
                  {editing
                    ? tr(lang, 'تحديث الموعد', 'Update Appointment')
                    : slotQueue.length > 1
                    ? tr(lang, `حفظ ${slotQueue.length} مواعيد`, `Save ${slotQueue.length} Appointments`)
                    : tr(lang, 'حفظ الموعد', 'Save Appointment')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
