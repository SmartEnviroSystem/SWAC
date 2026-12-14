/**
 * Friert ein Objekt sowie alle darin verschachtelten Objekte und Arrays
 * rekursiv ein, sodass sie nicht mehr verändert werden können.
 * Zyklische Referenzen werden über ein WeakSet abgefangen.
 */
export const deepFreeze = (o, seen = new WeakSet()) => {
    if (typeof o !== 'object' || o === null || seen.has(o)) {
        return o;
    }

    seen.add(o);

    Object.values(o).forEach(v => {
        if (typeof v === 'object' && v !== null) {
            deepFreeze(v, seen);
        }
    });

    return Object.freeze(o);
};

/**
 * Zentrale, tief eingefrorene Konfiguration für das Smart-Monitoring-Modul.
 */
export const CONFIG = deepFreeze({
    /** Standard-Storage-Name für SmartData-Abfragen. */
    storage: 'smartmonitoring',

    /** API-Endpunkte und Sammlungspfade für Daten-, Pipeline- und JobExecution-Operationen. */
    endpoints: {
        collections:    '/SmartData/smartdata/storage/getCollections',
        records:        '/SmartData/smartdata/records',
        collection:     '/SmartData/smartdata/collection',
        jobs:           'datajobs',
        jobParams:      'datajobs_params',
        pipelines:      'datajobs_pipelines',
        edges:          'datajobs_edges',
        logs:           'datajobs_log',
        draftPipelines: 'datapipelines',
        startPipeline:  '/SmartDataJobs/smartdatajobs/jobexecution/startPipeline',
        stopPipeline:   '/SmartDataJobs/smartdatajobs/jobexecution/stopPipeline',
        states:         '/SmartDataJobs/smartdatajobs/jobexecution/states',
        pipelineWriteConflicts: '/SmartDataJobs/smartdatajobs/jobexecution/pipelineWriteConflicts',
        jobActions:     '/SmartDataJobs/smartdatajobs/jobexecution/getActionsDescription'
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
            tolerance_seconds: 30
        }
    },

    /** Validierungs- und Sicherheitsgrenzen für Eingaben und Skripte. */
    limits: {
        maxFilters: 20,
        maxScripts: 20,
        toleranceMin: 0,
        toleranceMax: 86400,
        scriptMaxBytes: 100 * 1024
    },

    /** Reguläre Ausdrücke zur Prüfung von Bezeichnern und Dateinamen. */
    patterns: {
        tableName: /^[A-Za-z_][A-Za-z0-9_]*$/,
        scriptName: /^[A-Za-z0-9_.-]+\.py$/i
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

    essentialParams: {
        PythonScript:     ['scriptPath', 'parameters', 'timeoutSeconds'],
        CheckNet:         ['url', 'statuscode', 'requestmethod'],
        CommandExecution: ['command', 'parameter'],
        ReadData:         ['smartdataurl', 'storage', 'collection', 'urlparams'],
        WriteData:        ['smartdataurl', 'storage', 'collection', 'requestmethod', 'prejobfield']
    },

    draft: {
        schemaVersion: 'frontend-draft-2',
        fallbackOrigin: 'http://localhost:8080',
        localHosts: ['localhost', '127.0.0.1'],
        blockedPaths: /(?:\/startOnce|\/start|\/execute)(?:\/?|\?)/i
    }
});

export const url = (path, table, storage = CONFIG.storage) =>
    `${path}${table ? '/' + encodeURIComponent(table) : ''}?storage=${encodeURIComponent(storage)}`;