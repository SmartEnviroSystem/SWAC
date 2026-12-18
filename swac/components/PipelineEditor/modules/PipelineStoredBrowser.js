import { showText, t } from './PipelineI18n.js';
import { CONFIG } from "../config/PipelineConfig.js";
import { getStoredPipeline, listPipelineEdges, listStoredPipelines } from "../backend/PipelineStorageClient.js";
import { getVisualDraftRecord, isVisualDraft } from "../storage/PipelineVisualStorage.js";
import { mountPipelineBackendWorkbench } from "../backend/PipelineBackendWorkbench.js";
import { loadStoredVisualTree } from "./PipelineVisualPersistence.js";

let editor = null;

export function initPipelineStoredBrowser(editorN) {
    editor = editorN;
}

async function listVisualDraftRecords() {
    const url = `${CONFIG.endpoints.records}/${encodeURIComponent(CONFIG.endpoints.draftPipelines)}?storage=${encodeURIComponent(CONFIG.storage)}`;
    const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'same-origin'
    });
    if (!response.ok) throw new Error(`SmartData HTTP ${response.status}`);
    const data = await response.json();
    const records = Array.isArray(data?.records) ? data.records : [];
    return records.filter(r => isVisualDraft(r.definition));
}

export function setupStoredPipelineBrowser() {
    editor.$('storedPipelinesRefresh')?.addEventListener('click', () => {
        void refreshStoredPipelines();
    });

    editor.$('storedPipelinesNewBackend')?.addEventListener('click', () => editor.openNewStoredBackendPipeline());

    editor.$('storedPipelinesLoad')?.addEventListener('click', () => {
        void loadSelectedPipelineAutomatically();
    });

    editor.$('storedPipelinesLoadVisual')?.addEventListener('click', () => {
        void loadStoredVisualTree();
    });

    editor.$('storedPipelineSelect')?.addEventListener('change', () => {
        const select = editor.$('storedPipelineSelect');
        updateVisualLoadButton(select);
        const preview = editor.$('storedPipelineJson');
        const details = editor.$('storedPipelineJsonDetails');

        if (preview) {
            showText(preview, 'ui_click_show_pipeline_json_to_load');
        }
        if (details) details.open = false;

        if (!select?.value) return;
        void loadSelectedPipelineAutomatically();
    });

    editor.$('backendPipelineClose')?.addEventListener('click', () => {
        closeBackendPipelineView();
    });

    editor.$('storedPipelinesView')?.addEventListener('click', () => {
        void showStoredPipeline();
    });
}

export async function refreshStoredPipelines(selectValue = null) {
    const select = editor.$('storedPipelineSelect');
    const status = editor.$('storedPipelineStatus');
    if (!select || !status) return;

    const previous = selectValue ?? select.value;
    select.disabled = true;
    showText(status, 'ui_loading_pipelines');

    try {
        const [drafts, backendPipelines] = await Promise.all([
            listVisualDraftRecords().catch(() => []),
            listStoredPipelines().catch(() => [])
        ]);

        const linkedBackendIds = new Set();
        select.replaceChildren();

        const placeholder = document.createElement('option');
        placeholder.value = '';
        showText(placeholder, 'ui_select_a_pipeline');
        select.appendChild(placeholder);

        for (const draft of drafts) {
            const draftId = Number(draft.id);
            if (!Number.isSafeInteger(draftId) || draftId <= 0) continue;

            const backendId = Number(draft.definition?.backend_pipeline_id);
            const hasBackend = Number.isSafeInteger(backendId) && backendId > 0;
            if (hasBackend) linkedBackendIds.add(backendId);

            const option = document.createElement('option');
            option.value = `draft:${draftId}`;
            option.dataset.draftId = String(draftId);
            if (hasBackend) option.dataset.backendId = String(backendId);

            const suffix = hasBackend ? ` · Backend #${backendId}` : t('ui_swac_draft_only');
            option.textContent = `${draft.name || 'Pipeline'} (SWAC #${draftId}${suffix})`;
            select.appendChild(option);
        }

        for (const record of backendPipelines) {
            const id = Number(record.id);
            if (!Number.isSafeInteger(id) || id <= 0 || linkedBackendIds.has(id)) continue;

            const option = document.createElement('option');
            option.value = `backend:${id}`;
            option.dataset.backendId = String(id);
            const startInfo = record.startjob_id != null ? ` · Startjob ${record.startjob_id}` : '';
            option.textContent = `${record.name || t('ui_backend_pipeline')} (Backend #${id}${startInfo})`;
            select.appendChild(option);
        }

        if ([...select.options].some(option => option.value === previous)) {
            select.value = previous;
        }
        const count = select.options.length - 1;
        showText(status, count === 1 ? 'ui_pipeline_loaded' : 'pipelines_loaded', count);
        updateVisualLoadButton(select);
    } catch (error) {
        showText(status, 'smartdata_error', error.message);
    } finally {
        select.disabled = false;
    }
}

export function openBackendRecordEditor(record) {
    const viewer = editor.$('backendPipelineViewer');
    if (!viewer) throw new Error(t('ui_backend_pipeline_viewer_unavailable'));

    const section = viewer.closest('section[data-pm-editor]');
    if (!section) throw new Error(t('ui_pipeline_editor_unavailable'));

    closeBackendPipelineView();

    editor.backendViewerHidden = [...section.children]
        .filter(el => el !== viewer && !el.classList.contains('pm-card-head'))
        .map(el => ({ element: el, display: el.style.display }));
    for (const item of editor.backendViewerHidden) item.element.style.display = 'none';

    const settings = editor.root.querySelector('section.pm-settings');
    if (settings) {
        editor.backendSettingsHidden = { element: settings, display: settings.style.display };
        settings.style.display = 'none';
    }

    viewer.hidden = false;
    viewer.style.display = 'block';

    try {
        editor.backendWorkbench = mountPipelineBackendWorkbench({
            viewer,
            record,
            jobs: editor.availableJobs || [],
            onClose: () => closeBackendPipelineView(),
            onSaved: async saved => {
                await refreshStoredPipelines(`backend:${saved.id}`);
                const status = editor.$('storedPipelineStatus');
                if (status) showText(status, 'backend_saved', saved.id);
            }
        });
    } catch (error) {
        closeBackendPipelineView();
        throw error;
    }

    viewer.scrollIntoView({ behavior: 'auto', block: 'nearest' });
}

export function closeBackendPipelineView() {
    editor.backendWorkbench?.destroy?.();
    editor.backendWorkbench = null;

    for (const item of editor.backendViewerHidden || []) item.element.style.display = item.display;
    editor.backendViewerHidden = [];

    if (editor.backendSettingsHidden) {
        editor.backendSettingsHidden.element.style.display = editor.backendSettingsHidden.display;
        editor.backendSettingsHidden = null;
    }

    const viewer = editor.$('backendPipelineViewer');
    if (viewer) {
        viewer.hidden = true;
        viewer.style.display = 'none';
    }
}

async function showStoredPipeline() {
    const select = editor.$('storedPipelineSelect');
    const status = editor.$('storedPipelineStatus');
    const preview = editor.$('storedPipelineJson');
    const details = editor.$('storedPipelineJsonDetails');
    const opt = select?.selectedOptions?.[0];

    if (!select?.value || !status || !preview || !details) {
        if (status) showText(status, 'ui_select_a_pipeline_first');
        return;
    }

    try {
        const draftId = opt?.dataset?.draftId;
        const backendId = opt?.dataset?.backendId;

        const payload = {};
        if (draftId) {
            payload.swac_draft = await getVisualDraftRecord(draftId);
        }
        if (backendId) {
            payload.backend_pipeline = await getStoredPipeline(backendId);
            payload.edges = await listPipelineEdges(backendId);
        }

        preview.textContent = JSON.stringify(payload, null, 2);
        details.open = true;
        showText(status, 'ui_pipeline_details_loaded_json_view');
    } catch (error) {
        showText(status, 'pipeline_error', error.message);
    }
}

async function loadSelectedPipelineAutomatically() {
    const select = editor.$('storedPipelineSelect');
    const status = editor.$('storedPipelineStatus');
    const opt = select?.selectedOptions?.[0];

    if (!select?.value || !opt) {
        if (status) showText(status, 'ui_select_a_saved_pipeline');
        return;
    }

    if (opt.dataset.draftId) {
        await loadStoredVisualTree();
        return;
    }

    const backendId = opt.dataset.backendId;
    if (!backendId) {
        if (status) showText(status, 'ui_invalid_pipeline_selection');
        return;
    }

    if (status) showText(status, 'ui_loading_backend_pipeline_and_connections');

    try {
        const record = await getStoredPipeline(backendId);
        const edges = await listPipelineEdges(record.id);
        openBackendRecordEditor({ ...record, edges });
        if (status) showText(status, 'backend_loaded', record.id, edges.length);
    } catch (error) {
        if (status) showText(status, 'loading_failed', error.message);
    }
}
function updateVisualLoadButton(select) {
    const button = editor.$('storedPipelinesLoadVisual');
    if (!button) return;

    const option = select?.selectedOptions?.[0];
    button.hidden = !select?.value || Boolean(option?.dataset?.draftId);
    button.style.display = button.hidden ? 'none' : '';
}