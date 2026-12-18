import german from '../langs/de.js';

// Use SWAC's current dictionary and retain a fallback during asynchronous loading.
export function t(key, ...values) {
    const text = globalThis.swac?.lang?.getTranslationForId?.('PipelineEditor.' + key)
        ?? german[key] ?? key;
    return text.replace(/\{(\d+)\}/g, (match, i) => values[i] ?? match);
}

const periods = new Map([
    ['24 Stunden', 'form_filter_24h'], ['7 Tage', 'form_filter_7d'],
    ['30 Tage', 'form_filter_30d'], ['Alle Daten', 'form_filter_all']
]);

export function periodLabel(value) {
    return periods.has(value) ? t(periods.get(value)) : value;
}

export function bindLabel(element, key) {
    element.setAttribute('swac_lang', 'PipelineEditor.' + key);
    element.textContent = t(key);
}

// Keep the last rendered label so that a later language change cannot
// overwrite a newer status, a JSON preview or a user's input.
const bindings = new WeakMap();
export function showText(element, key, ...values) {
    const text = t(key, ...values);
    element.textContent = text;
    bindings.set(element, {key, values, text});
    element.dataset.pmBound = '';
}

export function translatePanel(root) {
    for (const el of root.querySelectorAll('[swac_lang^="PipelineEditor."]')) {
        el.textContent = t(el.getAttribute('swac_lang').split('.')[1]);
    }
    for (const el of root.querySelectorAll('[data-pm-initial]')) {
        showText(el, el.dataset.pmInitial.split('.')[1]);
        delete el.dataset.pmInitial;
    }
    for (const attr of ['aria-label', 'title', 'placeholder']) {
        const name = 'data-pm-' + attr;
        for (const el of root.querySelectorAll('[' + name + ']')) {
            el.setAttribute(attr, t(el.getAttribute(name)));
        }
    }
    for (const el of root.querySelectorAll('[data-pm-bound]')) {
        const binding = bindings.get(el);
        if (binding && binding.text === el.textContent) {
            showText(el, binding.key, ...binding.values);
        }
    }
}

const listeners = new WeakMap();
export function watchLanguage(editor) {
    const root = editor.root;
    const previous = listeners.get(root);
    if (previous) document.removeEventListener('swac_lang_loaded', previous);
    function refresh() {
        if (!root.isConnected) {
            document.removeEventListener('swac_lang_loaded', refresh);
            return;
        }
        translatePanel(root);
        if (editor.expandLabel && editor.expandButton) {
            const expanded = editor.expandButton.getAttribute('aria-pressed') === 'true'
                || editor.editorCard?.classList.contains('pm-editor-expanded');
            editor.expandLabel.textContent = t(expanded ? 'ui_collapse_view' : 'btn_expand_view');
            editor.expandButton.title = t(expanded ? 'ui_collapse_editor' : 'ui_expand_editor');
            editor.expandButton.setAttribute('aria-label', editor.expandButton.title);
        }
        // Redraw the canvas without rebuilding the form or rerunning a job.
        editor.renderFlow();
    }
    listeners.set(root, refresh);
    document.addEventListener('swac_lang_loaded', refresh);
    translatePanel(root);
    if (editor.expandLabel) editor.expandLabel.textContent = t('btn_expand_view');
    if (editor.expandButton) {
        editor.expandButton.title = t('ui_expand_editor');
        editor.expandButton.setAttribute('aria-label', editor.expandButton.title);
    }
}
