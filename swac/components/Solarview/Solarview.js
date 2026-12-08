import SWAC from '../../swac.js';
import View from '../../View.js';
import Msg from '../../Msg.js';
import Solarview_de from './langs/de.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const MANUAL = 'manual';
const DEVICE = 'device';
const OWN = 'own';
const COLORS = {selected: 'var(--c-selected)', longest: 'var(--c-longest)', shortest: 'var(--c-shortest)', equinox: 'var(--c-equinox)'};

/**
 * Solarview: Sonnenstand berechnet und gemessen (Ticket #56, HELIOS Team 2).
 * Aussehen, Anordnung und Bedienung wie das Mockup (solarview-concept/mockup/index.html):
 * Auswahl, Kennzahlen, Polardiagramm, Höhe über der Uhrzeit, Einstrahlung, Vergleichstage.
 *
 * Einbindung:
 *   <div id="solarview" swa="Solarview FROM {{data_collection}} OPTIONS solarview_options"></div>
 *
 * - FROM nennt die Messwert-Tabelle des Geräts (oo_change setzt ?data_collection=).
 * - Standort aus tbl_location (Verknüpfung, gleicher Name, Option locationIds, sonst manuell).
 * - Sonnenstand über libs/sun-provider.js (heute SunCalc im Browser, später SmartPhysics, gleiche Felder).
 * - Messwerte über den SmartData-Adapter des Diagrammkalenders: ts ohne Zone = Ortszeit (dataTimeZone),
 *   Namen aus der Sprachdatei. Zenit-Spalten ergeben die gemessene Höhe (90° − Zenit).
 * - Diagramme als SVG (libs/solar-chart.js rechnet, diese Klasse zeichnet).
 */
export default class Solarview extends View {

    constructor(options = {}) {
        super(options);
        this.name = 'Solarview';
        this.desc.text = 'Sonnenstand eines Standorts wie im Solarview-Mockup: Kennzahlen, Polardiagramm mit Vergleichsbahnen, '
                + 'Höhe über der Uhrzeit mit gemessener Höhe, Einstrahlung mit Clear-Sky und Plausibilität, Vergleichstage.';
        this.desc.developers = 'HELIOS Team 2 (HSBI, Web Engineering)';
        this.desc.license = 'GNU Lesser General Public License';

        let lib = SWAC.config.swac_root + 'components/Solarview/libs/';
        let cal = SWAC.config.swac_root + 'components/Diagramcalendar/libs/';
        // Reihenfolge wichtig: SWAC lädt nacheinander
        this.desc.depends[0] = {name: 'SunCalc', path: lib + 'vendor/suncalc.js', desc: 'SunCalc 2.1.4 (BSD-2-Lizenz).'};
        this.desc.depends[1] = {name: 'solar-time.js', path: lib + 'solar-time.js', desc: 'Ortszeit/UTC, MEZ/MESZ, Himmelsrichtung, Clear-Sky.'};
        this.desc.depends[2] = {name: 'sun-provider.js', path: lib + 'sun-provider.js', desc: 'Sonnenstand mit der Schnittstelle der geplanten SmartPhysics-API.'};
        this.desc.depends[3] = {name: 'calendar-config.js', path: cal + 'calendar-config.js', desc: 'Einheiten und Farben bekannter Messwerte.'};
        this.desc.depends[4] = {name: 'calendar-logic.js', path: cal + 'calendar-logic.js', desc: 'Zeitstempel ohne Zone, Tageszuordnung, Mittelwerte, Namen.'};
        this.desc.depends[5] = {name: 'calendar-data.js', path: cal + 'calendar-data.js', desc: 'SmartData-Adapter.'};
        this.desc.depends[6] = {name: 'solar-data.js', path: lib + 'solar-data.js', desc: 'Standort aus tbl_location, gemessener Sonnenstand.'};
        this.desc.depends[7] = {name: 'solar-chart.js', path: lib + 'solar-chart.js', desc: 'Rechenteil der SVG-Diagramme.'};

        this.desc.templates[0] = {name: 'solarview', style: 'solarview', desc: 'Aufbau wie das Solarview-Mockup.'};

        let defaults = [
            ['timeZone', 'Europe/Berlin', 'Zeitzone für Datum, Uhrzeit und Anzeige (MEZ/MESZ automatisch).', 'Europe/Berlin'],
            ['dataTimeZone', null, 'Zeitzone von Zeitstempeln OHNE Zone (null = wie timeZone; HELIOS speichert deutsche Ortszeit).', 'UTC'],
            ['stepMinutes', 10, 'Punktabstand der berechneten Bahnen in Minuten (1–120).', 10],
            ['interval', 10, 'Mittelwert der Messwerte je Minuten in den Diagrammen (0 = Originalwerte).', 10],
            ['showCompare', true, 'Vergleichsbahnen (längster, kürzester, mittlerer Tag) anzeigen.', true],
            ['attributes', [], 'Vorausgewählte Messwerte. Leer = erste Einstrahlung (W/m²) und alle Zenit-Spalten.', ['bestrahlung_solms57sh_a']],
            ['sunAttributes', {}, 'Art einer Spalte: "zenith" (Höhe = 90° − Wert), "elevation" oder "none". '
                        + 'Ohne Eintrag gelten Spalten mit "zenith"/"zenit" im Namen als Zenit.', {zenith_solms57sh_a: 'zenith'}],
            ['locationIds', {}, 'tbl_location.id je Tabelle oder Geräte-ID, falls weder Verknüpfung noch gleicher Name passt.',
                {rosenheim_th_suntracker: 206}],
            ['attributeMeta', {}, 'Einheit, Farbe, Name je Messwert (ergänzt calendar-config.js), auch "<tabelle>.<attribut>".', {}],
            ['sunSource', 'local', 'Quelle des Sonnenstands: "local" (SunCalc im Browser). Später "smartphysics" (REST).', 'local'],
            ['calendarPageUrl', 'calendar.html', 'Ziel des Links zum Diagramm-Kalender (null = kein Link).', 'calendar.html'],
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
            collection: null, device: null, adapter: null, available: [], metas: {}, attrs: [],
            deviceLocation: null, location: null, manual: null, zone: null,
            date: null, minute: 720, day: null, compare: null, paths: [], series: {}, reduced: {},
            timeNote: null, error: null, requestNo: 0, playTimer: null, frames: {}
        };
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
        return this.state.zone || this.options.timeZone || this.Time.DEFAULT_ZONE;
    }

    dataZone() {
        return this.options.dataTimeZone || this.options.timeZone || this.Time.DEFAULT_ZONE;
    }

    num(v, digits) {
        if (typeof v !== 'number' || !Number.isFinite(v))
            return '–';
        return v.toLocaleString(this.t('locale'), {minimumFractionDigits: digits, maximumFractionDigits: digits});
    }

    deg(v, digits = 1) {
        return this.num(v, digits) + '°';
    }

    signed(v, digits = 2) {
        return (v > 0 ? '+' : '') + this.deg(v, digits);
    }

    clock(ms, withSeconds) {
        if (ms === null || ms === undefined)
            return '–';
        return this.Time.toLocalIso(ms, this.zone()).slice(11, withSeconds ? 19 : 16);
    }

    clockZone(ms, withSeconds) {
        return ms === null || ms === undefined ? '–' : this.clock(ms, withSeconds) + ' ' + this.Time.zoneName(ms, this.zone(), this.t('locale'));
    }

    // Ereigniszeit auf die volle Minute gerundet, wie bei Sonnenzeiten üblich
    clockRoundedZone(ms) {
        return ms === null || ms === undefined ? '–' : this.clockZone(Math.round(ms / 60000) * 60000);
    }

    germanDate(date) {
        return date.slice(8, 10) + '.' + date.slice(5, 7) + '.' + date.slice(0, 4);
    }

    isoMs(iso) {
        return iso ? Date.parse(iso) : null;
    }

    minuteToMs(minute) {
        return this.state.day.start + minute * 60000;
    }

    msToMinute(ms) {
        return Math.round((ms - this.state.day.start) / 60000);
    }

    svg(tag, attrs, parent, text) {
        let node = document.createElementNS(SVGNS, tag);
        for (let k of Object.keys(attrs || {}))
            node.setAttribute(k, attrs[k]);
        if (text !== undefined)
            node.textContent = text;
        if (parent)
            parent.appendChild(node);
        return node;
    }

    html(tag, className, text) {
        let elem = document.createElement(tag);
        if (className)
            elem.className = className;
        if (text !== undefined && text !== null)
            elem.textContent = text;
        return elem;
    }

    clear(node) {
        while (node.firstChild)
            node.removeChild(node.firstChild);
    }

    svgPoint(svg, evt) {
        let pt = svg.createSVGPoint();
        pt.x = evt.clientX;
        pt.y = evt.clientY;
        return pt.matrixTransform(svg.getScreenCTM().inverse());
    }

    // ------------------------------------------------------------------ Start

    async init() {
        this.Time = window.HeliosSolarTime;
        this.Logic = window.HeliosCalendarLogic;
        this.Data = window.HeliosSmartData;
        this.SolarData = window.HeliosSolarData;
        this.Chart = window.HeliosSolarChart;
        if (!this.Time || !this.Logic || !this.Data || !this.SolarData || !this.Chart || !window.HeliosSunProvider) {
            Msg.error('Solarview', 'Bibliotheken aus libs/ wurden nicht geladen.', this.requestor);
            return;
        }
        // Später: sunSource 'smartphysics' -> createRemoteProvider('/SmartPhysics/smartphysics/') mit denselben Methoden
        this.sun = window.HeliosSunProvider.createLocalProvider(window.SunCalc);
        this.collectElements();
        this.bindEvents();
        this.initCompass();

        let from = this.requestor.fromName;
        let valid = typeof from === 'string' && from && from !== 'none' && !from.includes('{{') && !from.startsWith('[');
        if (valid) {
            this.state.collection = from;
            this.requestor.fromWheres = {size: '1'};   // SWAC lädt über FROM nur einen Datensatz
        } else {
            this.requestor.fromName = 'none';
        }

        let st = this.state, params = new URLSearchParams(window.location.search), sync = this.options.syncUrl;
        let lat = sync ? this.parseNumber(params.get('lat')) : null, lon = sync ? this.parseNumber(params.get('lon')) : null;
        if (lat !== null && lon !== null) {
            let zone = sync && params.get('zone') ? params.get('zone') : this.options.timeZone;
            st.manual = {lat: lat, lon: lon, zone: zone};
        }
        st.urlAttrs = sync && params.get('attrs') ? params.get('attrs').split(',') : null;
        let date = sync ? params.get('date') : null;
        st.date = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : this.Time.localDate(Date.now(), this.options.timeZone);
        st.urlTime = sync ? params.get('time') : null;
        this.el.compare.checked = this.options.showCompare !== false;

        try {
            await this.loadDevice();
        } catch (err) {
            st.error = this.t('loaderror') + ': ' + err.message;
        }
        this.fillLocations();
        this.applyLocationChoice();
        await this.loadDay({clock: st.urlTime});
    }

    collectElements() {
        let q = sel => this.requestor.querySelector(sel);
        this.el = {
            location: q('.sv-location'), manual: q('.sv-manual'), lat: q('.sv-lat'), lon: q('.sv-lon'), manualZone: q('.sv-manual-zone'),
            date: q('.sv-date'), prev: q('.sv-prev'), next: q('.sv-next'), today: q('.sv-today'),
            time: q('.sv-time'), timeOut: q('.sv-time-out'), now: q('.sv-now'), play: q('.sv-play'), zone: q('.sv-zone'),
            compare: q('.sv-compare'), attrs: q('.sv-attrs'), notice: q('.sv-notice'), kpis: q('.sv-kpis'),
            polar: q('.sv-polar'), polarLegend: q('.sv-legend--polar'), elev: q('.sv-elev'), elevLegend: q('.sv-legend--elev'),
            radiationCard: q('.sv-card--radiation'), radiationName: q('.sv-radiation-name'), ghi: q('.sv-ghi'), ghiLegend: q('.sv-legend--ghi'),
            otherCard: q('.sv-card--other'), other: q('.sv-other'),
            compass: q('.sv-compass-svg'), compassTurn: q('.sv-compass-turn'), compassValue: q('.sv-compass-value'),
            compassElevation: q('.sv-compass-elevation'), compassLocation: q('.sv-compass-location'), compassTime: q('.sv-compass-time'),
            compassHttps: q('.sv-compass-https'), compassStart: q('.sv-compass-start'), compassStatus: q('.sv-compass-status'),
            compassView: q('.sv-compass-view'),
            compareHead: q('.sv-compare-head'), compareBody: q('.sv-compare-body'),
            status: q('.sv-status'), calLink: q('.sv-cal-link'), tooltip: q('.sv-tooltip'), toast: q('.sv-toast')
        };
        this.el.prev.title = this.t('prevday');
        this.el.next.title = this.t('nextday');
        this.el.play.title = this.t('play');
        let head = ['colpath', 'coldate', 'colsunrise', 'colnoon', 'colsunset', 'colnoonheight', 'coldaylength'];
        this.el.compareHead.replaceChildren(...head.map(k => this.html('th', null, this.t(k))));
    }

    bindEvents() {
        let e = this.el;
        e.location.addEventListener('change', async () => {
            this.stopPlay();
            if (e.location.value === OWN) {
                if (await this.chooseOwnLocation())
                    this.loadDay({keepClock: true});
                return;
            }
            this.applyLocationChoice();
            this.loadDay({keepClock: true});
        });
        for (let input of [e.lat, e.lon, e.manualZone])
            input.addEventListener('change', () => {
                if (this.readManual())
                    this.loadDay({keepClock: true});
            });
        e.date.addEventListener('change', () => {
            if (e.date.value)
                this.showDate(e.date.value);
        });
        e.prev.addEventListener('click', () => this.showDate(this.Time.addDays(this.state.date, -1)));
        e.next.addEventListener('click', () => this.showDate(this.Time.addDays(this.state.date, 1)));
        e.today.addEventListener('click', () => this.showDate(this.Time.localDate(Date.now(), this.zone())));
        e.now.addEventListener('click', () => this.goToNow());
        e.time.addEventListener('input', () => {
            this.stopPlay();
            this.setMinute(Number(e.time.value));
        });
        e.play.addEventListener('click', () => this.togglePlay());
        e.compare.addEventListener('change', () => {
            this.renderPolar();
            this.renderMoment();
        });
        e.attrs.addEventListener('change', () => {
            this.state.attrs = [...e.attrs.querySelectorAll('input:checked')].map(i => i.value);
            this.loadDay({keepClock: true, keepPaths: true});
        });
        this.bindTimeChart(e.elev, 'elev');
        this.bindTimeChart(e.ghi, 'ghi');
        e.polar.addEventListener('pointermove', evt => {
            let p = this.nearestPolarPoint(evt);
            if (p)
                this.showTooltip(evt, this.tooltipFor(this.msToMinute(p.ms)));
            else
                this.hideTooltip();
        });
        e.polar.addEventListener('pointerleave', () => this.hideTooltip());
        e.polar.addEventListener('click', evt => {
            let p = this.nearestPolarPoint(evt);
            if (p) {
                this.stopPlay();
                this.setMinute(this.msToMinute(p.ms));
            }
        });
        let openRow = evt => {
            let tr = evt.target.closest('tr');
            if (tr && tr.dataset.date)
                this.showDate(tr.dataset.date);
        };
        e.compareBody.addEventListener('click', openRow);
        e.compareBody.addEventListener('keydown', evt => {
            if (evt.key === 'Enter' || evt.key === ' ') {
                evt.preventDefault();
                openRow(evt);
            }
        });
    }

    parseNumber(text) {
        if (text === null || text === undefined || String(text).trim() === '')
            return null;
        let n = Number(String(text).trim().replace(',', '.'));
        return Number.isFinite(n) ? n : null;
    }

    // ------------------------------------------------------------------ Gerät, Standort

    async loadDevice() {
        let st = this.state;
        let defaults = window.HeliosCalendarConfig || {};
        let adapterFor = collection => this.Data.createAdapter({
            datasource: this.Data.pickDatasource(SWAC.config.datasources, collection) || undefined,
            attributes: Object.assign({}, defaults.attributes, this.options.attributeMeta || {}),
            timeZone: this.options.timeZone || this.Time.DEFAULT_ZONE,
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
        if (st.collection) {
            // Messwerte mit Namen aus der Sprachdatei (wie im Diagrammkalender)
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
            st.deviceLocation = await this.SolarData.createSolarData(st.adapter)
                    .resolveLocation(st.device, st.collection, {locationIds: this.options.locationIds});
        }
        this.renderAttributeOptions();
    }

    defaultAttributes() {
        let st = this.state;
        let picked = (st.urlAttrs || this.options.attributes || []).filter(a => st.available.includes(a));
        if (picked.length > 0)
            return picked;
        let radiation = st.available.find(a => st.metas[a].unit === 'W/m²');
        return st.available.filter(a => a === radiation || st.metas[a].sunKind);
    }

    renderAttributeOptions() {
        let st = this.state, fragment = document.createDocumentFragment();
        if (!st.collection)
            fragment.appendChild(this.html('span', 'sv-legend-note', this.t('nodevice')));
        else if (st.available.length === 0)
            fragment.appendChild(this.html('span', 'sv-legend-note', this.t('nomeasurements')));
        for (let attr of st.available) {
            let meta = st.metas[attr];
            let label = this.html('label', 'sv-attr');
            label.title = attr;
            let input = this.html('input');
            input.type = 'checkbox';
            input.value = attr;
            input.checked = st.attrs.includes(attr);
            let swatch = this.html('span', 'sv-swatch');
            swatch.style.background = meta.color;
            label.append(input, swatch, document.createTextNode(meta.unit ? meta.label + ' (' + meta.unit + ')' : meta.label));
            fragment.appendChild(label);
        }
        this.el.attrs.replaceChildren(fragment);
    }

    // Ort-Liste: nur der Gerätestandort und „Manuelle Koordinaten …“ (Entscheidung zum Mockup)
    fillLocations() {
        let st = this.state, sel = this.el.location;
        sel.replaceChildren();
        let dev = this.html('option', null, st.deviceLocation ? st.deviceLocation.name : this.t('nolocationoption'));
        dev.value = DEVICE;
        dev.disabled = !st.deviceLocation;
        if (st.deviceLocation)
            dev.title = this.locationSourceText(st.deviceLocation);
        let man = this.html('option', null, this.t('manualoption'));
        man.value = MANUAL;
        let own = this.html('option', null, this.t('ownoption'));
        own.value = OWN;
        sel.append(dev, own, man);
        sel.value = st.manual || !st.deviceLocation ? MANUAL : DEVICE;
        if (st.manual) {
            this.el.lat.value = st.manual.lat;
            this.el.lon.value = st.manual.lon;
            if ([...this.el.manualZone.options].some(o => o.value === st.manual.zone))
                this.el.manualZone.value = st.manual.zone;
        } else if (st.deviceLocation) {
            this.el.lat.value = st.deviceLocation.latitude;
            this.el.lon.value = st.deviceLocation.longitude;
        }
        if ([...this.el.manualZone.options].every(o => o.value !== this.zone()))
            this.el.manualZone.appendChild(this.html('option', null, this.zone()));
        if (!st.manual)
            this.el.manualZone.value = this.options.timeZone;
    }

    locationSourceText(loc) {
        let key = {join: 'locationjoin', name: 'locationname', option: 'locationoption'}[loc.source];
        return key ? this.t(key, {id: loc.locationId}) : this.t('manualname');
    }

    /*
     * „Mein Standort“ aus der Ort-Liste: gilt für die ganze Seite (Kacheln, Diagramme, Kompass). Die Position
     * bleibt im Browser und kommt nicht in die URL. Ohne Erlaubnis bleibt der bisherige Ort gewählt.
     */
    async chooseOwnLocation() {
        let st = this.state, sel = this.el.location;
        let answer = !window.isSecureContext ? 'https' : !navigator.geolocation ? 'unavailable' : await new Promise(resolve => {
            navigator.geolocation.getCurrentPosition(resolve, err => resolve(err.code === 1 ? 'denied' : 'unavailable'),
                    {timeout: 15000, maximumAge: 60000});
        });
        if (sel.value !== OWN)
            return false;   // inzwischen einen anderen Ort gewählt
        if (typeof answer === 'string') {
            sel.value = st.locationChoice;
            this.toast(this.t('own' + answer));
            return false;
        }
        let lat = answer.coords.latitude, lon = answer.coords.longitude;
        st.locationChoice = OWN;
        st.manual = null;
        st.zone = this.options.timeZone;
        st.location = {id: OWN, name: this.t('ownname', {lat: this.deg(lat, 3), lon: this.deg(lon, 3)}), latitude: lat, longitude: lon, source: 'own'};
        this.el.manual.hidden = true;
        return true;
    }

    applyLocationChoice() {
        let st = this.state, manual = this.el.location.value === MANUAL;
        st.locationChoice = this.el.location.value;
        this.el.manual.hidden = !manual;
        if (!manual) {
            st.manual = null;
            st.zone = this.options.timeZone;
            st.location = st.deviceLocation;
            return;
        }
        if (!this.readManual())
            st.location = null;
    }

    // Manuelle Koordinaten prüfen; ungültige Eingaben melden und den alten Stand behalten
    readManual() {
        let lat = this.parseNumber(this.el.lat.value), lon = this.parseNumber(this.el.lon.value);
        if (lat === null && lon === null)
            return false;
        if (lat === null || lat < -90 || lat > 90) {
            this.toast(this.t('invalidlat'));
            return false;
        }
        if (lon === null || lon < -180 || lon > 180) {
            this.toast(this.t('invalidlon'));
            return false;
        }
        let st = this.state;
        st.manual = {lat: lat, lon: lon, zone: this.el.manualZone.value || this.options.timeZone};
        st.zone = st.manual.zone;
        st.location = {id: MANUAL, name: this.t('manualname'), latitude: lat, longitude: lon, source: 'manual'};
        return true;
    }

    // ------------------------------------------------------------------ Tag laden

    showDate(date) {
        let year = /^(\d{4})-\d{2}-\d{2}$/.exec(date || '');
        if (!year)
            return;
        if (+year[1] < 1800 || +year[1] > 2100) {
            this.el.date.value = this.state.date;
            this.toast(this.t('invalidyear'));
            return;
        }
        this.state.date = date;
        this.loadDay({keepClock: true});
    }

    goToNow() {
        this.stopPlay();
        let now = Date.now(), today = this.Time.localDate(now, this.zone());
        if (today !== this.state.date) {
            this.state.date = today;
            this.loadDay({clock: this.clock(now)});
            return;
        }
        this.setMinute(Math.floor(this.msToMinute(now) / 5) * 5);
    }

    clampMinute(minute) {
        return Math.max(0, Math.min(Math.round(minute / 5) * 5, this.state.day.minutes - 5));
    }

    // Ortszeit HH:MM am gewählten Tag -> Minute; Hinweis bei Lücke/Doppelung (wie TimeInput in Java)
    minuteForClock(clock) {
        let m = /^(\d{1,2}):(\d{2})/.exec(clock || '');
        if (!m)
            return null;
        let st = this.state, asked = m[1].padStart(2, '0') + ':' + m[2];
        let r = this.Time.resolveLocalTime(st.date, +m[1] * 60 + +m[2], this.zone());
        let date = this.germanDate(st.date);
        if (r.kind === 'gap')
            st.timeNote = this.t('timegap', {time: asked, date: date, zone: this.zone(), shown: this.clockZone(r.ms)});
        else if (r.kind === 'overlap')
            st.timeNote = this.t('timeoverlap', {time: asked, date: date, first: this.clockZone(r.ms), second: this.clockZone(r.otherMs)});
        else
            st.timeNote = null;
        return this.msToMinute(r.ms);
    }

    /*
     * Lädt den Tag: Bahnen (Provider) und Messwerte (SmartData) gleichzeitig.
     * opts.clock: Uhrzeit HH:MM setzen; opts.keepClock: gleiche Ortszeit wie bisher; opts.keepPaths: nur Messwerte neu.
     */
    async loadDay(opts = {}) {
        let st = this.state, requestNo = ++st.requestNo;
        let clock = opts.clock || (opts.keepClock && st.day ? this.clock(this.minuteToMs(st.minute)) : null);
        let b = this.Time.dayBounds(st.date, this.zone());
        st.day = {start: b.start, end: b.end, minutes: Math.round((b.end - b.start) / 60000)};
        st.timeNote = null;
        let minute = clock ? this.minuteForClock(clock) : null;
        if (minute === null) {
            let now = Date.now();
            minute = now >= b.start && now < b.end ? Math.floor((now - b.start) / 60000 / 5) * 5 : 12 * 60;
        }
        st.minute = this.clampMinute(minute);

        let attrs = st.attrs.slice();
        let jobs = [
            st.location && !(opts.keepPaths && st.compare) ? this.sun.compare(st.location, st.date, this.zone(), this.options.stepMinutes)
                    : Promise.resolve(st.location ? st.compare : null),
            st.collection && attrs.length ? st.adapter.fetchRange(st.collection, attrs, st.date, this.Time.addDays(st.date, 1))
                    : Promise.resolve({records: []})
        ];
        try {
            let [compare, measured] = await Promise.all(jobs);
            if (requestNo !== st.requestNo)
                return;
            st.compare = compare;
            st.paths = compare ? compare.paths.map(p => Object.assign({}, p, {pts: this.Chart.withMs(p.points)})) : [];
            let split = this.Logic.splitByDay(measured.records, attrs, st.adapter ? st.adapter.getTimeAttr() : 'ts', this.zone(), this.dataZone());
            st.series = {};
            st.reduced = {};
            for (let attr of attrs) {
                st.series[attr] = split[attr].get(st.date) || [];
                st.reduced[attr] = this.Logic.reduceByInterval(st.series[attr], this.options.interval);
            }
            if (!st.error || st.error.startsWith(this.t('loaderror')))
                st.error = null;
        } catch (err) {
            if (requestNo !== st.requestNo)
                return;
            st.series = {};
            st.reduced = {};
            st.error = this.t('loaderror') + ': ' + err.message;
        }
        this.prepareCurves();
        this.renderAll();
    }

    // Berechnete Kurven des gewählten Tags als {minute, value} (für Interpolation, Tooltip, Abweichung)
    prepareCurves() {
        let st = this.state, sel = st.paths.find(p => p.key === 'selected');
        let at = key => sel ? sel.pts.map(p => ({minute: (p.ms - st.day.start) / 60000, value: p[key]})) : [];
        st.curves = {apparent: at('apparentElevationDeg'), geometric: at('elevationDeg'), azimuth: at('azimuthDeg')};
    }

    // ------------------------------------------------------------------ Darstellung

    renderAll() {
        let st = this.state;
        this.el.date.value = st.date;
        this.el.time.max = String(st.day.minutes - 5);
        this.el.time.value = String(st.minute);
        this.renderNotice();
        this.renderPolar();
        this.renderElevation();
        this.renderRadiation();
        this.renderOther();
        this.renderCompareTable();
        this.renderStatus();
        this.renderMoment();
    }

    renderNotice() {
        let st = this.state, msgs = [];
        if (st.error)
            msgs.push(st.error);
        if (!st.location)
            msgs.push(this.t('nolocation'));
        else if (st.location.source === 'own' && st.device)
            msgs.push(this.t('ownnote', {device: st.device.name}));
        let sel = st.paths.find(p => p.key === 'selected');
        if (sel && sel.sunTimes.localDayLengthHours !== 24) {
            msgs.push(this.t('dstday', {from: this.Time.zoneName(st.day.start, this.zone(), this.t('locale')),
                to: this.Time.zoneName(st.day.end - 1, this.zone(), this.t('locale')), hours: sel.sunTimes.localDayLengthHours}));
        }
        if (st.timeNote)
            msgs.push(st.timeNote);
        if (sel && sel.sunTimes.dayType === 'POLAR_DAY')
            msgs.push(this.t('polardaynote'));
        if (sel && sel.sunTimes.dayType === 'POLAR_NIGHT')
            msgs.push(this.t('polarnightnote'));
        this.el.notice.hidden = !msgs.length;
        this.el.notice.textContent = msgs.join(' ');
    }

    // ----- Polardiagramm -----

    renderPolar() {
        let svg = this.el.polar, P = this.Chart.POLAR, C = this.Chart, st = this.state;
        this.clear(svg);
        let g = this.svg('g', {}, svg);
        this.svg('circle', {cx: P.cx, cy: P.cy, r: P.r, fill: 'var(--empty)', 'class': 'horizon'}, g);
        for (let e of [15, 30, 45, 60, 75])
            this.svg('circle', {cx: P.cx, cy: P.cy, r: P.r * (90 - e) / 90, 'class': 'grid'}, g);
        for (let az = 0; az < 360; az += 30) {
            let o = C.polarXY(az, 0);
            this.svg('line', {x1: P.cx, y1: P.cy, x2: o.x, y2: o.y, 'class': 'grid'}, g);
        }
        let dirs = this.lang() === 'en' ? [['N', 0], ['E', 90], ['S', 180], ['W', 270]] : [['N', 0], ['O', 90], ['S', 180], ['W', 270]];
        for (let [label, az] of dirs) {
            let r = P.r + 16, a = az * Math.PI / 180;
            this.svg('text', {x: P.cx + r * Math.sin(a), y: P.cy - r * Math.cos(a) + 4, 'text-anchor': 'middle',
                'class': 'axis-text axis-text--strong'}, g, label);
        }
        for (let e of [30, 60]) {
            let p = C.polarXY(45, e);
            this.svg('text', {x: p.x + 3, y: p.y - 3, 'class': 'axis-text'}, g, e + '°');
        }
        this.svg('text', {x: P.cx + P.r * 0.71 + 6, y: P.cy - P.r * 0.71 - 4, 'class': 'axis-text'}, g, '0°');

        let show = this.el.compare.checked;
        for (let path of st.paths.slice().reverse()) {
            if (path.key !== 'selected' && !show)
                continue;
            for (let seg of C.aboveSegments(path.pts)) {
                let d = seg.map((p, i) => {
                    let xy = C.polarXY(p.azimuthDeg, p.apparentElevationDeg);
                    return (i ? 'L' : 'M') + xy.x.toFixed(1) + ' ' + xy.y.toFixed(1);
                }).join('');
                this.svg('path', {d: d, stroke: COLORS[path.key], 'class': 'path' + (path.key === 'selected' ? '' : ' path--ref')}, g);
            }
        }
        // Stundenmarken auf der gewählten Bahn (Ortszeit)
        let sel = st.paths.find(p => p.key === 'selected');
        for (let p of sel ? sel.pts : []) {
            let parts = this.Time.localParts(p.ms, this.zone());
            if (parts.minute !== 0 || p.apparentElevationDeg < 0)
                continue;
            let xy = C.polarXY(p.azimuthDeg, p.apparentElevationDeg);
            this.svg('circle', {cx: xy.x, cy: xy.y, r: 3, stroke: COLORS.selected, 'class': 'hour-dot'}, g);
            if (parts.hour % 2 === 0) {
                let dx = xy.x - P.cx, dy = xy.y - P.cy, len = Math.hypot(dx, dy) || 1;
                this.svg('text', {x: xy.x + dx / len * 12, y: xy.y + dy / len * 12 + 4, 'text-anchor': 'middle', 'class': 'axis-text'}, g, String(parts.hour));
            }
        }
        st.polarDyn = this.svg('g', {}, svg);

        let legend = document.createDocumentFragment();
        for (let p of st.paths) {
            if (p.key !== 'selected' && !show)
                continue;
            legend.appendChild(this.legendItem('sw' + (p.key === 'selected' ? '' : ' sw--dash'), COLORS[p.key],
                    this.t(p.key) + ' (' + this.germanDate(p.date).slice(0, 6) + ')'));
        }
        if (st.paths.length)
            legend.appendChild(this.html('span', 'sv-legend-note', this.t('hourlabels', {zones: this.dayZoneNames()})));
        this.el.polarLegend.replaceChildren(legend);
    }

    legendItem(swClass, color, text) {
        let span = this.html('span');
        let sw = this.html('i', swClass);
        if (color)
            sw.style.color = color;
        span.append(sw, document.createTextNode(text));
        return span;
    }

    dayZoneNames() {
        let st = this.state, loc = this.t('locale');
        let a = this.Time.zoneName(st.day.start, this.zone(), loc), b = this.Time.zoneName(st.day.end - 1, this.zone(), loc);
        return a === b ? a : a + ' → ' + b;
    }

    renderPolarSun(pos) {
        let g = this.state.polarDyn, C = this.Chart, P = C.POLAR;
        if (!g)
            return;
        this.clear(g);
        if (!pos)
            return;
        if (pos.apparentElevationDeg >= 0) {
            let xy = C.polarXY(pos.azimuthDeg, pos.apparentElevationDeg);
            this.svg('line', {x1: P.cx, y1: P.cy, x2: xy.x, y2: xy.y, stroke: '#E69F00', 'stroke-width': 1, 'stroke-dasharray': '2 3'}, g);
            this.svg('circle', {cx: xy.x, cy: xy.y, r: 10, 'class': 'sun'}, g);
        } else {
            let rim = C.polarXY(pos.azimuthDeg, 0);
            this.svg('circle', {cx: rim.x, cy: rim.y, r: 7, 'class': 'sun sun--below'}, g);
            this.svg('text', {x: P.cx, y: P.cy + 4, 'text-anchor': 'middle', 'class': 'axis-text'}, g,
                    this.t('belowhorizon', {value: this.deg(pos.apparentElevationDeg)}));
        }
    }

    nearestPolarPoint(evt) {
        let sel = this.state.paths.find(p => p.key === 'selected');
        if (!sel)
            return null;
        let pt = this.svgPoint(this.el.polar, evt), best = null, bestD = Infinity;
        for (let p of sel.pts) {
            if (p.apparentElevationDeg < 0)
                continue;
            let xy = this.Chart.polarXY(p.azimuthDeg, p.apparentElevationDeg);
            let d = Math.hypot(xy.x - pt.x, xy.y - pt.y);
            if (d < bestD) {
                bestD = d;
                best = p;
            }
        }
        return bestD < 28 ? best : null;
    }

    // ----- Zeitdiagramme -----

    timeFrame(svg, h, axis, unit) {
        let st = this.state, w = 640, m = {l: 42, r: 10, t: 8, b: 24};
        let f = {
            svg: svg, w: w, h: h, m: m,
            x: minute => m.l + minute / st.day.minutes * (w - m.l - m.r),
            y: v => m.t + (axis.max - Math.max(axis.min, Math.min(axis.max, v))) / (axis.max - axis.min) * (h - m.t - m.b),
            minuteAt: px => (px - m.l) / (w - m.l - m.r) * st.day.minutes
        };
        this.clear(svg);
        let g = this.svg('g', {}, svg);
        let sel = st.paths.find(p => p.key === 'selected');
        for (let run of sel ? this.Chart.nightRuns(sel.pts, st.day.start, st.day.minutes) : [])
            this.svg('rect', {x: f.x(run[0]), y: m.t, width: Math.max(0, f.x(run[1]) - f.x(run[0])), height: h - m.t - m.b, 'class': 'night'}, g);
        for (let v of axis.ticks) {
            this.svg('line', {x1: m.l, x2: w - m.r, y1: f.y(v), y2: f.y(v), 'class': 'grid'}, g);
            this.svg('text', {x: m.l - 6, y: f.y(v) + 4, 'text-anchor': 'end', 'class': 'axis-text'}, g, this.num(v, Number.isInteger(v) ? 0 : 1) + unit);
        }
        // Stunden-Ticks in Ortszeit (an Umstellungstagen springt die Beschriftung)
        for (let mm = 0; mm <= st.day.minutes; mm += 60) {
            let hour = mm === st.day.minutes ? 24 : this.Time.localParts(this.minuteToMs(mm), this.zone()).hour;
            if (hour % 3 !== 0 && mm !== st.day.minutes)
                continue;
            this.svg('line', {x1: f.x(mm), x2: f.x(mm), y1: h - m.b, y2: h - m.b + 4, stroke: 'var(--muted)'}, g);
            this.svg('text', {x: f.x(mm), y: h - 6, 'text-anchor': 'middle', 'class': 'axis-text'}, g, String(hour).padStart(2, '0'));
        }
        f.g = g;
        return f;
    }

    eventLines(f, labels) {
        let sel = this.state.paths.find(p => p.key === 'selected');
        if (!sel)
            return;
        let t = sel.sunTimes;
        for (let iso of t.rises.concat(t.sets)) {
            let ms = this.isoMs(iso), isRise = t.rises.includes(iso);
            let x = f.x(this.msToMinute(ms));
            this.svg('line', {x1: x, x2: x, y1: f.m.t, y2: f.h - f.m.b, 'class': 'event-line'}, f.g);
            if (labels)
                this.svg('text', {x: x + (isRise ? 4 : -4), y: f.m.t + 12, 'text-anchor': isRise ? 'start' : 'end', 'class': 'axis-text'},
                        f.g, (isRise ? '↑ ' : '↓ ') + this.clock(Math.round(ms / 60000) * 60000));
        }
    }

    sunAttrs() {
        return this.state.attrs.filter(a => this.state.metas[a].sunKind);
    }

    radiationAttrs() {
        return this.state.attrs.filter(a => !this.state.metas[a].sunKind && this.state.metas[a].unit === 'W/m²');
    }

    otherAttrs() {
        return this.state.attrs.filter(a => !this.state.metas[a].sunKind && this.state.metas[a].unit !== 'W/m²');
    }

    // Gemessene Höhe einer Zenit-/Höhenspalte als {minute, elevation}
    measuredElevation(attr) {
        let kind = this.state.metas[attr].sunKind;
        return (this.state.series[attr] || [])
                .map(p => ({minute: p.minutes, elevation: this.SolarData.measuredElevation(p.value, kind)}))
                .filter(p => p.elevation !== null);
    }

    renderElevation() {
        let st = this.state, C = this.Chart, sel = st.paths.find(p => p.key === 'selected');
        let values = sel ? sel.pts.map(p => p.apparentElevationDeg) : [0];
        let measured = this.sunAttrs().map(a => ({attr: a, points: this.measuredElevation(a)}));
        for (let m of measured)
            values.push(...m.points.map(p => p.elevation));
        let f = this.timeFrame(this.el.elev, 220, C.elevationAxis(values), '°');
        this.svg('line', {x1: f.m.l, x2: f.w - f.m.r, y1: f.y(0), y2: f.y(0), 'class': 'horizon'}, f.g);
        this.eventLines(f, true);
        if (sel) {
            let d = sel.pts.map((p, i) => (i ? 'L' : 'M') + f.x(this.msToMinute(p.ms)).toFixed(1) + ' ' + f.y(p.apparentElevationDeg).toFixed(1)).join('');
            this.svg('path', {d: d, stroke: COLORS.selected, 'class': 'path'}, f.g);
        }
        // Gemessene Höhe (90° − Zenit) als dunkle Punkte
        for (let m of measured)
            for (let p of m.points)
                this.svg('circle', {cx: f.x(p.minute).toFixed(1), cy: f.y(p.elevation).toFixed(1), r: 2.3, 'class': 'measured-dot'}, f.g);
        f.dyn = this.svg('g', {}, this.el.elev);
        st.frames.elev = f;

        let legend = document.createDocumentFragment();
        legend.appendChild(this.legendItem('sw', COLORS.selected, this.t('computedelevation')));
        for (let m of measured)
            legend.appendChild(this.legendItem('sw sw--dot', null, this.t('measuredelevation', {label: st.metas[m.attr].label})));
        this.el.elevLegend.replaceChildren(legend);
    }

    // Einstrahlung zur Minute je Messpunkt: Clear-Sky, k (nur ghi), unplausibel
    radiationRows(attr) {
        let st = this.state, C = this.Chart, ghi = C.isGhi(attr);
        return (st.reduced[attr] || []).map(r => {
            let elevation = C.interpolate(st.curves.geometric, r.minutes);
            let cs = elevation === null ? 0 : this.Time.clearSkyHaurwitz(elevation);
            let check = elevation === null ? {k: null, bad: false} : C.radiationCheck(r.value, elevation, cs, ghi);
            return {minute: r.minutes, value: r.value, cs: cs, k: check.k, bad: check.bad};
        });
    }

    renderRadiation() {
        let st = this.state, C = this.Chart, attrs = this.radiationAttrs();
        this.el.radiationCard.hidden = attrs.length === 0;
        st.frames.ghi = null;
        st.badCount = 0;
        if (!attrs.length)
            return;
        let main = attrs[0], rows = {};
        for (let a of attrs)
            rows[a] = this.radiationRows(a);
        let csCurve = st.curves.geometric.map(p => ({minute: p.minute, value: this.Time.clearSkyHaurwitz(p.value)}));
        let top = Math.max(0, ...attrs.flatMap(a => rows[a].map(r => r.value)), ...csCurve.map(p => p.value));
        let max = Math.max(200, Math.ceil(top / 200) * 200), ticks = [];
        for (let v = 0; v <= max; v += 200)
            ticks.push(v);
        let f = this.timeFrame(this.el.ghi, 240, {min: 0, max: max, ticks: ticks}, '');
        this.eventLines(f, false);
        let step = this.options.interval > 0 ? this.options.interval : (this.Logic.typicalSpacing(st.series[main]) || 10);
        let maxGap = Math.max(step, this.Logic.typicalSpacing(rows[main].map(r => ({minutes: r.minute}))) || step) * 2.5;
        // Bewölkungsindex als Band am unteren Rand: nur bei ghi (waagerechte Fläche)
        let ghi = C.isGhi(main);
        if (ghi) {
            let bandY = f.h - f.m.b - 8;
            for (let r of rows[main])
                if (r.k !== null)
                    this.svg('rect', {x: f.x(r.minute - step / 2), y: bandY, width: f.x(step) - f.x(0) + 0.5, height: 8, fill: C.kColor(r.k)}, f.g);
        }
        attrs.forEach((a, i) => {
            let color = i === 0 ? 'var(--c-ghi)' : st.metas[a].color;
            for (let seg of C.splitAtGaps(rows[a].map(r => ({minutes: r.minute, value: r.value})), maxGap)) {
                let line = seg.map((r, j) => (j ? 'L' : 'M') + f.x(r.minutes).toFixed(1) + ' ' + f.y(r.value).toFixed(1)).join('');
                if (i === 0 && seg.length > 1) {
                    let x0 = f.x(seg[0].minutes).toFixed(1), x1 = f.x(seg[seg.length - 1].minutes).toFixed(1);
                    this.svg('path', {d: line + 'L' + x1 + ' ' + f.y(0) + 'L' + x0 + ' ' + f.y(0) + 'Z', 'class': 'ghi-area', fill: color}, f.g);
                }
                this.svg('path', {d: line, 'class': 'ghi-line', stroke: color}, f.g);
            }
        });
        let cs = csCurve.map((p, i) => (i ? 'L' : 'M') + f.x(p.minute).toFixed(1) + ' ' + f.y(p.value).toFixed(1)).join('');
        this.svg('path', {d: cs, 'class': 'cs-line'}, f.g);
        for (let a of attrs)
            for (let r of rows[a])
                if (r.bad) {
                    st.badCount++;
                    this.svg('circle', {cx: f.x(r.minute).toFixed(1), cy: f.y(r.value).toFixed(1), r: 3.2, 'class': 'bad-dot'}, f.g);
                }
        this.svg('text', {x: f.m.l + 4, y: f.m.t + 12, 'class': 'axis-text'}, f.g, 'W/m²');
        f.dyn = this.svg('g', {}, this.el.ghi);
        f.rows = rows[main];
        st.frames.ghi = f;

        this.el.radiationName.textContent = st.metas[main].label;
        let legend = document.createDocumentFragment();
        attrs.forEach((a, i) => legend.appendChild(this.legendItem('sw', i === 0 ? 'var(--c-ghi)' : st.metas[a].color,
                this.t('measuredmean', {label: st.metas[a].label, n: this.options.interval > 0 ? this.options.interval : Math.round(step)}))));
        legend.appendChild(this.legendItem('sw sw--cs', null, this.t('clearsky')));
        if (ghi)
            legend.appendChild(this.legendItem('sw sw--k', null, this.t('kindex')));
        else
            legend.appendChild(this.html('span', 'sv-legend-note', this.t('konlyghi')));
        legend.appendChild(this.legendItem('sw sw--bad', null, this.t('unplausible')));
        this.el.ghiLegend.replaceChildren(legend);
    }

    // Weitere Messwerte (nicht Strahlung, nicht Sonnenstand): ein kleines Diagramm je Einheit
    renderOther() {
        let st = this.state, C = this.Chart, attrs = this.otherAttrs();
        this.el.otherCard.hidden = attrs.length === 0;
        st.frames.other = [];
        this.clear(this.el.other);
        let groups = new Map();
        for (let a of attrs) {
            let unit = st.metas[a].unit || '';
            if (!groups.has(unit))
                groups.set(unit, []);
            groups.get(unit).push(a);
        }
        for (let [unit, list] of groups) {
            if (unit)
                this.el.other.appendChild(this.html('div', 'sv-other-title', unit));
            let svg = this.svg('svg', {viewBox: '0 0 640 170', role: 'img'}, this.el.other);
            let values = list.flatMap(a => (st.reduced[a] || []).map(r => r.value));
            let f = this.timeFrame(svg, 170, C.valueAxis(values), '');
            this.eventLines(f, false);
            for (let a of list) {
                let pts = (st.reduced[a] || []).map(r => ({minutes: r.minutes, value: r.value}));
                let gap = Math.max(this.options.interval || 0, this.Logic.typicalSpacing(pts) || 10) * 2.5;
                for (let seg of C.splitAtGaps(pts, gap))
                    this.svg('path', {d: seg.map((r, j) => (j ? 'L' : 'M') + f.x(r.minutes).toFixed(1) + ' ' + f.y(r.value).toFixed(1)).join(''),
                        'class': 'value-line', stroke: st.metas[a].color}, f.g);
            }
            f.dyn = this.svg('g', {}, svg);
            st.frames.other.push(f);
            this.bindTimeChart(svg, null, f);
            let legend = this.html('div', 'sv-legend');
            for (let a of list)
                legend.appendChild(this.legendItem('sw', st.metas[a].color, st.metas[a].label));
            this.el.other.appendChild(legend);
        }
    }

    renderCompareTable() {
        let st = this.state, body = this.el.compareBody;
        this.clear(body);
        let dayType = t => this.t(t === 'POLAR_DAY' ? 'polarday' : t === 'POLAR_NIGHT' ? 'polarnight' : 'normalday');
        for (let p of st.paths) {
            let t = p.sunTimes, tr = this.html('tr');
            tr.tabIndex = 0;
            tr.dataset.date = p.date;
            if (p.key === 'selected')
                tr.className = 'is-current';
            let first = this.html('td');
            first.append(this.html('i', 'sw' + (p.key === 'selected' ? '' : ' sw--dash')), document.createTextNode(' ' + this.t(p.key)));
            first.firstChild.style.color = COLORS[p.key];
            if (p.approximation)
                first.append(' ', this.html('span', 'sv-approx', this.t('approximation')));
            let cells = [this.germanDate(p.date), this.clockZone(this.isoMs(t.sunrise), true), this.clockZone(this.isoMs(t.solarNoon), true),
                this.clockZone(this.isoMs(t.sunset), true), this.deg(t.noonElevationDeg, 2),
                t.dayLength + (t.dayType !== 'NORMAL' ? ' (' + dayType(t.dayType) + ')' : '')];
            tr.append(first, ...cells.map(c => this.html('td', null, c)));
            body.appendChild(tr);
        }
    }

    renderStatus() {
        let st = this.state, loc = st.location;
        let link = this.el.calLink;
        link.parentElement.hidden = !(this.options.calendarPageUrl && st.collection);
        if (this.options.calendarPageUrl && st.collection)
            link.href = this.options.calendarPageUrl + '?data_collection=' + encodeURIComponent(st.collection) + '&month=' + st.date.slice(0, 7);
        if (!loc) {
            this.el.status.textContent = '';
            return;
        }
        // Quelle nur bei tbl_location in Klammern (bei manueller Eingabe stünde sonst dasselbe doppelt)
        this.el.status.textContent = this.t('status', {
            engine: this.sun.engine + ' (BSD-2)',
            location: ['manual', 'own'].includes(loc.source) ? loc.name : loc.name + ' (' + this.locationSourceText(loc) + ')',
            lat: this.deg(loc.latitude, 4), lon: this.deg(loc.longitude, 4), device: st.device ? st.device.name : (st.collection || '–'),
            datazone: this.dataZone(), bad: st.badCount || 0,
            latq: loc.latitude, lonq: loc.longitude, zone: this.zone(), date: st.date, step: this.options.stepMinutes
        });
    }

    // ------------------------------------------------------------------ Zeitpunkt

    async renderMoment() {
        let st = this.state, ms = this.minuteToMs(st.minute), requestNo = st.requestNo;
        this.el.timeOut.textContent = this.clockZone(ms);
        this.el.time.value = String(st.minute);
        this.el.time.setAttribute('aria-valuetext', this.clockZone(ms));
        this.el.zone.textContent = this.zoneText(ms);
        this.updateUrl();
        let pos = st.location ? await this.sun.position(st.location, ms, this.zone()) : null;
        if (requestNo !== st.requestNo)
            return;
        this.renderKpis(pos);
        this.renderPolarSun(pos);
        this.renderCompass(pos);
        let elev = st.frames.elev;
        if (elev)
            this.renderNowLine(elev, pos ? elev.y(pos.apparentElevationDeg) : null);
        let ghi = st.frames.ghi;
        if (ghi) {
            let r = this.radiationAt(ghi.rows, st.minute);
            this.renderNowLine(ghi, r ? ghi.y(r.value) : null);
        }
        for (let f of st.frames.other || [])
            this.renderNowLine(f, null);
    }

    zoneText(ms) {
        let name = this.Time.zoneName(ms, this.zone(), this.t('locale'));
        let off = this.Time.offsetMinutes(ms, this.zone()), a = Math.abs(off);
        let utc = 'UTC' + (off < 0 ? '−' : '+') + Math.floor(a / 60) + (a % 60 ? ':' + String(a % 60).padStart(2, '0') : '');
        return '(' + this.zone() + ' · ' + (name && !name.startsWith('GMT') && name !== 'UTC' ? name + ' = ' : '') + utc + ')';
    }

    renderNowLine(f, valueY) {
        this.clear(f.dyn);
        let x = f.x(this.state.minute);
        this.svg('line', {x1: x, x2: x, y1: f.m.t, y2: f.h - f.m.b, 'class': 'now-line'}, f.dyn);
        if (valueY !== null)
            this.svg('circle', {cx: x, cy: valueY, r: 4.5, fill: 'var(--surface)', stroke: 'var(--text)', 'stroke-width': 1.5}, f.dyn);
    }

    // Messpunkt (Mittel je Intervall) an einer Minute
    radiationAt(rows, minute) {
        let step = this.options.interval > 0 ? this.options.interval : 15;
        let best = null;
        for (let r of rows || [])
            if (Math.abs(r.minute - minute) <= step / 2 + 0.01 && (!best || Math.abs(r.minute - minute) < Math.abs(best.minute - minute)))
                best = r;
        return best;
    }

    // Gemessene Höhe zur Minute und Abweichung zur Berechnung (geometrische Höhe) + Tageswerte
    measuredElevationAt(attr, minute) {
        let st = this.state, C = this.Chart;
        let pts = this.measuredElevation(attr);
        let spacing = this.Logic.typicalSpacing(pts.map(p => ({minutes: p.minute}))) || 15;
        let near = null;
        for (let p of pts)
            if (Math.abs(p.minute - minute) <= Math.max(spacing * 0.75, 5) && (!near || Math.abs(p.minute - minute) < Math.abs(near.minute - minute)))
                near = p;
        let diffs = pts.map(p => ({p: p, c: C.interpolate(st.curves.geometric, p.minute)}))
                .filter(x => x.c !== null && x.c > 5).map(x => Math.abs(x.p.elevation - x.c));
        return {
            point: near,
            diff: near && st.curves.geometric.length ? near.elevation - C.interpolate(st.curves.geometric, near.minute) : null,
            mean: diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : null,
            max: diffs.length ? Math.max(...diffs) : null
        };
    }

    kpi(name, value, sub, color) {
        let box = this.html('div', 'sv-kpi');
        if (color)
            box.style.setProperty('--kpi-color', color);
        box.append(this.html('div', 'sv-kpi-name', name), this.html('div', 'sv-kpi-value', value), this.html('div', 'sv-kpi-sub', sub || ' '));
        return box;
    }

    renderKpis(pos) {
        let st = this.state, list = [];
        let sel = st.paths.find(p => p.key === 'selected');
        if (pos && sel) {
            let t = sel.sunTimes;
            list.push(this.kpi(this.t('kpielevation'), this.deg(pos.apparentElevationDeg),
                    this.t(pos.aboveHorizon ? 'above' : 'below') + ' · ' + this.t('geometric', {value: this.deg(pos.elevationDeg)}),
                    pos.aboveHorizon ? '#FFC21A' : 'var(--muted)'));
            list.push(this.kpi(this.t('kpiazimuth'), this.deg(pos.azimuthDeg), this.Time.compass(pos.azimuthDeg, this.lang())));
            list.push(this.kpi(this.t('kpisunrise'), this.clockRoundedZone(this.isoMs(t.sunrise)),
                    t.rises.length > 1 ? this.t('rises', {n: t.rises.length}) : '', 'var(--warn)'));
            list.push(this.kpi(this.t('kpinoon'), this.clockRoundedZone(this.isoMs(t.solarNoon)), this.t('noonheight', {value: this.deg(t.noonElevationDeg)})));
            list.push(this.kpi(this.t('kpisunset'), this.clockRoundedZone(this.isoMs(t.sunset)), '', 'var(--warn)'));
            list.push(this.kpi(this.t('kpidaylength'), t.dayLength.slice(0, 5) + ' h',
                    this.t(t.dayType === 'POLAR_DAY' ? 'polarday' : t.dayType === 'POLAR_NIGHT' ? 'polarnight' : 'normalday')));
        }
        // Einstrahlung (erster gewählter W/m²-Messwert) mit Clear-Sky und k (nur ghi)
        let rad = this.radiationAttrs()[0];
        if (rad && st.frames.ghi) {
            let r = this.radiationAt(st.frames.ghi.rows, st.minute);
            let cs = pos ? this.Time.clearSkyHaurwitz(pos.elevationDeg) : null;
            list.push(this.kpi(st.metas[rad].label, r ? this.num(r.value, 0) + ' W/m²' : this.t('novalue'),
                    (cs !== null ? this.t('clearskyshort', {value: this.num(cs, 0)}) : '') + (r && r.k !== null ? ' · k = ' + this.num(r.k, 2) : ''),
                    r && r.bad ? 'var(--bad)' : 'var(--c-ghi)'));
        }
        // Gemessene Höhe (erste Zenit-/Höhenspalte) gegen die Berechnung
        let sunAttr = this.sunAttrs()[0];
        if (sunAttr) {
            let m = this.measuredElevationAt(sunAttr, st.minute);
            let sub = [];
            if (m.diff !== null)
                sub.push(this.t('deviation', {value: this.signed(m.diff)}));
            if (m.mean !== null)
                sub.push(this.t('deviationday', {mean: this.deg(m.mean, 2), max: this.deg(m.max, 2)}));
            list.push(this.kpi(this.t('kpimeasuredelevation'), m.point ? this.deg(m.point.elevation, 2) : this.t('novalue'),
                    sub.join(' · '), 'var(--c-measured)'));
        }
        this.el.kpis.replaceChildren(...list);
    }

    // ------------------------------------------------------------------ Kompass

    /*
     * Kompass: zeigt immer Datum, Uhrzeit und Ort der Seite, mit derselben berechneten Position wie die Kacheln.
     * „Kompass starten“ schaltet nur den Sensor dazu (Rose dreht sich mit dem Handy).
     */
    initCompass() {
        let svg = this.el.compass, params = new URLSearchParams(window.location.search);
        this.compass = {only: false, heading: null, azimuth: null, orientation: null};
        this.clear(svg);
        this.compass.rose = this.svg('g', {}, svg);
        let rose = this.compass.rose;
        this.svg('circle', {cx: 160, cy: 160, r: 110, 'class': 'sv-compass-ring'}, rose);
        for (let a = 0; a < 360; a += 15)
            this.svg('line', {x1: 160, x2: 160, y1: 50, y2: a % 45 ? 56 : 63, transform: 'rotate(' + a + ' 160 160)', 'class': 'sv-compass-tick'}, rose);
        for (let a = 0; a < 360; a += 90)
            this.svg('text', {x: 160 + 127 * Math.sin(a * Math.PI / 180), y: 160 - 127 * Math.cos(a * Math.PI / 180),
                'class': 'sv-compass-dir' + (a ? '' : ' sv-compass-dir--north')}, rose, this.Time.compass(a, this.lang()));
        // Pfeil mit Sonne an der Spitze, dreht sich mit der Rose
        let pointer = this.compass.pointer = this.svg('g', {visibility: 'hidden'}, rose);
        this.svg('path', {d: 'M160 109L177 135H166V222H154V135H143Z', 'class': 'sv-compass-arrow'}, pointer);
        for (let a = 0; a < 360; a += 45)
            this.svg('line', {x1: 160, x2: 160, y1: 63, y2: 68, transform: 'rotate(' + a + ' 160 84)', 'class': 'sv-compass-sun'}, pointer);
        this.svg('circle', {cx: 160, cy: 84, r: 12, 'class': 'sv-compass-sun'}, pointer);
        // Feste Marke oben = Blickrichtung, nur mit Sensor
        this.compass.mark = this.svg('path', {d: 'M160 20L148 1H172Z', 'class': 'sv-compass-mark', visibility: 'hidden'}, svg);

        this.el.compassView.addEventListener('click', () => this.setCompassView(!this.compass.only));
        this.setCompassView(params.get('view') === 'compass');
        // Vollbild ohne Datum und Uhrzeit in der URL: „jetzt“, jede halbe Minute nachgeführt
        if (this.compass.only && !params.get('date') && !params.get('time'))
            this.compass.followTimer = setInterval(() => this.state.day && this.goToNow(), 30000);
        this.el.compassHttps.hidden = window.isSecureContext;
        this.el.compassStart.disabled = !window.isSecureContext;
        this.el.compassStart.addEventListener('click', () => this.startCompass());
    }

    // Vollbild (?view=compass) ein- und ausschalten, ohne neu zu laden: Datum, Uhrzeit und Ort bleiben
    setCompassView(only) {
        let c = this.compass, url = new URL(window.location.href);
        c.only = only;
        clearInterval(c.followTimer);
        c.followTimer = null;
        this.requestor.querySelector('.sv').classList.toggle('sv--compass', only);
        document.body.style.overflow = only ? 'hidden' : '';
        this.el.compassView.textContent = this.t(only ? 'compassback' : 'compassfull');
        if (only)
            url.searchParams.set('view', 'compass');
        else
            url.searchParams.delete('view');
        window.history.replaceState(window.history.state, '', url.href);
        if (this.state.day)
            this.updateUrl();
    }

    // Fragt nur die Ausrichtung des Handys ab; Zeit und Ort der Seite bleiben
    async startCompass() {
        let c = this.compass;
        this.el.compassStart.disabled = true;
        c.orientation = 'waiting';
        this.renderCompassStatus();
        c.orientation = await this.askOrientation();
        this.renderCompassStatus();
        this.el.compassStart.disabled = false;
    }

    // 'granted' erst, wenn der Sensor wirklich eine Richtung ab Norden liefert (am PC gibt es keinen)
    async askOrientation() {
        let c = this.compass, Orientation = window.DeviceOrientationEvent;
        if (!Orientation)
            return 'unavailable';
        if (typeof Orientation.requestPermission === 'function') {
            try {
                if (await Orientation.requestPermission() !== 'granted')
                    return 'denied';
            } catch (err) {
                Msg.warn('Solarview', 'Kompass-Sensor: ' + err, this.requestor);
                return 'denied';
            }
        }
        if (!c.listening) {
            c.listening = true;
            // Android: deviceorientationabsolute, iOS: deviceorientation mit webkitCompassHeading
            for (let name of ['deviceorientationabsolute', 'deviceorientation'])
                window.addEventListener(name, evt => this.onOrientation(evt));
        }
        for (let i = 0; i < 20 && c.heading === null; i++)
            await new Promise(resolve => setTimeout(resolve, 100));
        return c.heading === null ? 'unavailable' : 'granted';
    }

    onOrientation(evt) {
        let c = this.compass, angle = window.screen.orientation ? window.screen.orientation.angle : (window.orientation || 0);
        let heading = this.Chart.compassHeading(evt, angle);
        if (heading === null)
            return;
        c.heading = heading;
        // Sensor meldet sich erst nach der Wartezeit: Status nachziehen
        if (c.orientation === 'unavailable') {
            c.orientation = 'granted';
            this.renderCompassStatus();
        }
        if (!c.frame)
            c.frame = requestAnimationFrame(() => {
                c.frame = null;
                this.renderHeading();
            });
    }

    // Rose gegen die Blickrichtung drehen und sagen, wo die Sonne steht
    renderHeading() {
        let c = this.compass, turn = this.el.compassTurn;
        if (c.heading === null)
            return;
        c.rose.setAttribute('transform', 'rotate(' + (-c.heading).toFixed(1) + ' 160 160)');
        c.mark.setAttribute('visibility', 'visible');
        turn.hidden = c.azimuth === null;
        if (c.azimuth === null)
            return;
        let t = this.Chart.sunTurn(c.azimuth, c.heading);
        turn.textContent = this.t('compass' + t.side, {n: t.degrees});
        turn.classList.toggle('sv-compass-turn--ahead', t.side === 'ahead');
    }

    renderCompassStatus() {
        let c = this.compass, off = ['denied', 'unavailable'].includes(c.orientation);
        let lines = [this.t('compassorientation') + ': ' + this.t('perm' + c.orientation) + (off ? '. ' + this.t('compassnorthup') : '')];
        if (c.orientation === 'granted')
            lines.push(this.t('compassflat'));
        this.el.compassStatus.replaceChildren(...lines.map(l => this.html('div', null, l)));
    }

    // pos: berechnete Position aus renderMoment, dieselbe wie für die Kacheln
    renderCompass(pos) {
        let c = this.compass, st = this.state, loc = st.location;
        c.azimuth = pos ? pos.azimuthDeg : null;
        this.el.compassValue.textContent = pos ? this.Time.compass(pos.azimuthDeg, this.lang()) + ' ' + this.deg(pos.azimuthDeg) : '–';
        this.el.compassElevation.textContent = pos ? this.t('kpielevation') + ' ' + this.deg(pos.apparentElevationDeg)
                + (pos.aboveHorizon ? '' : ' (' + this.t('below') + ')') : '';
        this.el.compassLocation.textContent = !loc ? this.t('nolocationoption')
                : loc.source === 'manual' ? this.deg(loc.latitude, 4) + ', ' + this.deg(loc.longitude, 4) : loc.name;
        this.el.compassTime.textContent = this.germanDate(st.date) + ', ' + this.clockZone(this.minuteToMs(st.minute));
        c.pointer.setAttribute('visibility', pos ? 'visible' : 'hidden');
        if (pos) {
            c.pointer.setAttribute('transform', 'rotate(' + pos.azimuthDeg.toFixed(1) + ' 160 160)');
            c.pointer.setAttribute('class', pos.aboveHorizon ? '' : 'sv-compass-pointer--below');
        }
        this.renderHeading();
    }

    // ------------------------------------------------------------------ Bedienung

    setMinute(minute) {
        let st = this.state;
        st.minute = this.clampMinute(minute);
        if (st.timeNote) {
            st.timeNote = null;
            this.renderNotice();
        }
        this.renderMoment();
    }

    stopPlay() {
        if (this.state.playTimer) {
            clearInterval(this.state.playTimer);
            this.state.playTimer = null;
        }
        this.el.play.setAttribute('aria-pressed', 'false');
        this.el.play.textContent = '▶';
    }

    togglePlay() {
        let st = this.state;
        if (st.playTimer) {
            this.stopPlay();
            return;
        }
        if (st.minute >= st.day.minutes - 5)
            st.minute = 0;
        this.el.play.setAttribute('aria-pressed', 'true');
        this.el.play.textContent = '❚❚';
        st.playTimer = setInterval(() => {
            if (st.minute >= st.day.minutes - 5) {
                this.stopPlay();
                return;
            }
            this.setMinute(st.minute + 5);
        }, 40);
    }

    toast(text) {
        this.el.toast.textContent = text;
        this.el.toast.hidden = false;
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => {
            this.el.toast.hidden = true;
        }, 4000);
    }

    showTooltip(evt, lines) {
        let tip = this.el.tooltip;
        tip.replaceChildren();
        lines.forEach((line, i) => {
            if (i)
                tip.appendChild(this.html('br'));
            tip.appendChild(i === 0 ? this.html('b', null, line) : document.createTextNode(line));
        });
        tip.hidden = false;
        let w = tip.offsetWidth, h = tip.offsetHeight;
        let x = evt.clientX + 14, y = evt.clientY + 14;
        if (x + w > window.innerWidth - 8)
            x = evt.clientX - w - 14;
        if (y + h > window.innerHeight - 8)
            y = evt.clientY - h - 14;
        tip.style.left = x + 'px';
        tip.style.top = y + 'px';
    }

    hideTooltip() {
        this.el.tooltip.hidden = true;
    }

    tooltipFor(minute) {
        let st = this.state, C = this.Chart, lines = [this.clockZone(this.minuteToMs(minute))];
        if (st.curves && st.curves.apparent.length) {
            let az = C.interpolate(st.curves.azimuth, minute, true);
            lines.push(this.t('ttsun', {elevation: this.deg(C.interpolate(st.curves.apparent, minute)),
                azimuth: this.deg(az) + ' ' + this.Time.compass(az, this.lang())}));
        }
        let ghi = st.frames.ghi;
        for (let a of this.radiationAttrs()) {
            let r = this.radiationAt(a === this.radiationAttrs()[0] && ghi ? ghi.rows : this.radiationRows(a), minute);
            if (r)
                lines.push(st.metas[a].label + ' ' + this.num(r.value, 0) + ' W/m² · ' + this.t('clearskyshort', {value: this.num(r.cs, 0)})
                        + (r.k !== null ? ' · k ' + this.num(r.k, 2) : '') + (r.bad ? ' · ' + this.t('unplausible') : ''));
        }
        for (let a of this.sunAttrs()) {
            let m = this.measuredElevationAt(a, minute);
            if (m.point)
                lines.push(st.metas[a].label + ': ' + this.t('ttmeasuredelevation', {value: this.deg(m.point.elevation, 2),
                    diff: m.diff === null ? '–' : this.signed(m.diff)}));
        }
        for (let a of this.otherAttrs()) {
            let r = this.radiationAt((st.reduced[a] || []).map(x => ({minute: x.minutes, value: x.value})), minute);
            if (r)
                lines.push(st.metas[a].label + ' ' + this.num(r.value, Math.abs(r.value) >= 100 ? 0 : 1) + (st.metas[a].unit ? ' ' + st.metas[a].unit : ''));
        }
        return lines;
    }

    // Klicken und Ziehen in einem Zeitdiagramm setzt die Uhrzeit; Tooltip beim Überfahren
    bindTimeChart(svg, frameKey, frame) {
        let dragging = false;
        let frameOf = () => frame || this.state.frames[frameKey];
        let minuteFrom = evt => {
            let f = frameOf();
            return f ? Math.max(0, Math.min(this.state.day.minutes - 5, f.minuteAt(this.svgPoint(svg, evt).x))) : null;
        };
        svg.addEventListener('pointerdown', evt => {
            let m = minuteFrom(evt);
            if (m === null)
                return;
            dragging = true;
            svg.setPointerCapture(evt.pointerId);
            this.stopPlay();
            this.setMinute(m);
        });
        svg.addEventListener('pointermove', evt => {
            let m = minuteFrom(evt);
            if (m === null)
                return;
            if (dragging)
                this.setMinute(m);
            this.showTooltip(evt, this.tooltipFor(Math.round(m / 5) * 5));
        });
        svg.addEventListener('pointerup', () => {
            dragging = false;
        });
        svg.addEventListener('pointerleave', () => {
            dragging = false;
            this.hideTooltip();
        });
    }

    updateUrl() {
        if (!this.options.syncUrl)
            return;
        let st = this.state, url = new URL(window.location.href);
        // Vollbild-Kompass ohne date/time läuft mit „jetzt“ mit, dann gehört keine feste Zeit in die URL
        if (!this.compass.followTimer) {
            url.searchParams.set('date', st.date);
            url.searchParams.set('time', this.clock(this.minuteToMs(st.minute)));
        }
        if (st.attrs.length)
            url.searchParams.set('attrs', st.attrs.join(','));
        else
            url.searchParams.delete('attrs');
        for (let k of ['lat', 'lon', 'zone'])
            url.searchParams.delete(k);
        if (st.manual) {
            url.searchParams.set('lat', st.manual.lat);
            url.searchParams.set('lon', st.manual.lon);
            if (st.manual.zone !== this.options.timeZone)
                url.searchParams.set('zone', st.manual.zone);
        }
        window.history.replaceState(window.history.state, '', url.href);
    }
}
