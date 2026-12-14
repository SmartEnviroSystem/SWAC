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

import { syncMatchingPipeline } from './PipelineMatchingJobs.js';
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
            status.textContent = `SWAC-ID ${tree.storedVisualId} · ausführbar über Backend-ID ${tree.backendPipelineId}.`;
        } else if (tree?.storedVisualId) {
            status.textContent = `SWAC-Entwurf ID ${tree.storedVisualId} · keine ausführbare Gesamtpipeline.`;
        } else {
            status.textContent = 'Lokaler VisualModel-Baum · noch nicht in PostgreSQL gespeichert.';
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

async function persistMatchingTree(method, tree, name, snapshot, jobIds, status) {
    if (!window.confirm(`Pipeline "${name}" mit Zeitstempel-Matching und eigener Ergebnistabelle pro Lauf speichern?`)) return;
    if (status) status.textContent = 'Konsolidierungspipeline wird gespeichert …';

    // Persist the draft identity first so retries can reuse the same jobs.
    if (method === 'POST' && !tree.storedVisualId) {
        const saved = await persistVisualRecord({
            method: 'POST', name, definition: buildVisualDefinition({data: snapshot}, editor.ownScripts || [])
        });
        tree.storedVisualId = Number(saved.id);
        tree.storedVisualBaseline = {name: saved.name, definition: saved.definition};
        tree.isDraft = true;
    }

    const {pipelineId, writer} = await syncMatchingPipeline({
        draftId: tree.storedVisualId,
        backendPipelineId: Number(tree.backendPipelineId) || null,
        name, data: snapshot, intermediateJobIds: jobIds
    });
    snapshot.consolidationWriterJobId = writer;
    const definition = buildVisualDefinition({data: snapshot}, editor.ownScripts || [], {backendPipelineId: pipelineId});
    const saved = await persistVisualRecord({
        method: 'PUT', name, definition, id: tree.storedVisualId, baseline: tree.storedVisualBaseline
    });
    tree.name = saved.name;
    tree.backendPipelineId = pipelineId;
    tree.data.consolidationWriterJobId = writer;
    tree.storedVisualBaseline = {name: saved.name, definition: saved.definition};
    editor.renderFlow();
    await editor.refreshStoredPipelines(`draft:${saved.id}`);
    syncVisualPersistenceUi();
    if (status) status.textContent = `Gespeichert. Konsolidierungspipeline ${pipelineId} ist ausführbar.`;
}

export async function persistVisualTree(method) {
    if (editor.visualPersistenceBusy) return;

    const status = editor.$('visualDbStatus');
    const tree = (editor.pipelineTrees || []).find(t => t.id === editor.activeTreeId);

    try {
        if (!tree) throw new Error('Kein VisualModel-Baum ausgewählt.');

        const name = editor.$('visualDbName')?.value?.trim() || tree.name || '';
        if (!name || name.length > 120) throw new Error('Pipeline-Name: 1 bis 120 Zeichen erforderlich.');

        if (method === 'PUT' && !tree.storedVisualId) {
            throw new Error('Dieser Baum wurde noch nicht gespeichert. Bitte zuerst POST verwenden.');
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
        if (snapshot.consolidation?.configured) {
            await persistMatchingTree(method, tree, name, snapshot, jobIds, status);
            return;
        }
        if (snapshot.consolidationWriterJobId) {
            throw new Error('Die gespeicherte Pipeline ist mit Matching-Jobs verknüpft. Konfiguriere die Konsolidierung erneut.');
        }
        const autoRead = !jobIds.length && !tree.backendPipelineId;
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
            ? `Pipeline "${name}" (SWAC-ID ${tree.storedVisualId}) aktualisieren?`
            : `Pipeline "${name}" in PostgreSQL speichern?`;
        const backendHint = jobIds.length > 0
            ? `\nVerknüpfte Jobs (${jobIds.join(' → ')}) werden automatisch in datajobs_pipelines${jobIds.length > 1 ? ' & datajobs_edges' : ''} gespeichert.`
            : readPlan
                ? `\nSWAC-Entwurf + inaktiver ReadData-Testjob (max. ${READ_TEST_SIZE} Datensätze). Keine Gesamtpipeline.`
                : `\nNur SWAC-Entwurf. ${readWarning || 'Keine automatische ReadData-Erstellung für verknüpfte Pipelines.'}`;

        if (!window.confirm(`${verb}${backendHint}`)) return;

        if (status) status.textContent = 'Pipeline wird in SmartData gespeichert...';

        let backendPipelineId = method === 'PUT' ? (Number(tree.backendPipelineId) || null) : null;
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
                backendNote = ` + Backend-Pipeline ID ${backendPipelineId} aktualisiert`;
            }
        } else {
            backendNote = ' (ohne Backend-Job)';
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
                    backendNote = ` · ReadData-Testjob ID ${readId} gespeichert (inaktiv, max. ${READ_TEST_SIZE} Datensätze; keine Gesamtpipeline)`;
                } catch (error) {
                    backendNote = ` · Entwurf gespeichert, ReadData-Synchronisierung fehlgeschlagen: ${error.message}. Mit PUT erneut versuchen`;
                }
            } else {
                backendNote = ` · kein ReadData-Update: ${readWarning}. Ein älterer Testjob bleibt unverändert`;
            }
        }
        editor.renderFlow();
        await editor.refreshStoredPipelines(`draft:${saved.id}`);
        syncVisualPersistenceUi();

        if (status) {
            status.textContent = `Gespeichert: SWAC-ID ${saved.id}${backendNote}.`;
        }
    } catch (error) {
        if (status) status.textContent = `Speichern fehlgeschlagen: ${error.message}`;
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
        if (!rawDraftId) throw new Error('Bitte eine gespeicherte Pipeline auswählen.');

        const record = preloaded || await getVisualDraftRecord(rawDraftId);
        const parsed = readVisualDefinition(record.definition);

        for (const incoming of parsed.ownScripts) {
            const existing = (editor.ownScripts || []).find(s => s.name === incoming.name);
            if (existing && (existing.code !== incoming.code ||
                String(existing.description || '') !== String(incoming.description || '') ||
                String(existing.parameter || '') !== String(incoming.parameter || ''))) {
                throw new Error(`Eigenes Skript '${incoming.name}' existiert lokal mit anderem Code. Bitte zuerst einen Namenskonflikt lösen.`);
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
            ? ` (ausführbar über Backend-ID ${parsed.backendPipelineId})`
            : ' (nur SWAC-Entwurf, kein Backend-Job verknüpft)';

        if (status) {
            status.textContent = `SWAC-Pipeline "${record.name}" geladen${backendText}.`;
        }
    } catch (error) {
        if (status) status.textContent = `VisualModel-Laden fehlgeschlagen: ${error.message}`;
    }
}