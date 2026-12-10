/*
 * Zeit- und Hilfsfunktionen für Solarview (ohne DOM, in Node getestet).
 *
 * Übernommen aus dem Solarview-Mockup (solarview-concept/mockup/js/solar-calc.js, Portierung des
 * Java-Rechners): Ortszeit <-> UTC über Intl wie java.time, MEZ/MESZ, Tagesgrenzen (23/24/25 h),
 * Himmelsrichtung, Lichtbrechung nach NOAA, Clear-Sky nach Haurwitz.
 * Intern wird immer mit UTC-Zeitpunkten (ms) gerechnet; Anzeige in der Zone (Standard Europe/Berlin).
 */
(function (root) {
    'use strict';

    const MIN = 60000;
    const DAY_MS = 86400000;
    const DEFAULT_ZONE = 'Europe/Berlin';

    function rad(d) {
        return d * Math.PI / 180;
    }

    function normalizeDegrees(d) {
        let r = d % 360;
        if (r < 0)
            r += 360;
        return r >= 360 ? 0 : r;
    }

    /*
     * Lichtbrechung in Grad für eine geometrische Höhe (NOAA, wie im Java-Rechner).
     */
    function refractionCorrection(elevation) {
        if (elevation > 85)
            return 0;
        let arcSeconds;
        if (elevation > 5) {
            let te = Math.tan(rad(elevation));
            arcSeconds = 58.1 / te - 0.07 / Math.pow(te, 3) + 0.000086 / Math.pow(te, 5);
        } else if (elevation > -0.575) {
            arcSeconds = 1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)));
        } else {
            arcSeconds = -20.772 / Math.tan(rad(elevation));
        }
        return arcSeconds / 3600;
    }

    /*
     * Geometrische Höhe aus der scheinbaren (mit Lichtbrechung, wie SunCalc 2 sie liefert).
     * Die Brechung hängt von der geometrischen Höhe ab, darum iterativ.
     */
    function geometricFromApparent(apparent) {
        let h = apparent;
        for (let i = 0; i < 30; i++) {
            let next = apparent - refractionCorrection(h);
            if (Math.abs(next - h) < 1e-7)
                return next;
            h = next;
        }
        return h;
    }

    // 16-teilige Windrose mit deutschen Kürzeln (wie CompassDirection im Java-Rechner)
    const COMPASS = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    const COMPASS_EN = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

    function compass(azimuth, lang) {
        let i = Math.floor((normalizeDegrees(azimuth) + 11.25) / 22.5) % 16;
        return (lang === 'en' ? COMPASS_EN : COMPASS)[i];
    }

    /*
     * Beschriftung der Azimut-Achse: Himmelsrichtung statt Grad.
     * Vielfache von 45° -> N, NO, O, SO, S, SW, W, NW (en: N, NE, E, …); sonst '' (keine Beschriftung).
     */
    function directionTick(deg, lang) {
        let n = Math.round(deg * 1000) / 1000;
        if (n % 45 !== 0)
            return '';
        return compass(n, lang);
    }

    // ---------- Zeitzonen (über Intl, wie java.time.ZoneId) ----------

    let dtfCache = {};

    function dtf(zone) {
        if (!dtfCache[zone]) {
            dtfCache[zone] = new Intl.DateTimeFormat('en-US', {
                timeZone: zone, hourCycle: 'h23',
                year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', second: '2-digit'
            });
        }
        return dtfCache[zone];
    }

    function localParts(ms, zone) {
        let p = {};
        for (let x of dtf(zone).formatToParts(new Date(ms)))
            p[x.type] = x.value;
        return {year: +p.year, month: +p.month, day: +p.day, hour: +p.hour % 24, minute: +p.minute, second: +p.second};
    }

    /* Versatz der Zone zu einem Zeitpunkt in Minuten (120 für +02:00). */
    function offsetMinutes(ms, zone) {
        let p = localParts(ms, zone);
        let asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
        return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / MIN);
    }

    function pad(n) {
        return (n < 10 ? '0' : '') + n;
    }

    function parseDate(date) {
        let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
        if (!m)
            throw new Error('Ungültiges Datum "' + date + '" (Format JJJJ-MM-TT).');
        let r = {year: +m[1], month: +m[2], day: +m[3]};
        let check = new Date(Date.UTC(r.year, r.month - 1, r.day));
        if (check.getUTCMonth() !== r.month - 1 || check.getUTCDate() !== r.day)
            throw new Error('Ungültiges Datum "' + date + '".');
        return r;
    }

    function addDays(date, n) {
        let d = parseDate(date);
        let x = new Date(Date.UTC(d.year, d.month - 1, d.day + n));
        return x.getUTCFullYear() + '-' + pad(x.getUTCMonth() + 1) + '-' + pad(x.getUTCDate());
    }

    /*
     * Ortszeit (Datum, Minuten seit 00:00 auf der Uhr) in einer Zone -> UTC-ms.
     * Wie ZonedDateTime.of: doppelte Stunde -> früherer Versatz; Lücke -> um die Lücke nach vorn.
     */
    function zonedToMs(date, minutes, zone) {
        let d = parseDate(date);
        let wall = Date.UTC(d.year, d.month - 1, d.day) + minutes * MIN;
        let before = offsetMinutes(wall - DAY_MS, zone);
        let after = offsetMinutes(wall + DAY_MS, zone);
        let valid = [before, after]
                .filter(o => offsetMinutes(wall - o * MIN, zone) === o)
                .map(o => wall - o * MIN)
                .sort((a, b) => a - b);
        return valid.length ? valid[0] : wall - before * MIN;
    }

    /*
     * Wie zonedToMs, mit Art der Uhrzeit: 'normal', 'gap' (gibt es nicht, z. B. 29.03. 02:30)
     * oder 'overlap' (gibt es zweimal, z. B. 25.10. 02:30; ms = erste, otherMs = zweite).
     */
    function resolveLocalTime(date, minutes, zone) {
        let d = parseDate(date);
        let wall = Date.UTC(d.year, d.month - 1, d.day) + minutes * MIN;
        let before = offsetMinutes(wall - DAY_MS, zone);
        let after = offsetMinutes(wall + DAY_MS, zone);
        let valid = [before, after].filter((o, i, all) => all.indexOf(o) === i && offsetMinutes(wall - o * MIN, zone) === o);
        let ms = zonedToMs(date, minutes, zone);
        if (valid.length === 0)
            return {ms: ms, kind: 'gap', otherMs: null};
        if (valid.length > 1) {
            let times = valid.map(o => wall - o * MIN).sort((a, b) => a - b);
            return {ms: times[0], kind: 'overlap', otherMs: times[1]};
        }
        return {ms: ms, kind: 'normal', otherMs: null};
    }

    function offsetIso(off) {
        if (off === 0)
            return 'Z';
        let a = Math.abs(off);
        return (off < 0 ? '-' : '+') + pad(Math.floor(a / 60)) + ':' + pad(a % 60);
    }

    /* ISO 8601 mit Versatz wie im Rechner: 2026-06-21T12:00:00+02:00 (UTC: ...Z). */
    function toLocalIso(ms, zone) {
        let p = localParts(ms, zone);
        return p.year + '-' + pad(p.month) + '-' + pad(p.day) + 'T' + pad(p.hour) + ':' + pad(p.minute) + ':'
                + pad(p.second) + offsetIso(offsetMinutes(ms, zone));
    }

    function toUtcIso(ms) {
        return new Date(Math.round(ms / 1000) * 1000).toISOString().replace('.000Z', 'Z');
    }

    /* Kalendertag 'JJJJ-MM-TT' eines Zeitpunkts in der Zone. */
    function localDate(ms, zone) {
        let p = localParts(ms, zone);
        return p.year + '-' + pad(p.month) + '-' + pad(p.day);
    }

    /* Uhrzeit 'HH:MM' eines Zeitpunkts in der Zone. */
    function localTime(ms, zone) {
        let p = localParts(ms, zone);
        return pad(p.hour) + ':' + pad(p.minute);
    }

    /* Beginn (inkl.) und Ende (exkl.) eines lokalen Kalendertags in UTC-ms. */
    function dayBounds(date, zone) {
        return {start: zonedToMs(date, 0, zone), end: zonedToMs(addDays(date, 1), 0, zone)};
    }

    let zoneNameCache = {};

    /* Kurzname der Zone, z. B. 'MEZ' / 'MESZ' (de) bzw. 'CET' / 'CEST' (en). */
    function zoneName(ms, zone, locale) {
        let key = zone + '|' + (locale || 'de-DE');
        if (!zoneNameCache[key])
            zoneNameCache[key] = new Intl.DateTimeFormat(locale || 'de-DE', {timeZone: zone, timeZoneName: 'short'});
        let part = zoneNameCache[key].formatToParts(new Date(ms)).find(x => x.type === 'timeZoneName');
        return part ? part.value : '';
    }

    function duration(seconds) {
        return pad(Math.floor(seconds / 3600)) + ':' + pad(Math.floor(seconds % 3600 / 60)) + ':' + pad(seconds % 60);
    }

    /*
     * Clear-Sky-Globalstrahlung auf eine waagerechte Fläche nach Haurwitz (1945), W/m²:
     * 1098 · cos z · exp(−0,057 / cos z), cos z = sin(Höhe); 0 bei Sonne unter dem Horizont.
     */
    function clearSkyHaurwitz(elevationDeg) {
        let cz = Math.sin(rad(elevationDeg));
        return cz > 0 ? 1098 * cz * Math.exp(-0.057 / cz) : 0;
    }

    let api = {
        DEFAULT_ZONE: DEFAULT_ZONE,
        normalizeDegrees: normalizeDegrees,
        refractionCorrection: refractionCorrection,
        geometricFromApparent: geometricFromApparent,
        compass: compass,
        directionTick: directionTick,
        localParts: localParts,
        offsetMinutes: offsetMinutes,
        parseDate: parseDate,
        addDays: addDays,
        zonedToMs: zonedToMs,
        resolveLocalTime: resolveLocalTime,
        offsetIso: offsetIso,
        toLocalIso: toLocalIso,
        toUtcIso: toUtcIso,
        localDate: localDate,
        localTime: localTime,
        dayBounds: dayBounds,
        zoneName: zoneName,
        duration: duration,
        clearSkyHaurwitz: clearSkyHaurwitz,
        pad: pad
    };

    root.HeliosSolarTime = api;
    if (typeof module !== 'undefined' && module.exports)
        module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
