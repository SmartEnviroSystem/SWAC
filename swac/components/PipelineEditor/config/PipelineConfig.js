/**
 * Friert ein Objekt sowie alle darin verschachtelten Objekte und Arrays
 * rekursiv ein, sodass sie nicht mehr verändert werden können.
 * Zyklische Referenzen werden über ein WeakSet abgefangen.
 *
 * @param {object} o - Das einzufrierende Objekt oder Array.
 * @param {WeakSet<object>} [seen=new WeakSet()] - Bereits besuchte Objekte (Schutz vor Endlosschleifen bei Zyklen).
 * @returns {object} Das (tief) eingefrorene Objekt.
 */
export const deepFreeze = (o, seen = new WeakSet()) => {
    // Primitive Werte, null und bereits besuchte Objekte direkt zurückgeben
    if (typeof o !== 'object' || o === null || seen.has(o)) {
        return o;
    }

    // Aktuelles Objekt merken, um Zyklen zu erkennen
    seen.add(o);

    // Alle eigenen aufzählbaren Werte (inkl. Array-Elemente) rekursiv einfrieren
    Object.values(o).forEach(v => {
        if (typeof v === 'object' && v !== null) {
            deepFreeze(v, seen);
        }
    });

    // Äußeres Objekt selbst schreibschützen
    return Object.freeze(o);
};

/**
 * Zentrale, tief eingefrorene Konfiguration für das Smart-Monitoring-Modul.
 * Alle Werte sind zur Laufzeit unveränderlich, um versehentliche Mutationen zu verhindern.
 */
export const CONFIG = deepFreeze({
    /** Standard-Storage-Name für SmartData-Abfragen. */
    storage: 'smartmonitoring',

    /** API-Endpunkte und Sammlungspfade für Daten- und Pipeline-Operationen. */
    endpoints: {
        collections: '/SmartData/smartdata/storage/getCollections',     // ?name=<storage>
        records:     '/SmartData/smartdata/records',                    // /<tabelle>?storage=<storage>
        collection:  '/SmartData/smartdata/collection',                 // /<tabelle>?storage=<storage>
        jobs:        'datajobs',
        jobParams:   'datajobs_params',
        pipelines:   'datapipelines',
        actions:     '/SmartDataJobs/smartdatajobs/pipelineexecution/getActionsDescription',
        jobActions:  '/SmartDataJobs/smartdatajobs/jobexecution/getActionsDescription'
    },

    /** Externe Bibliotheken, die dynamisch nachgeladen werden. */
    libs: {
        konva:       '/SWAC/swac/components/Visualmodel/libs/konva.min.js',
        visualmodel: '/SWAC/swac/components/Visualmodel/Visualmodel.js'
    },

    /** Vorausgewählte Startwerte für UI-Steuerelemente und Pipeline-Schritte. */
    defaults: {
        period: '7 Tage',
        periods: ['24 Stunden', '7 Tage', '30 Tage', 'Alle Daten'],
        filter: {
            column: '',
            operator: 'gt',
            value: '',
            enabled: false
        },
        scriptType: 'predefined',
        targetConfig: {
            format: 'table',
            writeMode: 'replace',
            includeTimestamp: true
        },
        consolidation: {
            matching_mode: 'intersection',
            tolerance_seconds: 30, // Zeitfenster in Sekunden zum Abgleich von Zeitreihen
            target_table: 'consolidated_timeseries'
        }
    },

    /** Validierungs- und Sicherheitsgrenzen für Eingaben und Skripte. */
    limits: {
        maxFilters: 20,
        maxScripts: 20,
        toleranceMin: 0,
        toleranceMax: 86400, // Maximal 24 Stunden (86.400 s) Toleranzfenster
        scriptMaxBytes: 100 * 1024 // 100 KB Limit für eigene Skripte
    },

    /** Reguläre Ausdrücke zur Prüfung von Bezeichnern und Dateinamen. */
    patterns: {
        tableName: /^[A-Za-z_][A-Za-z0-9_]*$/, // SQL-/Tabellenname: Start mit Buchstabe/Unterstrich
        scriptName: /^[A-Za-z0-9_.-]+\.py$/i // Nur Python-Dateien ohne Pfad-Sonderzeichen
    },

    /** Erlaubte Modi zum Zusammenführen von Zeitreihen bei der Konsolidierung. */
    matchingModes: ['intersection', 'union'],

    /** UI-Beschriftungen für Pipeline-Stufen und Ausführungszustände. */
    labels: {
        source: 'Quelle', consolidation: 'Konsolidierung',
        filter: 'Filter', script: 'Skript / Job', target: 'Ziel',
        run: {
            idle: '▶ Ausführen',
            running: '⏳ Läuft …',
            success: '✓ Erfolgreich',
            error: '✕ Fehlgeschlagen'
        }
    },

    // Übergangslösung, bis der ML-Server die Skripte liefert
    predefinedScripts: [
        {
            name: 'normalize_values.py',
            description: 'Werte aufbereiten',
            parameter: 'threshold=0.95'
        },
        {
            name: 'replace_null.py',
            description: 'Fehlende Werte ersetzen',
            parameter: 'ersatzwert=0'
        }
    ],

    // Welche Parameter pro Action im Formular erscheinen
    essentialParams: {
        PythonScript:     ['scriptPath', 'parameters', 'timeoutSeconds'],
        CheckNet:         ['url', 'statuscode', 'requestmethod'],
        CommandExecution: ['command', 'parameter'],
        ReadData:         ['smartdataurl', 'storage', 'collection', 'urlparams'],
        WriteData:        ['smartdataurl', 'storage', 'collection', 'requestmethod', 'prejobfield']
    },

    // Nur für den Mock, entfällt mit echtem /run
    mockRun: {
        source: 2000,
        consolidation: 1000,
        filter: 1000,
        script: 1500,
        target: 2000
    },

    // PipelineBackendClient
    draft: {
        schemaVersion: 'frontend-draft-2',
        fallbackOrigin: 'http://localhost:8080',
        localHosts: ['localhost', '127.0.0.1'],
        blockedPaths: /(?:\/startOnce|\/start|\/execute)(?:\/?|\?)/i
    }
});

/**
 * Baut eine URL mit optionalem Tabellenpfad und verpflichtendem `storage`-Query-Parameter.
 *
 * @param {string} path - Basis-Endpunktpfad.
 * @param {string} [table] - Optionaler Tabellen- oder Collection-Name.
 * @param {string} [storage=CONFIG.storage] - Name des Ziel-Storages.
 * @returns {string} URL-codierter Zielpfad mit `?storage=...`.
 */
export const url = (path, table, storage = CONFIG.storage) =>
    `${path}${table ? '/' + encodeURIComponent(table) : ''}?storage=${encodeURIComponent(storage)}`;