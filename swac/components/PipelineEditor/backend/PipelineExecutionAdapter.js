/**
 * SmartDataJobs Pipeline API adapter.
 * Read-only action discovery.
 * Does not save or execute pipelines.
 */

const ACTIONS_ENDPOINT =
    '/SmartDataJobs/smartdatajobs/pipelineexecution/getActionsDescription';

export async function loadPipelineActions(fetchImpl = fetch) {
    const response = await fetchImpl(ACTIONS_ENDPOINT, {
        method: 'GET',
        headers: {
            'Accept': 'application/json'
        },
        credentials: 'same-origin'
    });

    if (!response.ok) {
        throw new Error(
            `Pipeline API: HTTP ${response.status}`
        );
    }

    const data = await response.json();

    if (!data || !Array.isArray(data.actions)) {
        throw new Error('Invalid pipeline action catalog.');
    }

    return data.actions;
}

export function findPipelineAction(actions, name) {
    return actions.find(action => action.name === name) || null;
}