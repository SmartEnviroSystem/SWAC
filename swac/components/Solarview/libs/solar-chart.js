/*
 * Rechenteil der Solarview-Diagramme (SVG wie im Mockup), ohne DOM, in Node getestet.
 * Übernommen aus solarview-concept/mockup/js/mockup.js und an die Bahnpunkte im Format der
 * SmartPhysics-API angepasst ({utc, azimuthDeg, elevationDeg, apparentElevationDeg}).
 */
(function (root) {
    'use strict';

    // Polardiagramm: Mittelpunkt und Radius im viewBox 0 0 400 400; Rand = Horizont, Mitte = Zenit
    const POLAR = {cx: 200, cy: 200, r: 165};

    function polarXY(az, elev) {
        let r = POLAR.r * (90 - Math.max(0, elev)) / 90;
        let a = az * Math.PI / 180;
        return {x: POLAR.cx + r * Math.sin(a), y: POLAR.cy - r * Math.cos(a)};
    }

    /* Bahnpunkte der API -> {ms, azimuthDeg, elevationDeg, apparentElevationDeg} */
    function withMs(points) {
        return points.map(p => ({ms: Date.parse(p.utc), azimuthDeg: p.azimuthDeg, elevationDeg: p.elevationDeg,
            apparentElevationDeg: p.apparentElevationDeg}));
    }

    /* Übergang über den Horizont zwischen zwei Punkten (scheinbare Höhe 0°), Azimut über Norden richtig */
    function crossing(a, b) {
        let f = a.apparentElevationDeg / (a.apparentElevationDeg - b.apparentElevationDeg);
        let da = ((b.azimuthDeg - a.azimuthDeg + 540) % 360) - 180;
        return {azimuthDeg: (a.azimuthDeg + f * da + 360) % 360, apparentElevationDeg: 0, ms: a.ms + f * (b.ms - a.ms)};
    }

    /* Teilstücke über dem Horizont, an den Rändern auf 0° interpoliert (für das Polardiagramm). */
    function aboveSegments(points) {
        let segs = [], cur = null;
        for (let i = 0; i < points.length; i++) {
            let p = points[i], prev = points[i - 1];
            let up = p.apparentElevationDeg >= 0;
            if (up && !cur) {
                cur = [];
                if (prev)
                    cur.push(crossing(prev, p));
            }
            if (up) {
                cur.push(p);
            } else if (cur) {
                cur.push(crossing(prev, p));
                segs.push(cur);
                cur = null;
            }
        }
        if (cur)
            segs.push(cur);
        return segs;
    }

    /* Nachtbereiche [vonMinute, bisMinute] eines Tages (Sonne unter dem Horizont). */
    function nightRuns(points, dayStart, dayMinutes) {
        let runs = [], from = null;
        points.forEach((p, i) => {
            let night = p.apparentElevationDeg < 0;
            let minute = Math.round((p.ms - dayStart) / 60000);
            if (night && from === null)
                from = i === 0 ? 0 : minute;
            if (!night && from !== null) {
                runs.push([from, minute]);
                from = null;
            }
        });
        if (from !== null)
            runs.push([from, dayMinutes]);
        return runs;
    }

    /* y-Achse der Sonnenhöhe in 15°-Schritten, mindestens −10° … 15°. */
    function elevationAxis(values) {
        let lo = Math.min(...values), hi = Math.max(...values);
        let min = Math.max(-90, Math.floor(Math.min(-10, lo) / 15) * 15);
        let max = Math.min(90, Math.ceil(Math.max(15, hi) / 15) * 15);
        let ticks = [];
        for (let v = min; v <= max; v += 15)
            ticks.push(v);
        return {min: min, max: max, ticks: ticks};
    }

    /* y-Achse für Messwerte: „runde“ Schrittweite, etwa 4–6 Striche, 0 eingeschlossen wenn nah. */
    function valueAxis(values) {
        let finite = values.filter(v => Number.isFinite(v));
        if (!finite.length)
            return {min: 0, max: 1, ticks: [0, 1]};
        let lo = Math.min(...finite), hi = Math.max(...finite);
        if (lo > 0 && lo < (hi - lo))
            lo = 0;
        if (hi === lo)
            hi = lo + 1;
        let raw = (hi - lo) / 5, mag = Math.pow(10, Math.floor(Math.log10(raw)));
        let step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => s >= raw);
        let min = Math.floor(lo / step) * step, max = Math.ceil(hi / step) * step;
        let ticks = [];
        for (let v = min; v <= max + step / 2; v += step)
            ticks.push(Number(v.toPrecision(10)));
        return {min: min, max: max, ticks: ticks};
    }

    /* Farbe des Bewölkungsindex k: dunkelgrau (bedeckt) -> hellblau -> hellgelb (klar). */
    function kColor(k) {
        let stops = [[0, [154, 163, 184]], [0.6, [207, 230, 255]], [1, [255, 241, 196]]];
        let x = Math.max(0, Math.min(1, k));
        for (let i = 1; i < stops.length; i++) {
            if (x <= stops[i][0]) {
                let a = stops[i - 1], b = stops[i], f = (x - a[0]) / (b[0] - a[0]);
                return 'rgb(' + a[1].map((c, j) => Math.round(c + f * (b[1][j] - c))).join(',') + ')';
            }
        }
        return 'rgb(255,241,196)';
    }

    /* Spalte mit Globalstrahlung auf die waagerechte Fläche: Name ghi (auch als Teil, z. B. ghi_avg). */
    function isGhi(name) {
        return /(^|_)ghi($|_)/i.test(String(name || ''));
    }

    /*
     * Einstrahlung gegen Clear-Sky (Haurwitz) und Sonnenhöhe:
     *   k = Messwert / Clear-Sky nur bei ghi und Sonne über 5° (sonst null)
     *   unplausibel: über 20 W/m², während die Sonne mehr als 2° unter dem Horizont steht,
     *                oder (nur ghi) k > 1,3
     */
    function radiationCheck(value, elevationDeg, clearSky, ghi) {
        let k = ghi && elevationDeg > 5 && clearSky > 0 ? value / clearSky : null;
        let bad = (value > 20 && elevationDeg < -2) || (k !== null && k > 1.3);
        return {k: k, bad: bad};
    }

    /* Wert einer Größe zur Minute, linear zwischen Bahnpunkten {minute, value}; Winkel optional über Norden. */
    function interpolate(points, minute, angle) {
        if (!points.length)
            return null;
        if (minute <= points[0].minute)
            return points[0].value;
        for (let i = 1; i < points.length; i++) {
            if (points[i].minute >= minute) {
                let a = points[i - 1], b = points[i];
                let f = (minute - a.minute) / (b.minute - a.minute);
                if (!angle)
                    return a.value + (b.value - a.value) * f;
                let d = ((b.value - a.value + 540) % 360) - 180;
                return (a.value + d * f + 360) % 360;
            }
        }
        return points[points.length - 1].value;
    }

    /* Messpunkte {minutes, value} in Linienstücke teilen: Lücke, wenn der Abstand > maxGap Minuten. */
    function splitAtGaps(points, maxGap) {
        let segs = [], cur = [];
        for (let i = 0; i < points.length; i++) {
            if (cur.length && points[i].minutes - points[i - 1].minutes > maxGap) {
                segs.push(cur);
                cur = [];
            }
            cur.push(points[i]);
        }
        if (cur.length)
            segs.push(cur);
        return segs;
    }

    /*
     * Blickrichtung des Handys in Grad ab Norden (im Uhrzeigersinn) aus einem deviceorientation-Ereignis.
     * iOS liefert webkitCompassHeading, Android alpha (gegen den Uhrzeigersinn, nur mit absolute = true ab Norden).
     * screenAngle: Drehung des Bildschirms (Querformat). Ohne verwertbaren Sensorwert: null.
     * Einfacher Stand: gilt für ein etwa waagerecht gehaltenes Handy.
     */
    function compassHeading(evt, screenAngle) {
        let heading = null;
        if (Number.isFinite(evt.webkitCompassHeading))
            heading = evt.webkitCompassHeading;
        else if (evt.absolute === true && Number.isFinite(evt.alpha))
            heading = 360 - evt.alpha;
        return heading === null ? null : (heading + (screenAngle || 0) + 720) % 360;
    }

    /*
     * Wohin muss man sich zur Sonne drehen? Blickrichtung und Azimut in Grad ab Norden.
     * side: 'ahead' (Abweichung unter 10°), 'right' oder 'left'; degrees: Betrag, ganze Grad (0–180).
     */
    function sunTurn(azimuth, heading) {
        let diff = ((azimuth - heading) % 360 + 540) % 360 - 180;
        return {side: Math.abs(diff) < 10 ? 'ahead' : diff > 0 ? 'right' : 'left', degrees: Math.round(Math.abs(diff))};
    }

    let api = {
        compassHeading: compassHeading,
        sunTurn: sunTurn,
        POLAR: POLAR, polarXY: polarXY, withMs: withMs, crossing: crossing, aboveSegments: aboveSegments,
        nightRuns: nightRuns, elevationAxis: elevationAxis, valueAxis: valueAxis, kColor: kColor, isGhi: isGhi,
        radiationCheck: radiationCheck, interpolate: interpolate, splitAtGaps: splitAtGaps
    };

    root.HeliosSolarChart = api;
    if (typeof module !== 'undefined' && module.exports)
        module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
