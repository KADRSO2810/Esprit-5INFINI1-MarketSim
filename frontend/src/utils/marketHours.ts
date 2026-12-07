/**
 * Market Hours & US Trading Sessions:
 * All times calculated relative to New York (EST/EDT) and Paris (CET/CEST).
 *
 * Regular NYSE/NASDAQ: 09:30 - 16:00 EST  (15:30 - 22:00 Paris)
 * Pre-Market:          04:00 - 09:30 EST  (10:00 - 15:30 Paris)
 * After-Hours:         16:00 - 20:00 EST  (22:00 - 02:00 Paris)
 * Closed:              Weekends & 20:00 - 04:00 EST (02:00 - 10:00 Paris)
 */

export type USSessionType = 'REGULAR' | 'PRE_MARKET' | 'AFTER_HOURS' | 'CLOSED';

export interface USMarketSession {
  isOpen: boolean;            // true if regular session is open (09:30 - 16:00 ET)
  isExtendedOpen: boolean;    // true if pre-market, regular, or after-hours is active
  session: USSessionType;
  holidayName?: string;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

function formatYmd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function observedDate(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dow = d.getUTCDay();
  if (dow === 6) d.setUTCDate(d.getUTCDate() - 1);
  if (dow === 0) d.setUTCDate(d.getUTCDate() + 1);
  return formatYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

function nthWeekdayDate(year: number, month: number, dowTarget: number, nth: number): string {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (dowTarget - first.getUTCDay() + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return formatYmd(year, month, day);
}

function lastWeekdayDate(year: number, month: number, dowTarget: number): string {
  const last = new Date(Date.UTC(year, month, 0));
  const diff = (last.getUTCDay() - dowTarget + 7) % 7;
  last.setUTCDate(last.getUTCDate() - diff);
  return formatYmd(year, month, last.getUTCDate());
}

function goodFridayDate(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = new Date(Date.UTC(year, month - 1, day));
  easter.setUTCDate(easter.getUTCDate() - 2);
  return formatYmd(easter.getUTCFullYear(), easter.getUTCMonth() + 1, easter.getUTCDate());
}

export function getUSMarketHolidayName(year: number, month: number, day: number): string | undefined {
  const key = formatYmd(year, month, day);
  if (key === observedDate(year, 1, 1) || key === observedDate(year + 1, 1, 1)) return "Jour de l'An";
  if (key === nthWeekdayDate(year, 1, 1, 3)) return 'Martin Luther King Jr.';
  if (key === nthWeekdayDate(year, 2, 1, 3)) return "Presidents' Day";
  if (key === goodFridayDate(year)) return 'Vendredi Saint';
  if (key === lastWeekdayDate(year, 5, 1)) return 'Memorial Day';
  if (year >= 2022 && key === observedDate(year, 6, 19)) return 'Juneteenth';
  if (key === observedDate(year, 7, 4)) return 'Independence Day';
  if (key === nthWeekdayDate(year, 9, 1, 1)) return 'Labor Day';
  if (key === nthWeekdayDate(year, 11, 4, 4)) return 'Thanksgiving';
  if (key === observedDate(year, 12, 25)) return 'Noël';
  return undefined;
}

function getNewYorkClock(now: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekday: map.weekday,
    minutes: Number(map.hour) * 60 + Number(map.minute),
  };
}

export function getUSMarketSession(): USMarketSession {
  const ny = getNewYorkClock(new Date());

  if (ny.weekday === 'Sat' || ny.weekday === 'Sun') {
    return {
      isOpen: false,
      isExtendedOpen: false,
      session: 'CLOSED',
      label: 'NYSE FERMÉ (WEEK-END)',
      shortLabel: 'Fermé',
      description: 'Les marchés d’actions américains sont fermés le week-end. Réouverture lundi 15h30 Paris.',
      badgeClass: 'bg-slate-800 text-slate-400 border-slate-700',
    };
  }

  const holidayName = getUSMarketHolidayName(ny.year, ny.month, ny.day);
  if (holidayName) {
    return {
      isOpen: false,
      isExtendedOpen: false,
      session: 'CLOSED',
      holidayName,
      label: `NYSE FERMÉ (${holidayName})`,
      shortLabel: 'Férié US',
      description: `Bourse américaine NYSE / NASDAQ fermée pour le jour férié ${holidayName}. Les cryptomonnaies restent cotées en direct 24/7.`,
      badgeClass: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
    };
  }

  // Heures officielles NYSE / NASDAQ en heure de New York (immune aux changements d'heure été/hiver)
  const dayAfterThanksgiving = nthWeekdayDate(ny.year, 11, 4, 4);
  const d = new Date(dayAfterThanksgiving + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  const blackFridayStr = formatYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  const todayStr = formatYmd(ny.year, ny.month, ny.day);
  const isEarlyClose = todayStr === blackFridayStr || (ny.month === 12 && ny.day === 24);
  const closeMinutes = isEarlyClose ? 13 * 60 : 16 * 60;
  const postCloseMinutes = isEarlyClose ? 17 * 60 : 20 * 60;

  if (ny.minutes >= 9 * 60 + 30 && ny.minutes < closeMinutes) {
    return {
      isOpen: true,
      isExtendedOpen: true,
      session: 'REGULAR',
      label: 'NYSE LIVE (09:30 - 16:00 ET)',
      shortLabel: 'NYSE LIVE',
      description: 'Séance régulière en cours sur les marchés d’actions américains (NYSE & NASDAQ).',
      badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    };
  } else if (ny.minutes >= 4 * 60 && ny.minutes < 9 * 60 + 30) {
    return {
      isOpen: false,
      isExtendedOpen: true,
      session: 'PRE_MARKET',
      label: 'PRÉ-MARCHÉ US (04:00 - 09:30 ET)',
      shortLabel: 'Pré-Marché',
      description: 'Session officielle de Pré-Marché américaine active. Les transactions électroniques (ECN) sont ouvertes.',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  } else if (ny.minutes >= closeMinutes && ny.minutes < postCloseMinutes) {
    return {
      isOpen: false,
      isExtendedOpen: true,
      session: 'AFTER_HOURS',
      label: 'POST-MARCHÉ US',
      shortLabel: 'After-Hours',
      description: 'Session de Post-Marché (After-Hours). Les publications de résultats financiers et transactions tardives ont lieu.',
      badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    };
  } else {
    return {
      isOpen: false,
      isExtendedOpen: false,
      session: 'CLOSED',
      label: 'NYSE FERMÉ',
      shortLabel: 'Fermé',
      description: 'Marché actions US fermé. Prochaine session Pré-Marché à 10h00, séance principale à 15h30 Paris.',
      badgeClass: 'bg-slate-800 text-slate-400 border-slate-700',
    };
  }
}

export function isUSMarketOpen(): boolean {
  return getUSMarketSession().isOpen;
}
