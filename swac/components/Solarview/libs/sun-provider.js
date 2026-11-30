/*
 * Sonnenstand für Solarview: dieselbe Schnittstelle wie die geplante REST-API SmartPhysics
 * (solarview-concept/API.md), damit die Berechnung später ohne Änderung an der Komponente
 * auf den Server wandern kann.
 *
 *   provider.position(location, instantMs, zone)        ~ GET /sun/position?instant=…
 *   provider.path(location, date, zone, stepMinutes)    ~ GET /sun/path?date=…&step=…
 *   provider.compare(location, date, zone, stepMinutes) ~ GET /sun/compare?date=…&step=…
 *   provider.times(location, date, zone)                ~ GET /sun/times?date=…
 *
 * Alle Methoden liefern ein Promise mit JSON in den Feldnamen der API (elevationDeg, azimuthDeg,
 * compass, sunTimes, paths, …; Zeitpunkte als ISO 8601 mit Versatz). Heute rechnet
 * createLocalProvider() im Browser mit SunCalc. Ein späterer createRemoteProvider(baseUrl) muss nur
 * dieselben Methoden mit fetch auf /SmartPhysics/smartphysics/sun/… füllen.
 *
 * location: {id, name, latitude, longitude, source} (Breite/Länge in Grad, Osten positiv).
 * Nicht enthalten gegenüber der API: declinationDeg, hourAngleDeg, equationOfTimeMin (liefert SunCalc nicht).
 */
(function (root) {
    'use strict';

    const Time = root.HeliosSolarTime || (typeof require === 'function' ? require('./solar-time.js') : null);
    const HORIZON_DEG = -0.8333;
    const MIN = 60000;
    const PATH_KINDS = {
        selected: {label: 'Ausgewählter Tag', approximation: false},
        longest: {label: 'Längster Tag des Jahres', approximation: false},
        shortest: {label: 'Kürzester Tag des Jahres', approximation: false},
        equinox: {label: 'Tagundnachtgleiche im März (Näherung für einen mittleren Tag)', approximation: true}
    };
    const EQUINOX_NOTE = '"equinox" (Tagundnachtgleiche im März) ist eine vorläufige Näherung für einen mittleren Tag.';

    function checkLocation(loc) {
        if (!loc || !Number.isFinite(loc.latitude) || !Number.isFinite(loc.longitude)
                || Math.abs(loc.latitude) > 90 || Math.abs(loc.longitude) > 180)
            throw new Error('Ungültiger Standort (Breite −90…90, Länge −180…180).');
        return {id: loc.id === undefined ? 'manual' : loc.id, name: loc.name || '', latitude: loc.latitude,
            longitude: loc.longitude, source: loc.source || 'MANUAL'};
    }

    function checkStep(step) {
        step = step === undefined ? 10 : step;
        if (!(Number.isInteger(step) && step >= 1 && step <= 120))
            throw new Error('Schrittweite muss eine ganze Minutenzahl von 1 bis 120 sein.');
        return step;
    }

    /*
     * Lokaler Provider mit SunCalc 2 (Grad, Azimut ab Norden, scheinbare Höhe mit Lichtbrechung).
     * @param {Object} [SunCalc] Bibliothek (Standard: window.SunCalc bzw. require('./vendor/suncalc.js'))
     */
    function createLocalProvider(SunCalc) {
        SunCalc = SunCalc || root.SunCalc || (typeof require === 'function' ? require('./vendor/suncalc.js') : null);
        if (!SunCalc || typeof SunCalc.getPosition !== 'function')
            throw new Error('SunCalc wurde nicht geladen.');

        function point(loc, ms) {
            let p = SunCalc.getPosition(new Date(ms), loc.latitude, loc.longitude);
            let azimuth = Time.normalizeDegrees(p.azimuth);
            return {
                azimuthDeg: azimuth,
                elevationDeg: Time.geometricFromApparent(p.altitude),
                apparentElevationDeg: p.altitude
            };
        }

        function inDay(date, b) {
            if (!date || isNaN(date.getTime()))
                return null;
            let t = date.getTime();
            return t >= b.start && t < b.end ? t : null;
        }

        // Sonnenzeiten eines lokalen Kalendertags, intern als ms (für Rechnungen)
        function sunTimesMs(loc, date, zone) {
            let b = Time.dayBounds(date, zone);
            let noonLocal = Time.zonedToMs(date, 12 * 60, zone);
            // utcOffset (Minuten) aus der Zeitzonen-Datenbank: SunCalc nimmt genau diesen Kalendertag
            let t = SunCalc.getTimes(new Date(noonLocal), loc.latitude, loc.longitude, 0, Time.offsetMinutes(noonLocal, zone));
            let rise = inDay(t.sunrise, b), set = inDay(t.sunset, b), noon = inDay(t.solarNoon, b);
            let localDay = b.end - b.start;
            let type = 'NORMAL', length;
            if (t.alwaysUp) {
                type = 'POLAR_DAY';
                length = localDay;
            } else if (t.alwaysDown) {
                type = 'POLAR_NIGHT';
                length = 0;
            } else {
                // fehlt ein Ereignis an diesem Kalendertag, zählt Tagesanfang bzw. -ende
                length = (set !== null ? set : b.end) - (rise !== null ? rise : b.start);
            }
            return {
                dayType: type, rise: rise, set: set, noon: noon,
                noonElevationDeg: point(loc, noon !== null ? noon : noonLocal).elevationDeg,
                dayLengthSeconds: Math.round(length / 1000),
                localDayLengthHours: Math.round(localDay / 3600000),
                start: b.start, end: b.end
            };
        }

        function sunTimesJson(s, zone) {
            let iso = ms => ms === null ? null : Time.toLocalIso(ms, zone);
            return {
                dayType: s.dayType, sunrise: iso(s.rise), solarNoon: iso(s.noon), sunset: iso(s.set),
                rises: s.rise !== null ? [iso(s.rise)] : [], sets: s.set !== null ? [iso(s.set)] : [],
                noonElevationDeg: s.noonElevationDeg, dayLengthSeconds: s.dayLengthSeconds,
                dayLength: Time.duration(s.dayLengthSeconds), localDayLengthHours: s.localDayLengthHours
            };
        }

        function pathJson(key, loc, date, zone, step) {
            let s = sunTimesMs(loc, date, zone);
            let points = [];
            for (let t = s.start; t < s.end; t += step * MIN) {
                let p = point(loc, t);
                points.push({local: Time.toLocalIso(t, zone), utc: Time.toUtcIso(t),
                    azimuthDeg: p.azimuthDeg, elevationDeg: p.elevationDeg, apparentElevationDeg: p.apparentElevationDeg});
            }
            return {key: key, label: PATH_KINDS[key].label, approximation: PATH_KINDS[key].approximation,
                date: date, sunTimes: sunTimesJson(s, zone), points: points};
        }

        let refCache = {};

        /*
         * Vergleichstage eines Jahres: längster und kürzester Tag (Tageslänge, bei Gleichstand
         * Mittagshöhe) und Tagundnachtgleiche im März = Tag, an dem die Mittagshöhe am nächsten bei
         * 90° − |Breite| liegt (Sonne über dem Äquator).
         */
        function referenceDays(loc, year, zone) {
            let key = [loc.latitude, loc.longitude, zone, year].join('|');
            if (refCache[key])
                return refCache[key];
            let longest = null, shortest = null;
            let cmp = (a, b) => a.s.dayLengthSeconds !== b.s.dayLengthSeconds
                    ? a.s.dayLengthSeconds - b.s.dayLengthSeconds : a.s.noonElevationDeg - b.s.noonElevationDeg;
            for (let d = year + '-01-01'; d.slice(0, 4) === String(year); d = Time.addDays(d, 1)) {
                let e = {date: d, s: sunTimesMs(loc, d, zone)};
                if (!longest || cmp(e, longest) > 0)
                    longest = e;
                if (!shortest || cmp(e, shortest) < 0)
                    shortest = e;
            }
            let equinox = null, best = Infinity, target = 90 - Math.abs(loc.latitude);
            for (let day = 1; day <= 31; day++) {
                let date = year + '-03-' + Time.pad(day);
                let diff = Math.abs(sunTimesMs(loc, date, zone).noonElevationDeg - target);
                if (diff < best) {
                    best = diff;
                    equinox = date;
                }
            }
            refCache[key] = {year: year, longest: longest.date, shortest: shortest.date, equinox: equinox};
            return refCache[key];
        }

        function wrapPaths(loc, zone, step, paths, notes) {
            return {type: 'sunPaths', location: loc, zone: zone, stepMinutes: step, horizonDeg: HORIZON_DEG,
                paths: paths, notes: notes || []};
        }

        return {
            kind: 'local',
            engine: 'SunCalc ' + (SunCalc.VERSION || '2.1.4'),

            position(location, instantMs, zone) {
                return new Promise(resolve => {
                    let loc = checkLocation(location);
                    zone = zone || Time.DEFAULT_ZONE;
                    let p = point(loc, instantMs);
                    resolve({
                        location: loc, instantUtc: Time.toUtcIso(instantMs), local: Time.toLocalIso(instantMs, zone), zone: zone,
                        elevationDeg: p.elevationDeg, apparentElevationDeg: p.apparentElevationDeg, azimuthDeg: p.azimuthDeg,
                        compass: Time.compass(p.azimuthDeg), aboveHorizon: p.apparentElevationDeg > 0, warnings: []
                    });
                });
            },

            path(location, date, zone, stepMinutes) {
                return new Promise(resolve => {
                    let loc = checkLocation(location), step = checkStep(stepMinutes);
                    zone = zone || Time.DEFAULT_ZONE;
                    Time.parseDate(date);
                    resolve(wrapPaths(loc, zone, step, [pathJson('selected', loc, date, zone, step)]));
                });
            },

            compare(location, date, zone, stepMinutes) {
                return new Promise(resolve => {
                    let loc = checkLocation(location), step = checkStep(stepMinutes);
                    zone = zone || Time.DEFAULT_ZONE;
                    let ref = referenceDays(loc, Time.parseDate(date).year, zone);
                    resolve(wrapPaths(loc, zone, step, [
                        pathJson('selected', loc, date, zone, step),
                        pathJson('longest', loc, ref.longest, zone, step),
                        pathJson('shortest', loc, ref.shortest, zone, step),
                        pathJson('equinox', loc, ref.equinox, zone, step)
                    ], [EQUINOX_NOTE]));
                });
            },

            times(location, date, zone) {
                return new Promise(resolve => {
                    let loc = checkLocation(location);
                    zone = zone || Time.DEFAULT_ZONE;
                    Time.parseDate(date);
                    resolve({location: loc, zone: zone, date: date, horizonDeg: HORIZON_DEG,
                        sunTimes: sunTimesJson(sunTimesMs(loc, date, zone), zone)});
                });
            }
        };
    }

    let api = {createLocalProvider: createLocalProvider, HORIZON_DEG: HORIZON_DEG, PATH_KINDS: PATH_KINDS};

    root.HeliosSunProvider = api;
    if (typeof module !== 'undefined' && module.exports)
        module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
