package com.marketsimulator.util;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.Optional;

/**
 * Calendrier officiel des séances et jours fériés NYSE / NASDAQ (heure de New York).
 */
public final class UsMarketCalendar {

    public static final ZoneId NY_ZONE = ZoneId.of("America/New_York");

    private UsMarketCalendar() {
    }

    public static Optional<String> getHolidayName(LocalDate date) {
        if (date == null) return Optional.empty();
        int y = date.getYear();

        if (observed(y, 1, 1).equals(date) || observed(y + 1, 1, 1).equals(date)) {
            return Optional.of("Jour de l'An");
        }
        if (nthWeekdayOfMonth(y, 1, DayOfWeek.MONDAY, 3).equals(date)) {
            return Optional.of("Martin Luther King Jr.");
        }
        if (nthWeekdayOfMonth(y, 2, DayOfWeek.MONDAY, 3).equals(date)) {
            return Optional.of("Presidents' Day");
        }
        if (easterSunday(y).minusDays(2).equals(date)) {
            return Optional.of("Vendredi Saint");
        }
        if (LocalDate.of(y, 5, 31).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).equals(date)) {
            return Optional.of("Memorial Day");
        }
        if (y >= 2022 && observed(y, 6, 19).equals(date)) {
            return Optional.of("Juneteenth");
        }
        if (observed(y, 7, 4).equals(date)) {
            return Optional.of("Independence Day");
        }
        if (nthWeekdayOfMonth(y, 9, DayOfWeek.MONDAY, 1).equals(date)) {
            return Optional.of("Labor Day");
        }
        if (nthWeekdayOfMonth(y, 11, DayOfWeek.THURSDAY, 4).equals(date)) {
            return Optional.of("Thanksgiving");
        }
        if (observed(y, 12, 25).equals(date)) {
            return Optional.of("Noël");
        }
        return Optional.empty();
    }

    public static boolean isHoliday(LocalDate nyDate) {
        return getHolidayName(nyDate).isPresent();
    }

    public static boolean isTradingDay(LocalDate nyDate) {
        DayOfWeek dow = nyDate.getDayOfWeek();
        return dow != DayOfWeek.SATURDAY && dow != DayOfWeek.SUNDAY && !isHoliday(nyDate);
    }

    public static LocalTime getRegularCloseTime(LocalDate nyDate) {
        int y = nyDate.getYear();
        LocalDate dayAfterThanksgiving = nthWeekdayOfMonth(y, 11, DayOfWeek.THURSDAY, 4).plusDays(1);
        if (nyDate.equals(dayAfterThanksgiving)
                || nyDate.equals(LocalDate.of(y, 12, 24))
                || nyDate.equals(LocalDate.of(y, 7, 3))) {
            return LocalTime.of(13, 0);
        }
        return LocalTime.of(16, 0);
    }

    public static boolean isRegularSessionOpen(Instant instant) {
        if (instant == null) return false;
        ZonedDateTime ny = instant.atZone(NY_ZONE);
        LocalDate date = ny.toLocalDate();
        if (!isTradingDay(date)) return false;
        LocalTime t = ny.toLocalTime();
        return !t.isBefore(LocalTime.of(9, 30)) && t.isBefore(getRegularCloseTime(date));
    }

    public static boolean isExtendedOnlySession(Instant instant) {
        if (instant == null) return false;
        ZonedDateTime ny = instant.atZone(NY_ZONE);
        LocalDate date = ny.toLocalDate();
        if (!isTradingDay(date)) return false;
        LocalTime t = ny.toLocalTime();
        LocalTime closeTime = getRegularCloseTime(date);
        LocalTime postEnd = closeTime.equals(LocalTime.of(13, 0)) ? LocalTime.of(17, 0) : LocalTime.of(20, 0);
        return (!t.isBefore(LocalTime.of(4, 0)) && t.isBefore(LocalTime.of(9, 30)))
                || (!t.isBefore(closeTime) && t.isBefore(postEnd));
    }

    public static boolean isAnyEquitySessionOpen(Instant instant) {
        return isRegularSessionOpen(instant) || isExtendedOnlySession(instant);
    }

    private static LocalDate observed(int year, int month, int day) {
        LocalDate d = LocalDate.of(year, month, day);
        if (d.getDayOfWeek() == DayOfWeek.SATURDAY) return d.minusDays(1);
        if (d.getDayOfWeek() == DayOfWeek.SUNDAY) return d.plusDays(1);
        return d;
    }

    private static LocalDate nthWeekdayOfMonth(int year, int month, DayOfWeek dow, int nth) {
        return LocalDate.of(year, month, 1).with(TemporalAdjusters.dayOfWeekInMonth(nth, dow));
    }

    /** Calcul grégorien de Pâques (algorithme de Meeus/Jones/Butcher). */
    private static LocalDate easterSunday(int year) {
        int a = year % 19;
        int b = year / 100;
        int c = year % 100;
        int d = b / 4;
        int e = b % 4;
        int f = (b + 8) / 25;
        int g = (b - f + 1) / 3;
        int h = (19 * a + b - d - g + 15) % 30;
        int i = c / 4;
        int k = c % 4;
        int l = (32 + 2 * e + 2 * i - h - k) % 7;
        int m = (a + 11 * h + 22 * l) / 451;
        int month = (h + l - 7 * m + 114) / 31;
        int day = ((h + l - 7 * m + 114) % 31) + 1;
        return LocalDate.of(year, month, day);
    }
}
