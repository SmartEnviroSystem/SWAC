export const forms = {
    source: `
                <div class="pm-field">
                  <label for="fieldSource">
                    Quelltabelle auswählen
                  </label>
                  <select id="fieldSource" name="source" disabled>
                    <option value="">Tabellen werden geladen ...</option>
                  </select>
                  <span id="sourceHelp" class="pm-field-help">
                    Die Tabellen werden aus SmartData geladen.
                  </span>
                </div>`,

    filter: `
                <div class="pm-script-subheading">Zeitraum</div>

                <div class="pm-field">
                  <label for="fieldPeriod">Filterzeitraum auswählen</label>

                  <select id="fieldPeriod" name="period">
                    <option>24 Stunden</option>
                    <option>7 Tage</option>
                    <option>30 Tage</option>
                    <option>Alle Daten</option>
                  </select>

                  <span class="pm-field-help">
                    Zeitbereich für die ausgewählten Messdaten festlegen.
                  </span>
                </div>

                <div class="pm-script-subheading">
                  Filterbedingung (optional)
                </div>

                <div class="pm-field">
                  <label for="fieldFilterColumn">
                    Messwert-/Spaltenname
                  </label>

                  <select id="fieldFilterColumn"
                          name="filterColumn" disabled>
                    <option value="">Spalten werden geladen ...</option>
                  </select>

                  <span id="filterColumnHelp" class="pm-field-help">
                    Spalten der gewählten Quelle werden aus SmartData geladen.
                  </span>
                </div>

                <div class="pm-field">
                  <label for="fieldFilterOperator">
                    Vergleichsoperator
                  </label>

                  <select id="fieldFilterOperator" name="filterOperator">
                    <option value="gt">Größer als (&gt;)</option>
                    <option value="gte">Größer oder gleich (&gt;=)</option>
                    <option value="lt">Kleiner als (&lt;)</option>
                    <option value="lte">Kleiner oder gleich (&lt;=)</option>
                    <option value="eq">Gleich (=)</option>
                    <option value="neq">Ungleich (!=)</option>
                    <option value="contains">Enthält</option>
                  </select>
                </div>

                <div class="pm-field">
                  <label for="fieldFilterValue">Vergleichswert</label>

                  <input id="fieldFilterValue"
                         name="filterValue"
                         type="text"
                         placeholder="z. B. 25">
                </div>


                <p class="pm-field-help">
                  Numerische Vorschau der aktuellen Bedingung auf der
                  Quelle oder nach der konfigurierten Konsolidierung
                  (max. 10.000 Zeilen je Quelle).
                  Ohne Zeitraum und weitere Filter.
                  Bis zu fünf Beispieldatensätze werden angezeigt.
                </p>

                <p id="filterPreviewStatus"
                   class="pm-field-help"
                   role="status"
                   aria-live="polite">
                </p>

                <pre id="filterPreviewOutput"
                     style="white-space:pre-wrap;
                            overflow-wrap:anywhere;
                            max-height:220px;
                            overflow:auto"
                     hidden></pre>

                <!-- Filterergebnisse speichern -->

                <div id="filterExportPanel" hidden>

                  <p class="pm-field-help">
                    Nur die Ergebnisse dieser Filtervorschau vor der Python-Verarbeitung speichern.
                    Ohne Zeitraum, weitere Filter oder JobRunner.
                    Jeder neue Export fügt Zeilen hinzu.
                    Beide Quelldatensätze bleiben einschließlich
                    ihrer Zeitstempel im JSON erhalten.
                  </p>

                  <button type="button"
                          class="pm-btn"
                          id="filterExportButton">
                    Filterergebnisse speichern
                  </button>

                  <p id="filterExportStatus"
                     class="pm-field-help"
                     role="status">
                  </p>

                </div>

                <span class="pm-field-help">
                  Änderungen übernehmen speichert nur die Konfiguration
                  im Browser. Die Vorschau ändert keine Daten.
                  JobRunner-Anbindung folgt separat.
                </span>`,

    consolidation: `
                <p class="pm-field-help pm-con-intro">
                  Zeitbasiertes Matching aus dem
                  Datenkonsolidierungs-Mockup.
                  Tabelle A wird mit dem Schritt „Quelle“ synchronisiert.
                </p>

                <div class="pm-field">

                  <label for="fieldConSourceA">
                    Erste Datenquelle (A)
                  </label>

                  <select id="fieldConSourceA" disabled required>
                    <option value="">Tabellen werden geladen ...</option>
                  </select>

                </div>

                <div class="pm-field">

                  <label for="fieldConSourceB">
                    Zweite Datenquelle (B)
                  </label>

                  <select id="fieldConSourceB" disabled required>
                    <option value="">Tabellen werden geladen ...</option>
                  </select>

                </div>

                <div class="pm-field">

                  <label for="fieldConTimeA">
                    Zeitstempel-Spalte A
                  </label>

                  <select id="fieldConTimeA" required disabled>
                    <option value="">
                      Zuerst Tabelle A auswählen
                    </option>
                  </select>

                  <span id="conTimeHintA" class="pm-field-help"></span>

                </div>

                <div class="pm-field">

                  <label for="fieldConTimeB">
                    Zeitstempel-Spalte B
                  </label>

                  <select id="fieldConTimeB" required disabled>
                    <option value="">
                      Zuerst Tabelle B auswählen
                    </option>
                  </select>

                  <span id="conTimeHintB" class="pm-field-help"></span>

                </div>

                <div class="pm-field">

                  <label for="fieldConMode">Matching-Modus</label>

                  <select id="fieldConMode">
                    <option value="intersection">
                      Intersection – nur passende Zeitpunkte
                    </option>

                    <option value="union">
                      Union – auch nicht passende Datensätze
                    </option>
                  </select>

                </div>

                <div class="pm-field">

                  <label for="fieldConTolerance">
                    Zeitliche Toleranz (Sekunden)
                  </label>

                  <input id="fieldConTolerance"
                         type="number"
                         min="0"
                         max="86400"
                         step="1"
                         required>

                </div>

                <div class="pm-field">

                  <label for="fieldConTarget">
                    Zieltabelle der Konsolidierung
                  </label>

                  <input id="fieldConTarget"
                         type="text"
                         required
                         placeholder="consolidated_timeseries">

                </div>


                <p class="pm-field-help">
                  Zeitliches Matching der geladenen Daten
                  (max. 10.000 pro Quelle).
                  Bis zu fünf Ergebnisbeispiele.
                  Keine Speicherung, keine Filter und keine Job-Ausführung.
                </p>

                <p id="consolidationPreviewStatus"
                   class="pm-field-help"
                   role="status"
                   aria-live="polite">
                </p>

                <pre id="consolidationPreviewOutput"
                     style="white-space:pre-wrap;
                            overflow-wrap:anywhere;
                            max-height:220px;
                            overflow:auto"
                     hidden></pre>

                <div class="pm-con-preview">

                  <strong>Konfigurationsvorschau (JSON)</strong>

                  <p id="conPreviewHint" class="pm-field-help">
                    Noch keine Konfiguration übernommen.
                  </p>

                  <pre id="consolidationJson"
                       aria-live="polite">Noch keine Konfiguration erzeugt.</pre>

                  <p class="pm-field-help">
                    Konfiguration für den Entwurf.
                    Die Testvorschau führt keine Jobs aus
                    und speichert keine Daten.
                  </p>

                </div>`,

    script: `
                <div class="pm-script-modes"
                     role="group"
                     aria-label="Skript oder Job auswählen"
                     style="grid-template-columns:repeat(3,minmax(0,1fr))">

                  <button type="button"
                          class="pm-mode-btn"
                          data-script-mode="existing"
                          aria-pressed="true">
                    Skript
                  </button>

                  <button type="button"
                          class="pm-mode-btn"
                          data-script-mode="new"
                          aria-pressed="false">
                    Eigenes Skript
                  </button>

                  <button type="button"
                          class="pm-mode-btn"
                          data-script-mode="job"
                          aria-pressed="false">
                    Job
                  </button>

                </div>

                <div id="existingJobPanel"
                     class="pm-script-panel"
                     hidden>

                  <div class="pm-script-subheading">
                    Vorhandenen Job auswählen
                  </div>

                  <div class="pm-field">

                    <label for="fieldJob">Job</label>

                    <select id="fieldJob" name="job" disabled>
                      <option value="">Jobs werden geladen ...</option>
                    </select>

                    <span class="pm-field-help" id="jobHelp">
                      Bestehende Jobs werden aus SmartData geladen.
                    </span>

                  </div>

                  <div id="jobDetails" aria-live="polite"></div>

                </div>

                <div id="existingScriptPanel" class="pm-script-panel">

                  <div class="pm-script-subheading">
                    Skript aus der Liste auswählen
                  </div>

                  <div class="pm-field">

                    <label for="fieldScript">Skript auswählen</label>

                    <select id="fieldScript" name="script"></select>

                    <span class="pm-field-help">
                      Vorhandenes oder selbst erstelltes Skript auswählen.
                    </span>

                  </div>

                  <div class="pm-field">

                    <label for="fieldDescription">Beschreibung</label>

                    <textarea id="fieldDescription"
                              name="description"
                              rows="3"></textarea>

                  </div>

                  <div class="pm-field">

                    <label for="fieldParameter">Parameter</label>

                    <input id="fieldParameter"
                           name="parameter"
                           type="text"
                           placeholder="z. B. threshold=0.95">

                    <span class="pm-field-help">
                      Parameter für das ausgewählte Skript festlegen.
                    </span>

                  </div>

                  <div class="pm-field"
                       id="ownCodePreviewWrapper"
                       hidden>

                    <label>Quellcode des eigenen Skripts</label>

                    <pre class="pm-custom-code-preview"
                         id="ownCodePreview"></pre>

                  </div>

                </div>

                <div id="newScriptPanel"
                     class="pm-script-panel"
                     hidden>

                  <div class="pm-script-subheading">
                    Eigenes Python-Skript erstellen
                  </div>

                  <div class="pm-field">

                    <label for="newScriptName">Skriptname</label>

                    <input id="newScriptName"
                           name="newScriptName"
                           type="text"
                           autocomplete="off"
                           placeholder="z. B. meine_auswertung.py">

                  </div>

                  <div class="pm-field">

                    <label for="newScriptDescription">
                      Beschreibung
                    </label>

                    <textarea id="newScriptDescription"
                              name="newScriptDescription"
                              rows="2"
                              placeholder="Was macht das Skript?"></textarea>

                  </div>

                  <div class="pm-field">

                    <label for="newScriptParameter">
                      Parameter (optional)
                    </label>

                    <input id="newScriptParameter"
                           name="newScriptParameter"
                           type="text"
                           placeholder="z. B. faktor=2">

                  </div>

                  <div class="pm-field">

                    <label for="newScriptCode">Python-Code</label>

                    <textarea class="pm-code-editor"
                              id="newScriptCode"
                              name="newScriptCode"
                              spellcheck="false"
                              placeholder="def process(values):
    return [x * 2 for x in values]"></textarea>

                    <span class="pm-field-help">
                      Python-Code eingeben oder aus einer
                      .py-Datei übernehmen.
                    </span>

                  </div>

                  <div class="pm-field">

                    <label for="newScriptFile">
                      Vorhandene .py-Datei importieren (optional)
                    </label>

                    <input id="newScriptFile"
                           name="newScriptFile"
                           type="file"
                           accept=".py,text/x-python">

                    <span class="pm-field-help">
                      Dateigröße maximal 100 KB.
                    </span>

                  </div>

                </div>`,

    target: `
                <div class="pm-script-subheading">
                  Ausgabe festlegen
                </div>

                <!-- Vorhandene Zieltabelle auswählen -->

                <div class="pm-field">

                  <label for="targetPicker">
                    Vorhandene Zieltabelle auswählen
                  </label>

                  <select id="targetPicker"
                          name="target"
                          required>
                    <option value="">Tabelle auswählen</option>
                  </select>

                  <p class="pm-field-help">
                    Für den Export eine passende Tabelle wählen
                    oder unten eine neue erstellen.
                  </p>

                  <!-- Neue Zieltabelle erstellen -->

                  <label for="fieldTarget">
                    Name der neuen Zieltabelle
                  </label>

                  <input id="fieldTarget"
                         type="text"
                         maxlength="63"
                         placeholder="z. B. pipeline_results_2026">

                  <button type="button"
                          class="pm-btn"
                          id="createResultTable">
                    Neue Zieltabelle erstellen
                  </button>

                  <p class="pm-field-help"
                     id="createResultStatus"
                     role="status">

                    Die neue Tabelle ist zunächst leer.
                    Danach Änderungen übernehmen und die
                    Treffer im Filter speichern.

                  </p>

                </div>

                <div class="pm-field">

                  <label for="fieldTargetFormat">
                    Ausgabeformat
                  </label>

                  <select id="fieldTargetFormat" name="targetFormat">

                    <option value="table">
                      SmartData-Tabelle
                    </option>

                    <option value="csv">
                      CSV (Konfiguration)
                    </option>

                    <option value="json">
                      JSON (Konfiguration)
                    </option>

                  </select>

                </div>

                <div class="pm-field">

                  <label for="fieldTargetWriteMode">
                    Schreibmodus
                  </label>

                  <select id="fieldTargetWriteMode"
                          name="targetWriteMode">

                    <option value="replace">
                      Ersetzen
                    </option>

                    <option value="append">
                      Datensätze anhängen
                    </option>

                    <option value="upsert">
                      Aktualisieren oder einfügen
                    </option>

                  </select>

                </div>

                <div class="pm-field">

                  <label>
                    <input id="fieldTargetTimestamp"
                           type="checkbox"
                           style="width:auto;margin-right:7px">

                    Zeitstempel einschließen
                  </label>

                  <span class="pm-field-help">
                    Diese Optionen werden vorerst nur lokal
                    als Zielkonfiguration gespeichert.
                  </span>

                </div>`
};

export default forms;