# Architektur

## Überblick

ClassicEar läuft als statische React-App auf GitHub Pages. Der Browser steuert den Import und speichert die geprüften Playlists auf dem Gerät. Ein Cloudflare Worker sucht die Werkdaten zu einzelnen Aufnahmen. GitHub Actions bereitet bei Bedarf die öffentlichen Spielvorlagen vor.

```mermaid
flowchart LR
  UI[React-App] --> Quiz[Quizlogik]
  UI --> Spotify[Spotify API und Web Playback SDK]
  UI -->|ISRC| Worker[Cloudflare Worker]
  Worker -->|Aufnahme und Werk| MB[MusicBrainz]
  Worker -->|Ergänzende Datierung| WD[Wikidata]
  Worker -->|Vorschläge| UI
  UI <-->|Geprüfte Playlists| Local[Browser-Speicher]
  CI[GitHub Actions] -->|Öffentliche Vorlagen| Build[GitHub Pages]
  Build --> UI
```

## Komponenten

| Bereich | Aufgabe | Code |
| --- | --- | --- |
| Oberfläche | Einstieg, Einstellungen, Fragen und Auswertung | `src/App.tsx`, `src/Quiz.tsx` |
| Quizlogik | Spielzustand, Auswahloptionen und Punkte | `src/game/quiz.ts` |
| Spotify | Anmeldung, Playlist-Zugriff und Wiedergabe | `src/providers/spotify/` |
| Import | Fortschritt, Prüfung und Speicherung | `src/providers/spotify/PlaylistImport.tsx`, `src/providers/spotify/lookup.ts`, `src/data/playlistStorage.ts` |
| Werkdaten | Einzelabfragen und Drosselung | `worker/index.ts`, `scripts/composition.ts`, `scripts/metadata.ts` |
| Öffentliche Vorlagen | Vorbereitung per Kommandozeile oder GitHub Actions | `scripts/prepare-playlists.ts`, `.github/workflows/deploy.yml` |
| Datenmodell | Validierung und Zuordnung der Werkdaten | `src/data/prepared.ts`, `src/data/works.ts` |

## Playlist-Import und Daten

1. Nach der Anmeldung lädt die App die ausgewählte Playlist direkt von Spotify. Sie ordnet vorhandene Werkdaten über die Playlist- und Titel-ID zu.
2. Der Browser sendet für unbekannte Aufnahmen jeweils eine ISRC als Text an `POST /lookup`. Playlistname, Spotify-IDs und Zugriffstoken bleiben dabei im Browser. Doppelte Kennungen fragt die App pro Import nur einmal ab.
3. Der Worker ermittelt das Werk und den Komponisten über MusicBrainz. Fehlt das Jahr, fragt er anhand der Werk-ID bei Wikidata nach. Die App zeigt auch Teilergebnisse an. Fehlende Angaben lassen sich von Hand oder per Datei ergänzen.
4. „Speichern und zum Spiel“ speichert die spielbaren Stücke im Local Storage des Browsers, getrennt nach Spotify-Konto. Die Einstellungen erlauben das Löschen aller gespeicherten Importe auf diesem Gerät.

Beim Build liest die App ausschließlich Vorlagen aus `assets/playlists/public/`. Frühere Importe direkt unter `assets/playlists/` bleiben außerhalb des Builds. Ergänzende Antwortmöglichkeiten stehen in `assets/quiz-options.json`. Während des Quiz erfolgen keine Live-Abfragen bei MusicBrainz oder Wikidata.

## Spiel und Speicherung

Die Quizlogik erzeugt aus vollständigen Werken eine gemischte Auswahl ohne doppelte Werke. Fragen und Antwortmöglichkeiten werden pro Runde erzeugt. Der Spielstand des Spotify-Quiz liegt im Arbeitsspeicher und geht beim Neuladen verloren.

Die Spotify-Anmeldung verwendet Authorization Code mit PKCE. Das Zugriffstoken bleibt im Speicher, das Aktualisierungstoken liegt für die Sitzung im Session Storage. Der Spotify-Client-Secret wird nur serverseitig verwendet. Demo- und lokale Zeitstrahlspiele nutzen zusätzlich den Browser-Speicher.

## Betrieb

In der Entwicklung und Vorschau stellt Vite denselben Endpunkt auf der Loopback-Adresse bereit. In der veröffentlichten App verweist `VITE_METADATA_WORKER_URL` auf den Worker. Fehlt die Adresse, bleiben manuelle Eingabe und Dateiimport verfügbar.

Der Worker prüft die Herkunft und das Format der Anfrage und begrenzt die Anfragen pro IP-Adresse. Ein gemeinsames Durable Object koordiniert die Abstände zwischen den Abfragen an die Metadatendienste. Es hält einen begrenzten Zwischenspeicher im Arbeitsspeicher und schreibt keine Daten auf den Datenträger. Details zur Einrichtung stehen in der [README](../README.md#deploy).
