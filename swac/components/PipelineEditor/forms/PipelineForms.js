export const forms = {
    source: `
                <div class="pm-field">
                  <label for="fieldSource" swac_lang="PipelineEditor.form_source_label">
                    Quelltabelle auswählen
                  </label>
                  <select id="fieldSource" name="source" disabled>
                    <option value="" swac_lang="PipelineEditor.form_source_loading">Tabellen werden geladen ...</option>
                  </select>
                  <span id="sourceHelp" class="pm-field-help" data-pm-initial="PipelineEditor.form_source_help">
                    Die Tabellen werden aus SmartData geladen.
                  </span>
                </div>`,

    filter: `
                <div class="pm-field" id="filterModeGroup" hidden>
                  <label for="fieldFilterMode" swac_lang="PipelineEditor.filter_mode">Filter verknüpfen</label>
                  <select id="fieldFilterMode">
                    <option value="and" swac_lang="PipelineEditor.filter_and">UND</option>
                    <option value="or" swac_lang="PipelineEditor.filter_or">ODER</option>
                  </select>
                </div>
                <div class="pm-script-subheading" swac_lang="PipelineEditor.ui_time_range">Zeitraum</div>

                <div class="pm-field">
                  <label for="fieldPeriod" swac_lang="PipelineEditor.form_filter_label">Filterzeitraum auswählen</label>

                  <select id="fieldPeriod" name="period">
                    <option value="24 Stunden" swac_lang="PipelineEditor.form_filter_24h">24 Stunden</option>
                    <option value="7 Tage" swac_lang="PipelineEditor.form_filter_7d">7 Tage</option>
                    <option value="30 Tage" swac_lang="PipelineEditor.form_filter_30d">30 Tage</option>
                    <option value="Alle Daten" swac_lang="PipelineEditor.form_filter_all">Alle Daten</option>
                  </select>

                  <span class="pm-field-help" swac_lang="PipelineEditor.form_filter_help">
                    Zeitbereich für die ausgewählten Messdaten festlegen.
                  </span>
                </div>

                <div class="pm-script-subheading" swac_lang="PipelineEditor.ui_filter_condition_optional">
                  Filterbedingung (optional)
                </div>

                <div class="pm-field">
                  <label for="fieldFilterColumn" swac_lang="PipelineEditor.ui_measurement_or_column_name">
                    Messwert-/Spaltenname
                  </label>

                  <select id="fieldFilterColumn"
                          name="filterColumn" disabled>
                    <option value="" swac_lang="PipelineEditor.columns_loading">Spalten werden geladen ...</option>
                  </select>

                  <span id="filterColumnHelp" class="pm-field-help" data-pm-initial="PipelineEditor.ui_columns_are_loaded_from_smartdata_for">
                    Spalten der gewählten Quelle werden aus SmartData geladen.
                  </span>
                </div>

                <div class="pm-field">
                  <label for="fieldFilterOperator" swac_lang="PipelineEditor.ui_comparison_operator">
                    Vergleichsoperator
                  </label>

                  <select id="fieldFilterOperator" name="filterOperator">
                    <option value="gt" swac_lang="PipelineEditor.ui_greater_than">Größer als (&gt;)</option>
                    <option value="gte" swac_lang="PipelineEditor.ui_greater_than_or_equal_to">Größer oder gleich (&gt;=)</option>
                    <option value="lt" swac_lang="PipelineEditor.ui_less_than">Kleiner als (&lt;)</option>
                    <option value="lte" swac_lang="PipelineEditor.ui_less_than_or_equal_to">Kleiner oder gleich (&lt;=)</option>
                    <option value="eq" swac_lang="PipelineEditor.ui_equal_to">Gleich (=)</option>
                    <option value="neq" swac_lang="PipelineEditor.ui_not_equal_to">Ungleich (!=)</option>
                    <option value="contains" swac_lang="PipelineEditor.ui_contains">Enthält</option>
                  </select>
                </div>

                <div class="pm-field">
                  <label for="fieldFilterValue" swac_lang="PipelineEditor.ui_comparison_value">Vergleichswert</label>

                  <input id="fieldFilterValue"
                         name="filterValue"
                         type="text"
                         placeholder="z. B. 25">
                </div>


                <p class="pm-field-help" swac_lang="PipelineEditor.ui_preview_this_numeric_condition_on_the">
                  Bei zwei Quellen berücksichtigt die Vorschau alle aktiven Filter mit ihren Zeiträumen. Bei einer Quelle prüft sie die aktuelle Bedingung.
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

                  <p class="pm-field-help" swac_lang="PipelineEditor.ui_save_only_the_matches_from_this">
                  Die ausgewählten Zeilen direkt vor weiteren Jobs speichern. Jeder Export hängt die Zeilen erneut an.
                </p>

                  <button type="button"
                          class="pm-btn"
                          id="filterExportButton" swac_lang="PipelineEditor.btn_save_filter">
                    Filterergebnisse speichern
                  </button>

                  <p id="filterExportStatus"
                     class="pm-field-help"
                     role="status">
                  </p>

                </div>

                <span class="pm-field-help" swac_lang="PipelineEditor.ui_applying_the_settings_stores_the_configuration">
                  Übernehmen aktualisiert den Entwurf. Speichere die Pipeline, damit die Filter für die Konsolidierung im Backend gelten.
                </span>`,

    consolidation: `
                <p class="pm-field-help pm-con-intro" swac_lang="PipelineEditor.form_con_intro">
                  Zwei Tabellen nach Zeitstempel abgleichen oder Messwerte in Zeitfenstern mitteln. Tabelle A entspricht der Auswahl im Schritt „Quelle“.
                </p>

                <div class="pm-field">

                  <label for="fieldConSourceA" swac_lang="PipelineEditor.form_con_source_a">
                    Erste Datenquelle (A)
                  </label>

                  <select id="fieldConSourceA" disabled required>
                    <option value="" swac_lang="PipelineEditor.form_source_loading">Tabellen werden geladen ...</option>
                  </select>

                </div>

                <div class="pm-field">

                  <label for="fieldConSourceB" swac_lang="PipelineEditor.form_con_source_b">
                    Zweite Datenquelle (B)
                  </label>

                  <select id="fieldConSourceB" disabled required>
                    <option value="" swac_lang="PipelineEditor.form_source_loading">Tabellen werden geladen ...</option>
                  </select>

                </div>

                <div class="pm-field">

                  <label for="fieldConTimeA" swac_lang="PipelineEditor.form_con_time_a">
                    Zeitstempel-Spalte A
                  </label>

                  <select id="fieldConTimeA" required disabled>
                    <option value="" swac_lang="PipelineEditor.select_table_first_a">
                      Zuerst Tabelle A auswählen
                    </option>
                  </select>

                  <span id="conTimeHintA" class="pm-field-help"></span>

                </div>

                <div class="pm-field">

                  <label for="fieldConTimeB" swac_lang="PipelineEditor.form_con_time_b">
                    Zeitstempel-Spalte B
                  </label>

                  <select id="fieldConTimeB" required disabled>
                    <option value="" swac_lang="PipelineEditor.select_table_first_b">
                      Zuerst Tabelle B auswählen
                    </option>
                  </select>

                  <span id="conTimeHintB" class="pm-field-help"></span>

                </div>

                <div class="pm-field">
                  <label for="fieldConMethod" swac_lang="PipelineEditor.con_method">Verfahren</label>
                  <select id="fieldConMethod">
                    <option value="matching" swac_lang="PipelineEditor.con_matching">Zeitstempel-Matching</option>
                    <option value="windows" swac_lang="PipelineEditor.con_windows">Zeitfenster mit Mittelwerten</option>
                  </select>
                </div>
                <div class="pm-field" id="windowSettings" hidden>
                  <label for="fieldConWindow" swac_lang="PipelineEditor.con_window_size">Fenstergröße in Sekunden</label>
                  <input id="fieldConWindow" type="number" min="1" max="86400" step="1" value="30" required>
                  <span class="pm-field-help" swac_lang="PipelineEditor.con_window_help">Mittelwerte je Quelle und Messspalte</span>
                </div>
                <div class="pm-field">

                  <label for="fieldConMode" swac_lang="PipelineEditor.form_con_mode">Matching-Modus</label>

                  <select id="fieldConMode">
                    <option value="intersection" swac_lang="PipelineEditor.form_con_mode_intersection">
                      Intersection – nur passende Zeitpunkte
                    </option>

                    <option value="union" swac_lang="PipelineEditor.form_con_mode_union">
                      Union – auch nicht passende Datensätze
                    </option>
                  </select>

                </div>

                <div class="pm-field">

                  <label for="fieldConTolerance" swac_lang="PipelineEditor.form_con_tolerance">
                    Zeitliche Toleranz (Sekunden)
                  </label>

                  <input id="fieldConTolerance"
                         type="number"
                         min="0"
                         max="86400"
                         step="1"
                         required>

                </div>

                <p class="pm-field-help" swac_lang="PipelineEditor.ui_match_up_to_rows_per_source">
                  SmartDataLyser verarbeitet bis zu 10.000 Zeilen je Quelle. Die Vorschau zeigt bis zu fünf Ergebnisse nach der Filterung.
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

                  <strong swac_lang="PipelineEditor.ui_configuration_preview_json">Konfigurationsvorschau (JSON)</strong>

                  <p id="conPreviewHint" class="pm-field-help" data-pm-initial="PipelineEditor.form_con_preview_none">
                    Noch keine Konfiguration übernommen.
                  </p>

                  <pre id="consolidationJson"
                       aria-live="polite" data-pm-initial="PipelineEditor.form_con_preview_raw">Noch keine Konfiguration erzeugt.</pre>

                  <p class="pm-field-help" swac_lang="PipelineEditor.form_con_notice">
                    Konfiguration für den Entwurf.
                    Die Testvorschau führt keine Jobs aus
                    und speichert keine Daten.
                  </p>

                </div>`,

    script: `
                <div class="pm-script-modes"
                     role="group"
                     data-pm-aria-label="aria_choose_script_or_job" aria-label="Skript oder Job auswählen"
                     style="grid-template-columns:repeat(3,minmax(0,1fr))">

                  <button type="button"
                          class="pm-mode-btn"
                          data-script-mode="existing"
                          aria-pressed="true" swac_lang="PipelineEditor.script_mode_existing">
                    Skript
                  </button>

                  <button type="button"
                          class="pm-mode-btn"
                          data-script-mode="new"
                          aria-pressed="false" swac_lang="PipelineEditor.script_mode_new">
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

                  <div class="pm-script-subheading" swac_lang="PipelineEditor.job_panel_head">
                    Vorhandenen Job auswählen
                  </div>

                  <div class="pm-field">

                    <label for="fieldJob">Job</label>

                    <select id="fieldJob" name="job" disabled>
                      <option value="" swac_lang="PipelineEditor.jobs_loading">Jobs werden geladen ...</option>
                    </select>

                    <span class="pm-field-help" id="jobHelp" data-pm-initial="PipelineEditor.jobs_loading_msg">
                      Bestehende Jobs werden aus SmartData geladen.
                    </span>

                  </div>

                  <div id="jobDetails" aria-live="polite"></div>

                </div>

                <div id="existingScriptPanel" class="pm-script-panel">

                  <div class="pm-script-subheading" swac_lang="PipelineEditor.script_panel_head">
                    Skript aus der Liste auswählen
                  </div>

                  <div class="pm-field">

                    <label for="fieldScript" swac_lang="PipelineEditor.script_select_label">Skript auswählen</label>

                    <select id="fieldScript" name="script"></select>

                    <span class="pm-field-help" swac_lang="PipelineEditor.script_select_help">
                      Vorhandenes oder selbst erstelltes Skript auswählen.
                    </span>

                  </div>

                  <div class="pm-field">

                    <label for="fieldDescription" swac_lang="PipelineEditor.new_script_desc">Beschreibung</label>

                    <textarea id="fieldDescription"
                              name="description"
                              rows="3"></textarea>

                  </div>

                  <div class="pm-field">

                    <label for="fieldParameter" swac_lang="PipelineEditor.script_param_label">Parameter</label>

                    <input id="fieldParameter"
                           name="parameter"
                           type="text"
                           data-pm-placeholder="hint_threshold" placeholder="z. B. threshold=0.95">

                    <span class="pm-field-help" swac_lang="PipelineEditor.script_param_help">
                      Parameter für das ausgewählte Skript festlegen.
                    </span>

                  </div>

                  <div class="pm-field"
                       id="ownCodePreviewWrapper"
                       hidden>

                    <label swac_lang="PipelineEditor.script_code_label">Quellcode des eigenen Skripts</label>

                    <pre class="pm-custom-code-preview"
                         id="ownCodePreview"></pre>

                  </div>

                </div>

                <div id="newScriptPanel"
                     class="pm-script-panel"
                     hidden>

                  <div class="pm-script-subheading" swac_lang="PipelineEditor.ui_create_a_custom_python_script">
                    Eigenes Python-Skript erstellen
                  </div>

                  <div class="pm-field">

                    <label for="newScriptName" swac_lang="PipelineEditor.new_script_name">Skriptname</label>

                    <input id="newScriptName"
                           name="newScriptName"
                           type="text"
                           autocomplete="off"
                           data-pm-placeholder="hint_script_file" placeholder="z. B. meine_auswertung.py">

                  </div>

                  <div class="pm-field">

                    <label for="newScriptDescription" swac_lang="PipelineEditor.new_script_desc">
                      Beschreibung
                    </label>

                    <textarea id="newScriptDescription"
                              name="newScriptDescription"
                              rows="2"
                              data-pm-placeholder="hint_description" placeholder="Was macht das Skript?"></textarea>

                  </div>

                  <div class="pm-field">

                    <label for="newScriptParameter" swac_lang="PipelineEditor.new_script_param">
                      Parameter (optional)
                    </label>

                    <input id="newScriptParameter"
                           name="newScriptParameter"
                           type="text"
                           data-pm-placeholder="hint_factor" placeholder="z. B. faktor=2">

                  </div>

                  <div class="pm-field">

                    <label for="newScriptCode" swac_lang="PipelineEditor.new_script_code">Python-Code</label>

                    <textarea class="pm-code-editor"
                              id="newScriptCode"
                              name="newScriptCode"
                              spellcheck="false"
                              placeholder="def process(values):
    return [x * 2 for x in values]"></textarea>

                    <span class="pm-field-help" swac_lang="PipelineEditor.new_script_code_help">
                      Python-Code eingeben oder aus einer
                      .py-Datei übernehmen.
                    </span>

                  </div>

                  <div class="pm-field">

                    <label for="newScriptFile" swac_lang="PipelineEditor.new_script_file">
                      Vorhandene .py-Datei importieren (optional)
                    </label>

                    <input id="newScriptFile"
                           name="newScriptFile"
                           type="file"
                           accept=".py,text/x-python">

                    <span class="pm-field-help" swac_lang="PipelineEditor.new_script_file_help">
                      Dateigröße maximal 100 KB.
                    </span>

                  </div>

                </div>`,

    target: `
                <div class="pm-script-subheading" swac_lang="PipelineEditor.ui_configure_output">
                  Ausgabe festlegen
                </div>

                <!-- Vorhandene Zieltabelle auswählen -->

                <div class="pm-field">

                  <label for="targetPicker" swac_lang="PipelineEditor.ui_select_an_existing_target_table">
                    Vorhandene Zieltabelle auswählen
                  </label>

                  <select id="targetPicker"
                          name="target"
                          required>
                    <option value="" swac_lang="PipelineEditor.ui_select_a_table">Tabelle auswählen</option>
                  </select>

                  <p class="pm-field-help" swac_lang="PipelineEditor.ui_choose_a_suitable_export_table_or">
                    Für den Export eine passende Tabelle wählen
                    oder unten eine neue erstellen.
                  </p>

                  <!-- Neue Zieltabelle erstellen -->

                  <label for="fieldTarget" swac_lang="PipelineEditor.ui_new_target_table_name">
                    Name der neuen Zieltabelle
                  </label>

                  <input id="fieldTarget"
                         type="text"
                         maxlength="63"
                         data-pm-placeholder="hint_target" placeholder="z. B. pipeline_results_2026">

                  <button type="button"
                          class="pm-btn"
                          id="createResultTable" swac_lang="PipelineEditor.btn_create_table">
                    Neue Zieltabelle erstellen
                  </button>

                  <p class="pm-field-help"
                     id="createResultStatus"
                     role="status" data-pm-initial="PipelineEditor.ui_the_new_table_is_empty_apply">

                    Ziel übernehmen und Pipeline speichern. Beim Ausführen werden die Ergebnisse angehängt.

                  </p>

                </div>

                <div class="pm-field">

                  <label for="fieldTargetFormat" swac_lang="PipelineEditor.ui_output_format">
                    Ausgabeformat
                  </label>

                  <select id="fieldTargetFormat" name="targetFormat">

                    <option value="table" swac_lang="PipelineEditor.ui_smartdata_table">
                      SmartData-Tabelle
                    </option>

                    <option value="csv" swac_lang="PipelineEditor.ui_csv_configuration">
                      CSV (Konfiguration)
                    </option>

                    <option value="json" swac_lang="PipelineEditor.ui_json_configuration">
                      JSON (Konfiguration)
                    </option>

                  </select>

                </div>

                <div class="pm-field">

                  <label for="fieldTargetWriteMode" swac_lang="PipelineEditor.ui_write_mode">
                    Schreibmodus
                  </label>

                  <select id="fieldTargetWriteMode"
                          name="targetWriteMode">

                    <option value="replace" swac_lang="PipelineEditor.ui_replace">
                      Ersetzen
                    </option>

                    <option value="append" swac_lang="PipelineEditor.ui_append_records">
                      Datensätze anhängen
                    </option>

                    <option value="upsert" swac_lang="PipelineEditor.ui_update_or_insert">
                      Aktualisieren oder einfügen
                    </option>

                  </select>

                </div>

                <div class="pm-field">

                  <label>
                    <input id="fieldTargetTimestamp"
                           type="checkbox"
                           style="width:auto;margin-right:7px">

                    <span swac_lang="PipelineEditor.include_timestamp">Zeitstempel einschließen</span>
                  </label>

                  <span class="pm-field-help" swac_lang="PipelineEditor.ui_these_output_settings_are_stored_locally">
                    Für Konsolidierungen sind SmartData-Tabelle und Anhängen erforderlich.
                    Die Zeitstempeloption bleibt lokal.
                  </span>

                </div>`
};

export default forms;