// The two map plugins use the same single-result GeoJSON search.
export default async function searchPlace(endpoint, query) {
    const url = new URL(endpoint, document.baseURI);
    if (!query.trim())
        throw new Error('Bitte einen Ort eingeben.');
    url.searchParams.set('q', query.trim());
    url.searchParams.set('format', 'geojson');
    url.searchParams.set('limit', '1');
    const response = await fetch(url);
    if (!response.ok)
        throw new Error('Ortssuche fehlgeschlagen (HTTP ' + response.status + ').');
    const data = await response.json();
    const feature = data.features?.[0];
    if (!feature)
        throw new Error('Kein Ort gefunden.');
    return feature;
}
