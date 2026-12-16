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
            preview.textContent = 'Klicken Sie auf „Pipeline-JSON anzeigen“, um die Definition zu laden.';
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
    status.textContent = 'Pipelines werden geladen...';

    try {
        const [drafts, backendPipelines] = await Promise.all([
            listVisualDraftRecords().catch(() => []),
            listStoredPipelines().catch(() => [])
        ]);

        const linkedBackendIds = new Set();
        select.replaceChildren();

        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Pipeline auswählen';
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

            const suffix = hasBackend ? ` · Backend #${backendId}` : ' · nur SWAC-Entwurf';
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
            option.textContent = `${record.name || 'Backend-Pipeline'} (Backend #${id}${startInfo})`;
            select.appendChild(option);
        }

        if ([...select.options].some(option => option.value === previous)) {
            select.value = previous;
        }
        const count = select.options.length - 1;
        status.textContent = count === 1
            ? '1 Pipeline geladen.'
            : `${count} Pipelines geladen.`;
        updateVisualLoadButton(select);
    } catch (error) {
        status.textContent = `SmartData-Laden fehlgeschlagen: ${error.message}`;
    } finally {
        select.disabled = false;
    }
}

export function openBackendRecordEditor(record) {
    const viewer = editor.$('backendPipelineViewer');
    if (!viewer) throw new Error('Backend-Pipeline-Viewer fehlt.');

    const section = viewer.closest('section[aria-label="Pipeline-Editor"]');
    if (!section) throw new Error('Pipeline-Editor-Bereich fehlt.');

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
                if (status) status.textContent = `Pipeline ${saved.id} in datajobs_pipelines & datajobs_edges gespeichert.`;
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
        if (status) status.textContent = 'Bitte zuerst eine Pipeline auswählen.';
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
        status.textContent = 'Pipeline-Details geladen (JSON-Ansicht).';
    } catch (error) {
        status.textContent = `Pipeline konnte nicht geladen werden: ${error.message}`;
    }
}

async function loadSelectedPipelineAutomatically() {
    const select = editor.$('storedPipelineSelect');
    const status = editor.$('storedPipelineStatus');
    const opt = select?.selectedOptions?.[0];

    if (!select?.value || !opt) {
        if (status) status.textContent = 'Bitte eine gespeicherte Pipeline auswählen.';
        return;
    }

    if (opt.dataset.draftId) {
        await loadStoredVisualTree();
        return;
    }

    const backendId = opt.dataset.backendId;
    if (!backendId) {
        if (status) status.textContent = 'Ungültige Pipeline-Auswahl.';
        return;
    }

    if (status) status.textContent = 'Backend-Pipeline und Kanten werden geladen...';

    try {
        const record = await getStoredPipeline(backendId);
        const edges = await listPipelineEdges(record.id);
        openBackendRecordEditor({ ...record, edges });
        if (status) status.textContent = `Backend-Pipeline ${record.id} (${edges.length} Kante(n)) zur Bearbeitung geladen.`;
    } catch (error) {
        if (status) status.textContent = `Laden fehlgeschlagen: ${error.message}`;
    }
}
function updateVisualLoadButton(select) {
    const button = editor.$('storedPipelinesLoadVisual');
    if (!button) return;

    const option = select?.selectedOptions?.[0];
    button.hidden = !select?.value || Boolean(option?.dataset?.draftId);
    button.style.display = button.hidden ? 'none' : '';
}