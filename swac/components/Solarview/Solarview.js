import SWAC from '../../swac.js';
import View from '../../View.js';
import Msg from '../../Msg.js';
import Solarview_de from './langs/de.js';

/**
 * Solarview: Sonnenstand berechnet und gemessen (Ticket #56, HELIOS Team 2).
 *
 * Einbindung:
 *   <div id="solarview" swa="Solarview FROM {{data_collection}} OPTIONS solarview_options"></div>
 *
 * - FROM nennt die Messwert-Tabelle des Geräts (oo_change setzt ?data_collection=).
 * - Standort aus tbl_location (Verknüpfung, gleicher Name, Option locationIds, sonst Eingabe).
 * - Sonnenstand über libs/sun-provider.js: heute SunCalc im Browser, mit derselben Schnittstelle
 *   wie die geplante REST-API SmartPhysics (solarview-concept/API.md).
 * - Messwerte über den SmartData-Adapter des Diagrammkalenders (gleiche Zeitregeln: ts ohne Zone
 *   ist Ortszeit der Option dataTimeZone, Standard wie timeZone). Namen aus der Sprachdatei.
 * - Diagramme mit Chart.js aus components/Charts/libs.
 */
export default class Solarview extends View {

    constructor(options = {}) {
        super(options);
        this.name = 'Solarview';
        this.desc.text = 'Sonnenstand eines Standorts: Sonnenbahn (Azimut/Höhe) mit Vergleichstagen, Höhe über die Zeit, '
                + 'berechnete Werte (Höhe, Azimut, Auf-/Untergang, Clear-Sky) und Messwerte des Geräts im Vergleich.';
        this.desc.developers = 'HELIOS Team 2 (HSBI, Web Engineering)';
        this.desc.license = 'GNU Lesser General Public License';

        let lib = SWAC.config.swac_root + 'components/Solarview/libs/';
        let cal = SWAC.config.swac_root + 'components/Diagramcalendar/libs/';
        let chart = SWAC.config.swac_root + 'components/Charts/libs/chartjs/';
        // Reihenfolge wichtig: SWAC lädt nacheinander
        this.desc.depends[0] = {name: 'SunCalc', path: lib + 'vendor/suncalc.js',
            desc: 'SunCalc 2.1.4 (BSD-2-Lizenz), Sonnenstand und Sonnenzeiten.'};
        this.desc.depends[1] = {name: 'solar-time.js', path: lib + 'solar-time.js',
            desc: 'Ortszeit/UTC, MEZ/MESZ, Himmelsrichtung, Clear-Sky.'};
        this.desc.depends[2] = {name: 'sun-provider.js', path: lib + 'sun-provider.js',
            desc: 'Sonnenstand mit der Schnittstelle der geplanten SmartPhysics-API.'};
        this.desc.depends[3] = {name: 'calendar-config.js', path: cal + 'calendar-config.js',
            desc: 'Einheiten und Farben bekannter Messwerte (aus dem Diagrammkalender).'};
        this.desc.depends[4] = {name: 'calendar-logic.js', path: cal + 'calendar-logic.js',
            desc: 'Zeitstempel ohne Zone, Tageszuordnung, Namen aus der Sprachdatei (aus dem Diagrammkalender).'};
        this.desc.depends[5] = {name: 'calendar-data.js', path: cal + 'calendar-data.js',
            desc: 'SmartData-Adapter (aus dem Diagrammkalender).'};
        this.desc.depends[6] = {name: 'solar-data.js', path: lib + 'solar-data.js',
            desc: 'Standort aus tbl_location, gemessener Sonnenstand.'};
        this.desc.depends[7] = {name: 'Chart.js', path: chart + 'Chart.min.js', desc: 'Diagramme.'};

        this.desc.templates[0] = {name: 'solarview', style: 'solarview', desc: 'Auswahl, zwei Diagramme, Werte.'};

        let defaults = [
            ['timeZone', 'Europe/Berlin', 'Zeitzone für Datum, Uhrzeit und Anzeige (MEZ/MESZ automatisch).', 'Europe/Berlin'],
            ['dataTimeZone', null, 'Zeitzone von Zeitstempeln OHNE Zone (null = wie timeZone; HELIOS speichert deutsche Ortszeit).', 'UTC'],
            ['stepMinutes', 10, 'Punktabstand der berechneten Bahnen in Minuten (1–120).', 10],
            ['timeStep', 5, 'Schrittweite des Uhrzeit-Reglers in Minuten.', 5],
            ['showCompare', true, 'Vergleichstage (längster, kürzester, mittlerer Tag) anzeigen.', true],
            ['attributes', [], 'Vorausgewählte Messwerte. Leer = erste Einstrahlung (W/m²) und alle Zenit-Spalten.', ['bestrahlung_solms57sh_a']],
            ['sunAttributes', {}, 'Art einer Spalte für den Sonnenstand: "zenith" (Höhe = 90° − Wert), "elevation" oder "none". '
                        + 'Ohne Eintrag gelten Spalten mit "zenith"/"zenit" im Namen als Zenit.', {zenith_solms57sh_a: 'zenith'}],
            ['locationIds', {}, 'tbl_location.id je Tabelle oder Geräte-ID, falls weder Verknüpfung noch gleicher Name passt.',
                {rosenheim_th_suntracker: 206}],
            ['attributeMeta', {}, 'Einheit, Farbe, Name je Messwert (ergänzt calendar-config.js), auch "<tabelle>.<attribut>".', {}],
            ['clearSky', true, 'Clear-Sky-Einstrahlung (Haurwitz) anzeigen.', true],
            ['sunSource', 'local', 'Quelle des Sonnenstands: "local" (SunCalc im Browser). Später "smartphysics" (REST).', 'local'],
            ['deviceTable', 'tbl_observedobject', 'Tabelle mit den Geräten (Spalten name, data_collection).', 'tbl_observedobject'],
            ['autoSelectFirstDevice', true, 'Ohne gültiges FROM das erste Gerät aus deviceTable verwenden.', true],
            ['syncUrl', true, 'Datum, Uhrzeit, Messwerte und manuelle Koordinaten in die URL schreiben.', true]
        ];
        defaults.forEach(([name, value, desc, example], index) => {
            this.desc.opts[index] = {name: name, desc: desc, example: example};
            if (typeof options[name] === 'undefined')
                this.options[name] = value;
        });
        if (typeof options.showWhenNoData === 'undefined')
            this.options.showWhenNoData = true;

        this.desc.funcs[0] = {name: 'showDate', desc: 'Zeigt einen Tag an.', params: [{name: 'date', desc: 'JJJJ-MM-TT'}]};

        this.state = {
            collection: null, device: null, location: null, adapter: null,
            available: [], metas: {}, attrs: [],
            date: null, minute: 0, day: null, compare: null, series: {}, requestNo: 0
        };
        this.charts = {path: null, time: null};
    }

    // ------------------------------------------------------------------ Hilfen

    t(key, vars) {
        let dict = SWAC.lang && SWAC.lang.dict ? SWAC.lang.dict.Solarview : null;
        let text = dict && typeof dict[key] !== 'undefined' ? dict[key] : Solarview_de[key];
        if (typeof text !== 'string')
            return key;
        for (let name of Object.keys(vars || {}))
            text = text.split('%' + name + '%').join(vars[name]);
        return text;
    }

    lang() {
        return String(this.t('locale')).startsWith('en') ? 'en' : 'de';
    }

    zone() {
        return this.options.timeZone || this.Time.DEFAULT_ZONE;
    }

    dataZone() {
        return this.options.dataTimeZone || this.zone();
    }

    num(value, digits) {
        if (typeof value !== 'number' || !Number.isFinite(value))
            return '–';
        return value.toLocaleString(this.t('locale'), {minimumFractionDigits: digits, maximumFractionDigits: digits});
    }

    deg(value, digits = 1) {
        return this.num(value, digits) + '°';
    }

    // Uhrzeit mit Zonenname, z. B. "05:02 MESZ"
    clock(ms) {
        return ms === null || ms === undefined ? '–' : this.Time.localTime(ms, this.zone()) + ' ' + this.Time.zoneName(ms, this.zone(), this.t('locale'));
    }

    germanDate(date) {
        let p = this.Time.parseDate(date);
        return new Date(Date.UTC(p.year, p.month - 1, p.day)).toLocaleDateString(this.t('locale'), {timeZone: 'UTC'});
    }

    el_(tag, className, text) {
        let elem = document.createElement(tag);
        if (className)
            elem.className = className;
        if (text !== undefined && text !== null)
            elem.textContent = text;
        return elem;
    }

    msAt(minute) {
        return this.state.day.start + minute * 60000;
    }

    // ------------------------------------------------------------------ Start

    async init() {
        this.Time = window.HeliosSolarTime;
        this.Logic = window.HeliosCalendarLogic;
        this.Data = window.HeliosSmartData;
        this.SolarData = window.HeliosSolarData;
        if (!this.Time || !this.Logic || !this.Data || !this.SolarData || !window.HeliosSunProvider || !window.Chart) {
            Msg.error('Solarview', 'Bibliotheken aus libs/ wurden nicht geladen.', this.requestor);
            return;
        }
        // Später: sunSource 'smartphysics' -> createRemoteProvider('/SmartPhysics/smartphysics/') mit denselben Methoden
        this.sun = window.HeliosSunProvider.createLocalProvider(window.SunCalc);
        this.collectElements();
        this.bindEvents();

        let from = this.requestor.fromName;
        let valid = typeof from === 'string' && from && from !== 'none' && !from.includes('{{') && !from.startsWith('[');
        if (valid) {
            this.state.collection = from;
            // SWAC lädt über FROM nur einen Datensatz; die Messwerte holt die Komponente selbst
            this.requestor.fromWheres = {size: '1'};
        } else {
            this.requestor.fromName = 'none';
        }

        let params = new URLSearchParams(window.location.search);
        let date = this.options.syncUrl ? params.get('date') : null;
        try {
            this.Time.parseDate(date);
        } catch (e) {
            date = this.Time.localDate(Date.now(), this.zone());
        }
        this.state.date = date;
        this.state.urlTime = this.options.syncUrl ? params.get('time') : null;
        this.state.urlAttrs = this.options.syncUrl && params.get('attrs') ? params.get('attrs').split(',') : null;
        let lat = this.options.syncUrl ? this.parseNumber(params.get('lat')) : null;
        let lon = this.options.syncUrl ? this.parseNumber(params.get('lon')) : null;
        this.state.manual = lat !== null && lon !== null ? {lat: lat, lon: lon} : null;
        this.el.compare.checked = this.options.showCompare !== false;

        try {
            await this.loadDevice();
        } catch (err) {
            this.showMessage(this.t('loaderror') + ': ' + err.message);
        }
        await this.loadDay(true);
    }

    collectElements() {
        let q = sel => this.requestor.querySelector(sel);
        this.el = {
            device: q('.sv-device'), location: q('.sv-location'), locationEdit: q('.sv-location-edit'),
            manual: q('.sv-manual'), lat: q('.sv-lat'), lon: q('.sv-lon'), manualHint: q('.sv-manual-hint'),
            date: q('.sv-date'), prev: q('.sv-prev'), next: q('.sv-next'), today: q('.sv-today'),
            time: q('.sv-time'), timeOut: q('.sv-time-out'), now: q('.sv-now'), timeHint: q('.sv-time-hint'),
            compare: q('.sv-compare'), attrs: q('.sv-attrs'), message: q('.sv-message'),
            pathCanvas: q('.sv-chart-path'), timeCanvas: q('.sv-chart-time'),
            at: q('.sv-at'), computed: q('.sv-computed'), measured: q('.sv-measured'), status: q('.sv-status')
        };
        this.el.prev.title = this.t('prevday');
        this.el.next.title = this.t('nextday');
    }

    bindEvents() {
        this.el.date.addEventListener('change', () => {
            if (this.el.date.value)
                this.showDate(this.el.date.value);
        });
        this.el.prev.addEventListener('click', () => this.showDate(this.Time.addDays(this.state.date, -1)));
        this.el.next.addEventListener('click', () => this.showDate(this.Time.addDays(this.state.date, 1)));
        this.el.today.addEventListener('click', () => this.showDate(this.Time.localDate(Date.now(), this.zone())));
        this.el.now.addEventListener('click', () => this.goToNow());
        this.el.time.addEventListener('input', () => this.setMinute(Number(this.el.time.value)));
        this.el.compare.addEventListener('change', () => this.renderPathChart());
        this.el.attrs.addEventListener('change', () => this.onAttrToggle());
        this.el.locationEdit.addEventListener('click', () => {
            this.el.manual.hidden = !this.el.manual.hidden;
            if (!this.el.manual.hidden && this.state.location) {
                this.el.lat.value = this.state.location.latitude;
                this.el.lon.value = this.state.location.longitude;
            }
        });
        this.el.manual.addEventListener('submit', evt => {
            evt.preventDefault();
            this.applyManualLocation();
        });
    }

    parseNumber(text) {
        if (text === null || text === undefined || String(text).trim() === '')
            return null;
        let n = Number(String(text).trim().replace(',', '.'));
        return Number.isFinite(n) ? n : null;
    }

    // ------------------------------------------------------------------ Gerät, Standort, Messwerte

    async loadDevice() {
        let st = this.state;
        let defaults = window.HeliosCalendarConfig || {};
        let adapterFor = collection => this.Data.createAdapter({
            datasource: this.Data.pickDatasource(SWAC.config.datasources, collection) || undefined,
            attributes: Object.assign({}, defaults.attributes, this.options.attributeMeta || {}),
            timeZone: this.zone(),
            dataTimeZone: this.dataZone(),
            deviceTable: this.options.deviceTable
        });
        st.adapter = adapterFor(st.collection || this.options.deviceTable);
        let devices = await st.adapter.fetchDevices();
        if (!st.collection && this.options.autoSelectFirstDevice && devices.length > 0) {
            st.collection = devices[0].data_collection;
            st.adapter = adapterFor(st.collection);
        }
        st.device = devices.find(d => d.data_collection === st.collection) || null;
        this.el.device.textContent = st.device ? st.device.name : (st.collection || this.t('nodevice'));
        this.el.device.title = st.collection || '';

        // Messwerte der Tabelle mit Namen aus der Sprachdatei (wie im Diagrammkalender)
        if (st.collection) {
            let info = await st.adapter.describeCollection(st.collection);
            st.available = info.timeAttr ? info.measurements : [];
            let translate = id => SWAC.lang && typeof SWAC.lang.getTranslationForId === 'function' ? SWAC.lang.getTranslationForId(id) : null;
            st.available.forEach((attr, index) => {
                let meta = st.adapter.getAttributeMeta(attr, index, st.collection);
                meta.label = this.Logic.resolveLabel(attr, st.collection, this.options.attributeMeta, translate);
                meta.sunKind = this.SolarData.sunAttributeKind(attr, this.options.sunAttributes);
                st.metas[attr] = meta;
            });
            st.attrs = this.defaultAttributes();
        }
        this.renderAttributeOptions();

        // Standort: manuell aus der URL, sonst aus tbl_location
        if (st.manual) {
            st.location = {id: 'manual', name: this.t('locationmanual'), latitude: st.manual.lat, longitude: st.manual.lon, source: 'manual'};
        } else if (st.device || st.collection) {
            let data = this.SolarData.createSolarData(st.adapter);
            st.location = await data.resolveLocation(st.device, st.collection, {locationIds: this.options.locationIds});
        }
        this.renderLocation();
    }

    defaultAttributes() {
        let st = this.state;
        let wanted = st.urlAttrs || this.options.attributes || [];
        let picked = wanted.filter(a => st.available.includes(a));
        if (picked.length > 0)
            return picked;
        // Standard: erste Einstrahlung (W/m²) und alle Spalten mit gemessenem Sonnenstand
        let radiation = st.available.find(a => st.metas[a].unit === 'W/m²');
        return st.available.filter(a => a === radiation || st.metas[a].sunKind);
    }

    renderAttributeOptions() {
        let st = this.state;
        let fragment = document.createDocumentFragment();
        if (st.collection && st.available.length === 0)
            fragment.appendChild(this.el_('span', 'sv-label', this.t('nomeasurements')));
        for (let attr of st.available) {
            let meta = st.metas[attr];
            let label = this.el_('label', 'sv-attr');
            label.title = attr;
            let input = this.el_('input', 'uk-checkbox');
            input.type = 'checkbox';
            input.value = attr;
            input.checked = st.attrs.includes(attr);
            let swatch = this.el_('span', 'sv-swatch');
            swatch.style.background = meta.color;
            label.append(input, swatch, document.createTextNode(meta.unit ? meta.label + ' (' + meta.unit + ')' : meta.label));
            fragment.appendChild(label);
        }
        this.el.attrs.replaceChildren(fragment);
    }

    onAttrToggle() {
        this.state.attrs = [...this.el.attrs.querySelectorAll('input:checked')].map(i => i.value);
        this.loadDay(false);
    }

    renderLocation() {
        let loc = this.state.location;
        if (!loc) {
            this.el.location.textContent = '–';
            this.el.manual.hidden = false;
            this.showMessage(this.t('nolocation') + ': ' + this.t('nolocationtext'));
            return;
        }
        let source = {join: 'locationjoin', name: 'locationname', option: 'locationoption'}[loc.source];
        this.el.location.textContent = loc.name;
        this.el.location.title = source ? this.t(source, {id: loc.locationId}) : this.t('locationmanual');
    }

    applyManualLocation() {
        let lat = this.parseNumber(this.el.lat.value), lon = this.parseNumber(this.el.lon.value);
        if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
            this.el.manualHint.textContent = this.t('invalidlocation');
            return;
        }
        this.el.manualHint.textContent = '';
        this.el.manual.hidden = true;
        this.state.manual = {lat: lat, lon: lon};
        this.state.location = {id: 'manual', name: this.t('locationmanual'), latitude: lat, longitude: lon, source: 'manual'};
        this.renderLocation();
        this.clearMessage();
        this.loadDay(false);
    }

    // ------------------------------------------------------------------ Tag laden

    showDate(date) {
        try {
            this.Time.parseDate(date);
        } catch (e) {
            return;
        }
        let keepClock = this.state.day ? this.Time.localTime(this.msAt(this.state.minute), this.zone()) : null;
        this.state.date = date;
        this.state.urlTime = keepClock;
        this.loadDay(true);
    }

    goToNow() {
        let now = Date.now();
        let today = this.Time.localDate(now, this.zone());
        if (today !== this.state.date) {
            this.state.date = today;
            this.state.urlTime = this.Time.localTime(now, this.zone());
            this.loadDay(true);
            return;
        }
        this.setMinute(this.snap((now - this.state.day.start) / 60000));
    }

    snap(minute) {
        let step = this.options.timeStep || 5;
        let max = this.state.day.minutes - step;
        return Math.max(0, Math.min(max, Math.round(minute / step) * step));
    }

    // Uhrzeit HH:MM (Ortszeit) -> Minuten seit Tagesbeginn; Hinweis an den Tagen der Zeitumstellung
    minuteFromClock(clock) {
        let m = /^(\d{1,2}):(\d{2})/.exec(clock || '');
        if (!m)
            return null;
        let r = this.Time.resolveLocalTime(this.state.date, Number(m[1]) * 60 + Number(m[2]), this.zone());
        if (r.kind === 'gap')
            this.showTimeHint(this.t('timegap', {time: m[0], shown: this.clock(r.ms)}));
        else if (r.kind === 'overlap')
            this.showTimeHint(this.t('timeoverlap', {time: m[0], zone: this.Time.zoneName(r.ms, this.zone(), this.t('locale'))}));
        else
            this.showTimeHint('');
        return (r.ms - this.state.day.start) / 60000;
    }

    showTimeHint(text) {
        this.el.timeHint.textContent = text;
        this.el.timeHint.hidden = !text;
    }

    async loadDay(resetTime) {
        let st = this.state;
        let requestNo = ++st.requestNo;
        let b = this.Time.dayBounds(st.date, this.zone());
        st.day = {start: b.start, end: b.end, minutes: Math.round((b.end - b.start) / 60000)};
        this.el.date.value = st.date;
        this.el.time.max = st.day.minutes - (this.options.timeStep || 5);
        this.el.time.step = this.options.timeStep || 5;
        if (resetTime || st.minute === undefined) {
            let minute = this.minuteFromClock(st.urlTime);
            if (minute === null) {
                let now = Date.now();
                minute = now >= b.start && now < b.end ? (now - b.start) / 60000 : 12 * 60;
            }
            st.minute = this.snap(minute);
        }
        st.minute = this.snap(st.minute);
        this.el.time.value = st.minute;

        let jobs = [];
        jobs.push(st.location ? this.sun.compare(st.location, st.date, this.zone(), this.options.stepMinutes) : Promise.resolve(null));
        let attrs = st.attrs.slice();
        jobs.push(st.collection && attrs.length > 0
                ? st.adapter.fetchRange(st.collection, attrs, st.date, this.Time.addDays(st.date, 1))
                : Promise.resolve({records: []}));
        try {
            let [compare, measured] = await Promise.all(jobs);
            if (requestNo !== st.requestNo)
                return;
            st.compare = compare;
            let split = this.Logic.splitByDay(measured.records, attrs, st.adapter ? st.adapter.getTimeAttr() : 'ts', this.zone(), this.dataZone());
            st.series = {};
            for (let attr of attrs)
                st.series[attr] = split[attr].get(st.date) || [];
            if (st.location)
                this.clearMessage();
        } catch (err) {
            if (requestNo !== st.requestNo)
                return;
            st.series = {};
            this.showMessage(this.t('loaderror') + ': ' + err.message);
        }
        this.renderPathChart();
        this.renderTimeChart();
        await this.renderMoment();
        this.renderStatus();
    }

    async setMinute(minute) {
        this.state.minute = this.snap(minute);
        this.el.time.value = this.state.minute;
        this.showTimeHint('');
        await this.renderMoment();
    }

    // Berechnete Bahn des gewählten Tages als {minute, elevation, azimuth}
    selectedPath() {
        let st = this.state;
        if (!st.compare)
            return [];
        let path = st.compare.paths.find(p => p.key === 'selected');
        return path.points.map(p => ({minute: (Date.parse(p.utc) - st.day.start) / 60000, elevation: p.elevationDeg, azimuth: p.azimuthDeg}));
    }

    // Berechnete Höhe zu einer Minute, linear zwischen den Bahnpunkten (funktioniert auch mit REST-Daten)
    elevationAt(path, minute) {
        for (let i = 1; i < path.length; i++) {
            if (path[i].minute >= minute) {
                let a = path[i - 1], b = path[i];
                return a.elevation + (b.elevation - a.elevation) * (minute - a.minute) / (b.minute - a.minute);
            }
        }
        return path.length ? path[path.length - 1].elevation : null;
    }

    // Gemessene Sonnenhöhe eines Zenit-/Höhen-Messwerts als {minute, elevation}
    measuredElevationSeries(attr) {
        let kind = this.state.metas[attr].sunKind;
        return (this.state.series[attr] || [])
                .map(p => ({minute: p.minutes, elevation: this.SolarData.measuredElevation(p.value, kind)}))
                .filter(p => p.elevation !== null);
    }

    // ------------------------------------------------------------------ Diagramme

    renderPathChart() {
        let st = this.state, T = this.Time, lang = this.lang();
        let datasets = [];
        if (st.compare) {
            let styles = {
                selected: {color: '#D55E00', width: 3, dash: []},
                longest: {color: '#E69F00', width: 1.5, dash: [6, 4]},
                shortest: {color: '#0072B2', width: 1.5, dash: [6, 4]},
                equinox: {color: '#009E73', width: 1.5, dash: [2, 3]}
            };
            for (let path of st.compare.paths) {
                if (path.key !== 'selected' && !this.el.compare.checked)
                    continue;
                let label = this.t(path.key === 'selected' ? 'selectedday' : path.key, {date: this.germanDate(path.date)});
                datasets.push({
                    label: label, data: this.pathPoints(path.points), showLine: true, pointRadius: 0,
                    borderColor: styles[path.key].color, backgroundColor: styles[path.key].color,
                    borderWidth: styles[path.key].width, borderDash: styles[path.key].dash, spanGaps: false
                });
            }
        }
        datasets.push({label: this.t('current'), data: [], pointRadius: 7, pointHoverRadius: 8,
            backgroundColor: '#FDB813', borderColor: '#1A1A1D', borderWidth: 1.5, isCurrent: true});
        let config = {
            type: 'scatter',
            data: {datasets: datasets},
            options: {
                animation: false, maintainAspectRatio: false, parsing: false,
                scales: {
                    x: {type: 'linear', min: 0, max: 360, title: {display: true, text: this.t('azimuth')},
                        ticks: {stepSize: 45, callback: v => T.directionTick(v, lang)}, grid: {color: '#eceef5'}},
                    y: {type: 'linear', min: -5, suggestedMax: 70, title: {display: true, text: this.t('elevation') + ' (°)'},
                        grid: {color: ctx => ctx.tick && ctx.tick.value === 0 ? '#5b6270' : '#eceef5'}}
                },
                plugins: {
                    legend: {labels: {usePointStyle: true, pointStyle: 'line'}},
                    tooltip: {callbacks: {label: item => ' ' + item.dataset.label + ': ' + T.compass(item.parsed.x, lang)
                                    + ' ' + this.deg(item.parsed.x) + ', ' + this.deg(item.parsed.y)}}
                }
            }
        };
        this.replaceChart('path', this.el.pathCanvas, config);
    }

    // Bahnpunkte über −5°; Sprung über Norden (Azimut 360 -> 0) unterbricht die Linie
    pathPoints(points) {
        let result = [], prev = null;
        for (let p of points) {
            if (p.elevationDeg < -5) {
                if (prev)
                    result.push({x: null, y: null});
                prev = null;
                continue;
            }
            if (prev && Math.abs(p.azimuthDeg - prev.azimuthDeg) > 180)
                result.push({x: null, y: null});
            result.push({x: p.azimuthDeg, y: p.elevationDeg});
            prev = p;
        }
        return result;
    }

    renderTimeChart() {
        let st = this.state, T = this.Time;
        let path = this.selectedPath();
        let datasets = [{label: this.t('computedelevation'), yAxisID: 'el', data: path.map(p => ({x: p.minute, y: p.elevation})),
            borderColor: '#D55E00', backgroundColor: '#D55E00', borderWidth: 2.5, pointRadius: 0, tension: 0.2}];
        let scales = {
            x: {type: 'linear', min: 0, max: st.day.minutes, title: {display: true, text: this.t('time')},
                ticks: {stepSize: 60, maxRotation: 0, autoSkipPadding: 10, callback: v => T.localTime(this.msAt(v), this.zone()).slice(0, 2)},
                grid: {color: '#eceef5'}},
            el: {type: 'linear', position: 'left', min: -10, suggestedMax: 70, title: {display: true, text: this.t('elevation') + ' (°)'},
                grid: {color: ctx => ctx.tick && ctx.tick.value === 0 ? '#5b6270' : '#eceef5'}}
        };
        // Gemessene Sonnenhöhe (aus Zenit) auf der Höhenachse, andere Messwerte je Einheit rechts
        let axisByUnit = {};
        for (let attr of st.attrs) {
            let meta = st.metas[attr];
            if (meta.sunKind) {
                // dunkle Punkte, damit sie sich von der berechneten Linie abheben
                datasets.push({label: meta.sunKind === 'zenith' ? this.t('measuredelevation', {label: meta.label}) : meta.label,
                    yAxisID: 'el', data: this.measuredElevationSeries(attr).map(p => ({x: p.minute, y: p.elevation})),
                    borderColor: '#1A1A1D', backgroundColor: '#1A1A1D', borderWidth: 0, pointRadius: 2.5, showLine: false});
                continue;
            }
            let unit = meta.unit || meta.label;
            if (!axisByUnit[unit]) {
                axisByUnit[unit] = 'm' + Object.keys(axisByUnit).length;
                scales[axisByUnit[unit]] = {type: 'linear', position: 'right', title: {display: true, text: unit},
                    grid: {drawOnChartArea: false}};
            }
            datasets.push({label: meta.unit ? meta.label + ' (' + meta.unit + ')' : meta.label, yAxisID: axisByUnit[unit], attr: attr,
                data: (st.series[attr] || []).map(p => ({x: p.minutes, y: p.value})),
                borderColor: meta.color, backgroundColor: meta.color, borderWidth: 1.5, pointRadius: 0, spanGaps: false});
        }
        if (this.options.clearSky && axisByUnit['W/m²']) {
            datasets.push({label: this.t('clearsky') + ' (W/m²)', yAxisID: axisByUnit['W/m²'], borderDash: [5, 4],
                data: path.map(p => ({x: p.minute, y: T.clearSkyHaurwitz(p.elevation)})),
                borderColor: '#5b6270', backgroundColor: '#5b6270', borderWidth: 1.5, pointRadius: 0});
        }
        datasets.push({label: this.t('current'), yAxisID: 'el', data: [], pointRadius: 7, pointHoverRadius: 8, showLine: false,
            backgroundColor: '#FDB813', borderColor: '#1A1A1D', borderWidth: 1.5, isCurrent: true});
        let config = {
            type: 'line',
            data: {datasets: datasets},
            options: {
                animation: false, maintainAspectRatio: false, parsing: false,
                interaction: {mode: 'nearest', axis: 'x', intersect: false},
                scales: scales,
                plugins: {
                    legend: {labels: {usePointStyle: true, pointStyle: 'line'}},
                    tooltip: {callbacks: {
                            title: items => items.length ? this.clock(this.msAt(items[0].parsed.x)) : '',
                            label: item => ' ' + item.dataset.label + ': ' + this.num(item.parsed.y, 1)
                        }}
                }
            }
        };
        this.replaceChart('time', this.el.timeCanvas, config);
    }

    replaceChart(key, canvas, config) {
        if (this.charts[key])
            this.charts[key].destroy();
        this.charts[key] = new window.Chart(canvas.getContext('2d'), config);
    }

    // ------------------------------------------------------------------ Zeitpunkt

    async renderMoment() {
        let st = this.state;
        let ms = this.msAt(st.minute);
        this.el.timeOut.textContent = this.clock(ms);
        this.el.at.textContent = this.germanDate(st.date) + ', ' + this.clock(ms);
        this.updateUrl();
        let pos = st.location ? await this.sun.position(st.location, ms, this.zone()) : null;
        // Punkt in beiden Diagrammen
        for (let key of ['path', 'time']) {
            let chart = this.charts[key];
            if (!chart)
                continue;
            let ds = chart.data.datasets.find(d => d.isCurrent);
            ds.data = pos ? [key === 'path' ? {x: pos.azimuthDeg, y: pos.elevationDeg} : {x: st.minute, y: pos.elevationDeg}] : [];
            chart.update('none');
        }
        this.renderComputed(pos);
        this.renderMeasured(pos);
    }

    renderComputed(pos) {
        let st = this.state, rows = [];
        if (pos && st.compare) {
            let times = st.compare.paths.find(p => p.key === 'selected').sunTimes;
            let at = iso => iso ? this.clock(Date.parse(iso)) : '–';
            rows.push([this.t('elevation'), this.deg(pos.elevationDeg, 2)]);
            rows.push([this.t('azimuth'), this.deg(pos.azimuthDeg, 1) + ' ' + this.Time.compass(pos.azimuthDeg, this.lang())]);
            if (times.dayType === 'NORMAL') {
                rows.push([this.t('sunrise'), at(times.sunrise)]);
                rows.push([this.t('sunset'), at(times.sunset)]);
            } else {
                rows.push([this.t('sunrise') + ' / ' + this.t('sunset'), this.t(times.dayType === 'POLAR_DAY' ? 'polarday' : 'polarnight')]);
            }
            rows.push([this.t('daylength'), times.dayLength.slice(0, 5) + ' h']);
            if (this.options.clearSky)
                rows.push([this.t('clearsky'), this.num(this.Time.clearSkyHaurwitz(pos.elevationDeg), 0) + ' W/m²', this.t('clearskyhint')]);
        }
        this.renderValues(this.el.computed, rows);
    }

    renderMeasured(pos) {
        let st = this.state, rows = [];
        let path = this.selectedPath();
        for (let attr of st.attrs) {
            let meta = st.metas[attr], points = st.series[attr] || [];
            let spacing = this.Logic.typicalSpacing(points) || 15;
            let p = this.Logic.nearestPoint(points, st.minute, Math.max(spacing * 0.75, 5));
            if (!p) {
                rows.push([meta.label, points.length ? this.t('novalue') : this.t('nodataday')]);
                continue;
            }
            let when = ' (' + this.Time.localTime(this.msAt(p.minutes), this.zone()) + ')';
            if (!meta.sunKind) {
                rows.push([meta.label + when, this.num(p.value, Math.abs(p.value) >= 100 ? 0 : 1) + (meta.unit ? ' ' + meta.unit : '')]);
                continue;
            }
            // Gemessene Höhe gegen die Berechnung zum selben Zeitpunkt
            let measured = this.SolarData.measuredElevation(p.value, meta.sunKind);
            rows.push([this.t('elevation') + ': ' + meta.label + when, this.deg(measured, 2)]);
            if (path.length) {
                let diff = measured - this.elevationAt(path, p.minutes);
                rows.push([this.t('deviation'), (diff > 0 ? '+' : '') + this.deg(diff, 2)]);
                let diffs = this.measuredElevationSeries(attr)
                        .map(m => ({m: m, c: this.elevationAt(path, m.minute)}))
                        .filter(x => x.c > 5)
                        .map(x => Math.abs(x.m.elevation - x.c));
                if (diffs.length) {
                    let mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
                    rows.push(['', '', this.t('deviationday', {mean: this.deg(mean, 2), max: this.deg(Math.max(...diffs), 2)})]);
                }
            }
        }
        this.renderValues(this.el.measured, rows);
    }

    renderValues(dl, rows) {
        let fragment = document.createDocumentFragment();
        for (let [name, value, note] of rows) {
            if (name || value) {
                fragment.appendChild(this.el_('dt', null, name));
                fragment.appendChild(this.el_('dd', null, value));
            }
            if (note)
                fragment.appendChild(this.el_('dd', 'sv-note', note));
        }
        dl.replaceChildren(fragment);
    }

    renderStatus() {
        let loc = this.state.location;
        if (!loc) {
            this.el.status.textContent = '';
            return;
        }
        let source = {join: 'locationjoin', name: 'locationname', option: 'locationoption'}[loc.source];
        // manuelle Eingabe: ohne Quellenangabe in Klammern (sonst stünde "manuelle Eingabe" doppelt)
        this.el.status.textContent = this.t(source ? 'status' : 'statusmanual', {
            engine: this.sun.engine, location: loc.name,
            source: source ? this.t(source, {id: loc.locationId}) : '',
            lat: this.deg(loc.latitude, 4), lon: this.deg(loc.longitude, 4), zone: this.zone()
        });
    }

    updateUrl() {
        if (!this.options.syncUrl)
            return;
        let st = this.state;
        let url = new URL(window.location.href);
        url.searchParams.set('date', st.date);
        url.searchParams.set('time', this.Time.localTime(this.msAt(st.minute), this.zone()));
        if (st.attrs.length)
            url.searchParams.set('attrs', st.attrs.join(','));
        if (st.manual) {
            url.searchParams.set('lat', st.manual.lat);
            url.searchParams.set('lon', st.manual.lon);
        }
        window.history.replaceState(window.history.state, '', url.href);
    }

    showMessage(text) {
        this.el.message.textContent = text;
        this.el.message.hidden = false;
    }

    clearMessage() {
        this.el.message.textContent = '';
        this.el.message.hidden = true;
    }
}
