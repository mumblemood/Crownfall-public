# Crownfall · Daten

Öffentliche Dateien, die die Crownfall-App beim ersten Start nachlädt, damit das APK klein bleibt.
Die App speichert sie in ihren eigenen Daten; dort bleiben sie bei Updates erhalten.

| Datei | Inhalt |
|---|---|
| `musik/crownfall_gm.sf2` | Klangbank für die MIDI-Musik (Auszug aus GeneralUser GS von S. Christian Collins) |
| `musik/LIZENZEN.md` | Lizenzen und Nachweise |

## Dialog-Editor

`dialog-editor/` ist eine Web-App zum Bearbeiten der Gespräche, Personen und Items des Spiels auf dem Handy,
veröffentlicht über GitHub Pages: https://mumblemood.github.io/Crownfall-public/dialog-editor/

Hier liegt nur der Editor, keine Spieltexte. Er lädt die Spieldaten mit einem
persönlichen GitHub-Schlüssel aus dem Spiel-Repo und speichert sie dorthin zurück.
Der Quellcode wird im Spiel-Repo unter `tools/dialog_editor/` gepflegt und hierher kopiert.
