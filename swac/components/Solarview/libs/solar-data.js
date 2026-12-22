/*
 * Daten für Solarview aus SmartData (ohne DOM, in Node getestet).
 *
 * - Standort des Geräts aus tbl_location, Reihenfolge:
 *     1. Verknüpfung tbl_location_join_oo (oo_id = Gerät, gültig laut valid_from/valid_until)
 *     2. tbl_location mit demselben Namen wie das Gerät
 *     3. Option locationIds: {'<tabelle>': <tbl_location.id>} oder {<geräte-id>: <tbl_location.id>}
 *     4. sonst null: Die Seite fragt Breite und Länge ab
 *   Koordinaten stehen nie im Code, nur die ID eines Eintrags in tbl_location.
 * - Gemessener Sonnenstand: Spalten mit "zenith" bzw. "zenit" im Namen gelten als Zenitwinkel
 *   (Höhe = 90° − Wert); die Option sunAttributes überschreibt das je Spalte.
 *
 * URLs und Datenquelle kommen aus dem SmartData-Adapter des Diagrammkalenders
 * (components/Diagramcalendar/libs/calendar-data.js, buildRecordsUrl).
 */
(function (root) {
    'use strict';

    /*
     * Koordinaten aus tbl_location.coordinates: GeoJSON-Punkt ({type: 'Point', coordinates: [lon, lat, alt]}),
     * als Objekt oder Text, oder WKT ('POINT(lon lat)', auch mit 'SRID=4326;'). Sonst null.
     */
    function parseCoordinates(value) {
        let c = value;
        if (typeof c === 'string') {
            let text = c.trim();
            let wkt = /POINT\s*Z?\s*\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/i.exec(text);
            if (wkt)
                return checkLatLon(Number(wkt[2]), Number(wkt[1]));
            try {
                c = JSON.parse(text);
            } catch (e) {
                return null;
            }
        }
        if (c && c.type === 'Point' && Array.isArray(c.coordinates) && c.coordinates.length >= 2)
            return checkLatLon(Number(c.coordinates[1]), Number(c.coordinates[0]));
        return null;
    }

    function checkLatLon(lat, lon) {
        return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
                ? {latitude: lat, longitude: lon} : null;
    }

    function toLocation(rec, source) {
        let c = rec ? parseCoordinates(rec.coordinates) : null;
        if (!c)
            return null;
        return {id: rec.id, name: rec.name || ('tbl_location ' + rec.id), latitude: c.latitude, longitude: c.longitude,
            source: source, locationId: rec.id};
    }

    /*
     * Gültige Verknüpfung zum Zeitpunkt now: valid_from leer oder ≤ now, valid_until leer oder > now.
     * Bei mehreren die mit dem spätesten valid_from (bzw. der höchsten id).
     */
    function pickJoin(joins, now) {
        let t = v => v === null || v === undefined || v === '' ? null : Date.parse(v);
        let valid = (joins || []).filter(j => {
            let from = t(j.valid_from), until = t(j.valid_until);
            return (from === null || isNaN(from) || from <= now) && (until === null || isNaN(until) || until > now);
        });
        valid.sort((a, b) => (t(b.valid_from) || 0) - (t(a.valid_from) || 0) || (b.id || 0) - (a.id || 0));
        return valid[0] || null;
    }

    /*
     * Art einer Messwert-Spalte für den Sonnenstand: 'zenith', 'elevation' oder null.
     * sunAttributes[name] ('zenith' | 'elevation' | 'none') hat Vorrang vor der Erkennung am Namen.
     */
    function sunAttributeKind(name, sunAttributes) {
        let o = sunAttributes ? sunAttributes[name] : undefined;
        if (o === 'zenith' || o === 'elevation')
            return o;
        if (o === 'none' || o === null || o === false)
            return null;
        return /zenit/i.test(String(name || '')) ? 'zenith' : null;
    }

    /* Gemessene Sonnenhöhe in Grad aus einem Messwert der Art kind. */
    function measuredElevation(value, kind) {
        if (typeof value !== 'number' || !Number.isFinite(value))
            return null;
        if (kind === 'zenith')
            return 90 - value;
        if (kind === 'elevation')
            return value;
        return null;
    }

    /*
     * @param {Object} adapter SmartData-Adapter (buildRecordsUrl) aus calendar-data.js
     * @param {Function} [fetchJson] url -> Promise<json> (Standard: fetch)
     */
    function createSolarData(adapter, fetchJson) {
        fetchJson = fetchJson || async function (url) {
            let res = await fetch(url, {headers: {Accept: 'application/json'}, credentials: 'same-origin'});
            if (!res.ok)
                throw new Error('SmartData antwortet mit HTTP ' + res.status);
            let text = await res.text();
            return text ? JSON.parse(text) : {};
        };

        async function list(table, filters, extra) {
            let url = adapter.buildRecordsUrl(table, Object.assign({filters: filters}, extra || {}));
            let json = await fetchJson(url);
            return json.records || [];
        }

        async function locationById(id, source) {
            if (id === null || id === undefined || id === '')
                return null;
            let rows = await list('tbl_location', ['id,eq,' + encodeURIComponent(id)], {size: 1});
            return toLocation(rows[0], source);
        }

        /*
         * Standort eines Geräts {id, name} der Tabelle collection.
         * Fehler einzelner Schritte (z. B. Tabelle fehlt) führen zum nächsten Schritt.
         * @returns {Promise<Object|null>} {id, name, latitude, longitude, source: 'join'|'name'|'option', locationId}
         */
        async function resolveLocation(device, collection, options) {
            options = options || {};
            let now = options.now || Date.now();
            let steps = [];
            if (device && device.id !== undefined && device.id !== null) {
                steps.push(async () => {
                    let join = pickJoin(await list('tbl_location_join_oo', ['oo_id,eq,' + encodeURIComponent(device.id)]), now);
                    return join ? locationById(join.loc_id, 'join') : null;
                });
            }
            if (device && device.name) {
                steps.push(async () => {
                    let rows = await list('tbl_location', ['name,eq,' + encodeURIComponent(device.name)], {size: 1});
                    return toLocation(rows[0], 'name');
                });
            }
            let ids = options.locationIds || {};
            let optionId = ids[collection] !== undefined ? ids[collection] : (device ? ids[device.id] : undefined);
            if (optionId !== undefined)
                steps.push(() => locationById(optionId, 'option'));
            for (let step of steps) {
                try {
                    let loc = await step();
                    if (loc)
                        return loc;
                } catch (e) {
                    // nächster Schritt
                }
            }
            return null;
        }

        return {resolveLocation: resolveLocation, list: list};
    }

    let api = {
        createSolarData: createSolarData,
        parseCoordinates: parseCoordinates,
        pickJoin: pickJoin,
        sunAttributeKind: sunAttributeKind,
        measuredElevation: measuredElevation
    };

    root.HeliosSolarData = api;
    if (typeof module !== 'undefined' && module.exports)
        module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
