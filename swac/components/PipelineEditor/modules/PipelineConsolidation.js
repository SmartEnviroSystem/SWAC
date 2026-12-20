import { showText, t } from './PipelineI18n.js';
import { CONFIG } from '../config/PipelineConfig.js';

const hours = new Map([['Alle Daten', 0], ['24 Stunden', 24], ['7 Tage', 168], ['30 Tage', 720]]);

// Old preview fields used source_a.temperature. The API returns a_temperature.
function fieldPath(label) {
    const path = label.replace(/^source_([ab])\./, '$1_').split(/(?<!\\)\./);
    return path.map(part => part.replace(/\\([.\\])/g, '$1'));
}

export function resultFilter(pipeline) {
    const rules = [];
    for (const step of [pipeline, ...(pipeline.extraFilters || [])]) {
        const f = step.filter;
        if (!f?.enabled) continue;
        const period = hours.get(step.period || CONFIG.defaults.period);
        if (period === undefined) throw new Error(t('invalid_period'));
        if (!f.column && f.periodOnly && period) {
            rules.push({hours: period});
            continue;
        }
        const value = Number(f.value);
        if (!f.column || !String(f.value ?? '').trim() || !Number.isFinite(value)
                || (Number.isInteger(value) && !Number.isSafeInteger(value))) {
            throw new Error(t('ui_invalid_number_or_number_outside_the'));
        }
        rules.push({path: fieldPath(f.column), operator: f.operator, value, hours: period});
    }
    return {mode: pipeline.filterMode || 'and', rules};
}

export function consolidationRequest(config, filter) {
    const windows = config.method === 'windows';
    const datasources = ['a', 'b'].map(side => ({
        smartdataurl: '/SmartData', storage: CONFIG.storage,
        collection: config[`source_${side}`], dateattribute: config[`timestamp_column_${side}`]
    }));
    const settings = windows
        ? {auto_mapping: true, cluster_seconds: config.cluster_seconds, onlyclosedclusters: false}
        : {matching_mode: config.matching_mode, tolerance_seconds: config.tolerance_seconds};
    return {
        url: '/SmartDataLyser/smartdatalyser/aggregation/' + (windows ? 'temporalcluster' : 'timestampmatching'),
        body: {datasources, ...settings, result_filter: filter}
    };
}

export async function fetchConsolidation(config, filter, signal) {
    const {url, body} = consolidationRequest(config, filter);
    const response = await fetch(url, {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
        headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(data?.records) || data.errors?.length) {
        throw new Error(data?.message || data?.errors?.join?.(' ') || `SmartDataLyser HTTP ${response.status}`);
    }
    return data;
}

export function setupConsolidationPreview(editor) {
    const pipeline = editor.pipeline;
    const button = editor.$('submitSettings');
    const status = editor.$('consolidationPreviewStatus');
    const output = editor.$('consolidationPreviewOutput');
    const form = editor.$('detailsForm');
    if (![button, status, output, form].every(Boolean)) return;
    let revision = 0, pending = null;
    const current = () => editor.pipeline === pipeline && editor.$('submitSettings') === button;
    const reset = () => {
        revision++;
        pending?.abort();
        pending = null;
        button.disabled = false;
        status.textContent = '';
        output.hidden = true;
        output.textContent = '';
    };
    for (const field of form.querySelectorAll('input, select')) {
        field.addEventListener('input', reset);
        field.addEventListener('change', reset);
    }
    button.runPreview = async () => {
        reset();
        const token = revision;
        const stillCurrent = () => current() && revision === token;
        try {
            const config = editor.readConsolidationConfiguration();
            const error = editor.validateConsolidation(config);
            if (error) throw new Error(error);
            const types = ['a', 'b'].map(side => String(editor.consolidationColumns[side].find(
                c => c.name === config[`timestamp_column_${side}`]).type).toLowerCase());
            if (types.some(t => !/timestamp|datetime/.test(t))) throw new Error(t('ui_the_preview_requires_two_timestamp_columns'));
            const zoned = t => /timestamptz|with time zone/.test(t);
            if (zoned(types[0]) !== zoned(types[1])) throw new Error(t('ui_do_not_mix_timestamps_with_and'));
            pending = new AbortController();
            button.disabled = true;
            showText(status, 'ui_loading_both_sources_from_smartdata');
            const result = await fetchConsolidation(config, resultFilter(pipeline), pending.signal);
            if (!stillCurrent()) return;
            showText(status, 'filter_matches', result.records.length, result.unfilteredCount);
            output.textContent = JSON.stringify(result.records.slice(0, 5), null, 2);
            output.hidden = false;
            return true;
        } catch (error) {
            if (stillCurrent()) showText(status, 'con_error', error.message);
        } finally {
            if (stillCurrent()) {
                pending?.abort();
                pending = null;
                button.disabled = false;
            }
        }
    };
}
