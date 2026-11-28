# Musik: Lizenzen und Nachweise

## Stücke (MIDI)

Alle Stücke: **Musik von Tanner Helland**, Lizenz **Creative Commons Namensnennung 4.0 (CC BY 4.0)**,
<https://creativecommons.org/licenses/by/4.0/deed.de>.
Quelle: <https://github.com/tannerhelland/free-music> (Ordner `midi/`, Stand Commit f6bfe16).

Änderungen: Dateien umbenannt. In 13 Stücken wurde das Schlagzeug-Set „Power Kit“ (Programm 16 auf Kanal 10)
durch das Standard-Set (Programm 0) ersetzt, damit die Klangbank klein bleibt. Sonst unverändert.

Bewusst **nicht** übernommen: die Klavier-Bearbeitungen fremder Stücke („Aerith's Theme“, „Alagaesia and Eragon“),
„White Knight“ (Remix eines fremden Originals) und „Carol of the Bells“. Bei diesen gehört die Komposition nicht Tanner Helland.

| Datei | Originaltitel | Gebiete |
|---|---|---|
| `thronsaal.mid` | „Faith“ | gruft, gruft_halle |
| `gruft_ebenen.mid` | „Halls of Despair“ | ebene_fenra, ebene_grimmholt, ebene_kharrak, ebene_morwen, ebene_ossian, ebene_seraphine, ebene_skrivax, ebene_veyra, ebene_ysolde, gruft_schatz |
| `friedhof.mid` | „The Haunting“ | friedhof |
| `heerlager.mid` | „March of the Zargansk“ | gruft_heer |
| `arena.mid` | „Now or Never“ | gruft_arena |
| `arbeit.mid` | „Nevermore“ | gruft_felder, gruft_mine, gruft_steinbruch |
| `dienerquartier.mid` | „Hidden Tears“ | gruft_quartier |
| `dorf.mid` | „Home“ | dorf, kalmbach |
| `reise.mid` | „Familiar Roads“ | erzpass, grauhuegel, wegkreuz |
| `wald.mid` | „The Forest Awakes“ | wald, wildmark |
| `grenzstadt.mid` | „Leaving Millie“ | stadt |
| `koenigsstadt.mid` | „Cyaron's Gate“ | hauptstadt |
| `schloss.mid` | „Find You“ | schloss |
| `unterstadt.mid` | „Surreptitious“ | unterstadt |
| `kanaele.mid` | „Purgatory's Mansion“ | kanalgewoelbe |
| `zwerge.mid` | „Tiberian National Anthem“ | ebene_brakk, zwergenmine |
| `sumpf.mid` | „Lost Islands“ | ssarakh |
| `nebelsee.mid` | „Destiny“ | nebelsee |
| `tempel.mid` | „From Here“ | solvar |
| `feindfeste.mid` | „Dark Knight“ | kaldrun |
| `krieg.mid` | „Assault on Mist Castle“ | eisenfurt, schlachtfeld |
| `kampf.mid` | „Ominosity“ | Kampf |
| `weltkarte.mid` | „The Journey (Kroc's Theme)“ | oberwelt |

Abspann-Text im Spiel (Pflicht wegen CC BY):

> Musik: Tanner Helland (tannerhelland.com), CC BY 4.0. Klangbank: GeneralUser GS von S. Christian Collins.
> MIDI-Wiedergabe: Godot MIDI Player von Yui Kinomoto (MIT).

## Klangbank `crownfall_gm.sf2`

Verkleinerte Fassung von **GeneralUser GS v2.0.3** von S. Christian Collins
(<https://www.schristiancollins.com>, <https://github.com/mrbumpy409/GeneralUser-GS>).
Lizenz: freie Nutzung, auch kommerziell, Weitergabe in Software und Änderung ausdrücklich erlaubt
(„Please feel free to use it in your software projects, and to modify the SoundFont bank or its packaging to suit your needs.“).

Verkleinert mit `tools/musik/sf2_teilmenge.py`: nur die 43 Instrumente und nur die Tonbereiche, die die Stücke wirklich spielen,
auf 22 050 Hz und Mono umgerechnet. 32,3 MB → 10,1 MB.

## Abspielprogramm `addons/midi/`

**Godot MIDI Player für Godot 4** (Version 4.5.0) von Yui Kinomoto (arlez80), MIT-Lizenz (`addons/midi/LICENSE.txt`),
<https://bitbucket.org/arlez80/godot-midi-player-g4>. Reines GDScript, läuft also auch auf Android.
