import { showText, t } from './PipelineI18n.js';
import {
    buildVisualDefinition,
    getVisualDraftRecord,
    persistVisualRecord,
    readVisualDefinition,
    registerJobPipelineFromVisual
} from "../storage/PipelineVisualStorage.js";
import {
    createEdgeRecord,
    deleteEdgeRecord,
    listPipelineEdges,
    updatePipelineRecord
} from "../backend/PipelineStorageClient.js";

import { checkResultTable, destination } from './PipelineResultExport.js';
import { resultFilter } from './PipelineConsolidation.js';
import { assertIdle, configKeys, migratedReader, syncMatchingPipeline } from './PipelineMatchingJobs.js';
import { prepareReadJob, syncDraftReadJob, READ_TEST_SIZE } from './PipelineReadJob.js';

let editor = null;

export function initPipelineVisualPersistence(editorN) {
    editor = editorN;
}

export function setupVisualPersistence() {
    editor.$('visualDbCreate')?.addEventListener('click', () => void persistVisualTree('POST'));
    editor.$('visualDbUpdate')?.addEventListener('click', () => void persistVisualTree('PUT'));

    editor.$('visualDbName')?.addEventListener('change', event => {
        const tree = (editor.pipelineTrees || []).find(t => t.id === editor.activeTreeId);
        if (tree && event.target.value.trim()) {
            tree.name = event.target.value.trim();
            editor.renderFlow();
        }
    });

    syncVisualPersistenceUi();
}

export function syncVisualPersistenceUi() {
    const tree = (editor.pipelineTrees || []).find(t => t.id === editor.activeTreeId);

    const name = editor.$('visualDbName');
    if (name && tree) name.value = tree.name;

    const update = editor.$('visualDbUpdate');
    if (update) update.disabled = !tree?.storedVisualId || editor.visualPersistenceBusy;

    const status = editor.$('visualDbStatus');
    if (status) {
        if (tree?.storedVisualId && tree?.backendPipelineId) {
            showText(status, 'backend_info', tree.storedVisualId, tree.backendPipelineId);
        } else if (tree?.storedVisualId) {
            showText(status, 'draft_id', tree.storedVisualId);
        } else {
            showText(status, 'ui_local_visualmodel_tree_not_saved_in');
        }
    }
}

function collectConfiguredJobIds(tree) {
    const ids = [];
    const mainJob = Number(tree?.data?.jobId);
    if (tree?.data?.scriptType === 'job' && Number.isSafeInteger(mainJob) && mainJob > 0) {
        ids.push(mainJob);
    }
    for (const extra of tree?.data?.extraScripts || []) {
        const extraJob = Number(extra?.jobId);
        if (extra?.scriptType === 'job' && Number.isSafeInteger(extraJob) && extraJob > 0) {
            ids.push(extraJob);
        }
    }
    return ids;
}

async function syncJobChainEdges(chainId, jobIds) {
    const existing = await listPipelineEdges(chainId);
    for (const edge of existing) {
        if (edge?.id != null) {
            await deleteEdgeRecord(edge.id);
        }
    }
    for (let i = 0; i < jobIds.length - 1; i++) {
        await createEdgeRecord({
            chainid: chainId,
            pre_job_id: jobIds[i],
            post_job_id: jobIds[i + 1],
            active: true,
            onerror: 'skip'
        });
    }
}

export function matchingReady(tree, definition = tree.storedVisualBaseline?.definition) {
    const data = tree.data;
    const saved = definition?.visualModel?.data;
    if (!data.consolidation?.configured || !tree.backendPipelineId || !data.consolidationWriterJobId
            || Number(definition?.backend_pipeline_id) !== Number(tree.backendPipelineId)
            || saved?.consolidationWriterJobId !== data.consolidationWriterJobId
            || !saved.consolidation?.configured || !destination(editor.availableTables, saved)
            || !destination(editor.availableTables, data) || data.target !== saved.target) return false;
    if (Boolean(data.consolidation.filtersSaved) !== Boolean(saved.consolidation.filtersSaved)) return false;
    try {
        if (JSON.stringify(resultFilter(data)) !== JSON.stringify(resultFilter(saved))) return false;
    } catch {
        return false;
    }
    return configKeys.every(key => data.consolidation[key] === saved.consolidation?.[key])
        && collectConfiguredJobIds(tree).join() === collectConfiguredJobIds({data: saved}).join();
}

export async function assertMatchingCurrent(tree) {
    const latest = await getVisualDraftRecord(tree.storedVisualId);
    if (!matchingReady(tree, latest.definition)) throw new Error(t('matching_save_first'));
}

async function persistMatchingTree(method, tree, name, snapshot, jobIds, status) {
    const target = destination(editor.availableTables, snapshot);
    if (!target || target.length > 63) throw new Error(t('matching_target_required'));
    if (!window.confirm(t('matching_save', name, target))) return;

    // Store an unlinked draft first. A conflict must stop us before changing job parameters.
    const previousId = method === 'PUT' && snapshot.consolidationWriterJobId
        ? Number(tree.backendPipelineId) : null;
    if (editor.isRunning) throw new Error(t('matching_busy'));
    resultFilter(snapshot);
    await checkResultTable(target);
    await assertIdle(previousId);
    const readerId = method === 'PUT' ? await migratedReader(tree.storedVisualId) : null;
    delete snapshot.consolidationWriterJobId;
    const draft = await persistVisualRecord({
        method, name, definition: buildVisualDefinition({data: snapshot}, editor.ownScripts || []),
        id: tree.storedVisualId, baseline: tree.storedVisualBaseline
    });
    tree.storedVisualId = Number(draft.id);
    tree.storedVisualBaseline = {name: draft.name, definition: draft.definition};
    tree.isDraft = true;
    tree.backendPipelineId = null;
    delete tree.data.consolidationWriterJobId;

    const {pipelineId, writer} = await syncMatchingPipeline({
        draftId: tree.storedVisualId, backendPipelineId: previousId, name, readerId,
        data: snapshot, intermediateJobIds: jobIds
    });
    snapshot.consolidationWriterJobId = writer;
    snapshot.consolidation.filtersSaved = true;
    const saved = await persistVisualRecord({
        method: 'PUT', name, id: tree.storedVisualId, baseline: tree.storedVisualBaseline,
        definition: buildVisualDefinition({data: snapshot}, editor.ownScripts || [], {backendPipelineId: pipelineId})
    });
    tree.name = saved.name;
    tree.backendPipelineId = pipelineId;
    tree.data.consolidationWriterJobId = writer;
    tree.data.consolidation.filtersSaved = true;
    tree.storedVisualBaseline = {name: saved.name, definition: saved.definition};
    editor.renderFlow();
    await editor.refreshStoredPipelines(`draft:${saved.id}`);
    syncVisualPersistenceUi();
    if (status) showText(status, 'matching_saved', pipelineId, target);
}

export async function persistVisualTree(method) {
    if (editor.visualPersistenceBusy) return;

    const status = editor.$('visualDbStatus');
    const tree = (editor.pipelineTrees || []).find(t => t.id === editor.activeTreeId);

    try {
        if (!tree) throw new Error(t('ui_no_visualmodel_tree_selected'));

        const name = editor.$('visualDbName')?.value?.trim() || tree.name || '';
        if (!name || name.length > 120) throw new Error(t('ui_enter_a_pipeline_name_with_to'));

        if (method === 'PUT' && !tree.storedVisualId) {
            throw new Error(t('ui_save_this_tree_as_a_new'));
        }

        // Preserve the existing explicit-job workflow; the generated read job is
        // only a standalone test, never a replacement for a linked pipeline.
        editor.visualPersistenceBusy = true;
        for (const id of ['visualDbCreate', 'visualDbUpdate']) {
            const button = editor.$(id);
            if (button) button.disabled = true;
        }
        const snapshot = structuredClone(tree.data);
        const jobIds = collectConfiguredJobIds({ data: snapshot });
        if (snapshot.consolidation?.configured && (snapshot.target || snapshot.consolidationWriterJobId)) {
            await persistMatchingTree(method, tree, name, snapshot, jobIds, status);
            return;
        }
        if (snapshot.consolidationWriterJobId) throw new Error(t('matching_save_first'));
        // A consolidation without a target can still be saved as a draft.
        if (snapshot.consolidation?.configured) jobIds.length = 0;
        const autoRead = !snapshot.consolidation?.configured && !jobIds.length && !tree.backendPipelineId;
        let readPlan = null;
        let readWarning = '';
        if (autoRead) {
            try {
                readPlan = await prepareReadJob(snapshot);
            } catch (error) {
                readWarning = error.message;
            }
        }
        const verb = method === 'PUT'
            ? t('update_question', name, tree.storedVisualId)
            : t('save_question', name);
        const backendHint = jobIds.length > 0
            ? t('linked_jobs', jobIds.join(' → '), jobIds.length > 1 ? ' & datajobs_edges' : '')
            : readPlan
                ? t('read_job', READ_TEST_SIZE)
                : t('draft_only', readWarning || t('no_auto_read'));

        if (!window.confirm(`${verb}${backendHint}`)) return;

        if (status) showText(status, 'ui_saving_pipeline_in_smartdata');

        let backendPipelineId = method === 'PUT' && !snapshot.consolidation?.configured ? (Number(tree.backendPipelineId) || null) : null;
        let backendNote = '';

        if (jobIds.length > 0) {
            const startJobId = jobIds[0];
            if (!backendPipelineId) {
                const { pipeline } = await registerJobPipelineFromVisual({
                    name,
                    desc: tree.data.description || null,
                    startjob_id: startJobId
                });
                backendPipelineId = Number(pipeline.id);
                if (jobIds.length > 1) {
                    await syncJobChainEdges(backendPipelineId, jobIds);
                }
                backendNote = ` + Backend-Pipeline ID ${backendPipelineId}`;
            } else {
                await updatePipelineRecord(backendPipelineId, {
                    name,
                    desc: tree.data.description || null,
                    startjob_id: startJobId
                });
                await syncJobChainEdges(backendPipelineId, jobIds);
                backendNote = t('backend_update', backendPipelineId);
            }
        } else {
            backendNote = t('ui_no_backend_job');
        }

        const definition = buildVisualDefinition({ ...tree, data: snapshot, backendPipelineId }, editor.ownScripts || [], { backendPipelineId });
        const saved = await persistVisualRecord({
            method,
            name,
            definition,
            id: tree.storedVisualId,
            baseline: tree.storedVisualBaseline
        });

        tree.name = saved.name;
        tree.storedVisualId = Number(saved.id);
        tree.backendPipelineId = backendPipelineId;
        tree.storedVisualBaseline = { name: saved.name, definition: saved.definition };
        tree.isDraft = true;

        // Persist the visual draft first, so a failed second write can be retried
        // with PUT using the same draft ID. Never mark the test job executable.
        if (autoRead) {
            if (readPlan) {
                try {
                    const readId = await syncDraftReadJob(saved.id, readPlan);
                    backendNote = t('read_saved', readId, READ_TEST_SIZE);
                } catch (error) {
                    backendNote = t('read_failed', error.message);
                }
            } else {
                backendNote = t('read_skip', readWarning);
            }
        }
        editor.renderFlow();
        await editor.refreshStoredPipelines(`draft:${saved.id}`);
        syncVisualPersistenceUi();

        if (status) {
            showText(status, 'saved_draft', saved.id, backendNote);
        }
    } catch (error) {
        if (status) showText(status, 'save_error', error.message);
    } finally {
        editor.visualPersistenceBusy = false;
        const button = editor.$('visualDbCreate');
        if (button) button.disabled = false;
        const update = editor.$('visualDbUpdate');
        if (update) update.disabled = !tree?.storedVisualId;
    }
}

export async function loadStoredVisualTree(preloaded = null) {
    const select = editor.$('storedPipelineSelect');
    const status = editor.$('storedPipelineStatus');
    const opt = select?.selectedOptions?.[0];

    try {
        const rawDraftId = preloaded?.id ?? opt?.dataset?.draftId ?? String(select?.value || '').replace(/^draft:/, '');
        if (!rawDraftId) throw new Error(t('ui_select_a_saved_pipeline'));

        const record = preloaded || await getVisualDraftRecord(rawDraftId);
        const parsed = readVisualDefinition(record.definition);

        for (const incoming of parsed.ownScripts) {
            const existing = (editor.ownScripts || []).find(s => s.name === incoming.name);
            if (existing && (existing.code !== incoming.code ||
                String(existing.description || '') !== String(incoming.description || '') ||
                String(existing.parameter || '') !== String(incoming.parameter || ''))) {
                throw new Error(t('custom_conflict', incoming.name));
            }
        }

        editor.closeBackendPipelineView();

        const alreadyOpen = (editor.pipelineTrees || []).find(t => t.storedVisualId === Number(record.id));
        if (alreadyOpen) {
            alreadyOpen.name = String(record.name || alreadyOpen.name);
            alreadyOpen.data = parsed.data;
            alreadyOpen.backendPipelineId = parsed.backendPipelineId;
            alreadyOpen.storedVisualBaseline = { name: record.name, definition: record.definition };
            editor.activateTree(alreadyOpen.id, 'source');
        } else {
            const tree = {
                id: editor.nextTreeId++,
                name: String(record.name || `VisualModel ${record.id}`),
                data: parsed.data,
                isDraft: true,
                storedVisualId: Number(record.id),
                backendPipelineId: parsed.backendPipelineId,
                storedVisualBaseline: { name: record.name, definition: record.definition }
            };

            for (const script of parsed.ownScripts) {
                if (!(editor.ownScripts || []).some(s => s.name === script.name)) {
                    editor.ownScripts.push(script);
                }
            }

            editor.pipelineTrees.push(tree);
            editor.activateTree(tree.id, 'source');
        }

        const backendText = parsed.backendPipelineId
            ? t('backend_id', parsed.backendPipelineId)
            : t('ui_swac_draft_only_no_linked_backend');

        if (status) {
            showText(status, 'pipeline_loaded', record.name, backendText);
        }
    } catch (error) {
        if (status) showText(status, 'visual_error', error.message);
    }
}