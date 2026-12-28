# Repo-Hinweise

ClassicEar ist ein Browser-Quiz mit React und TypeScript.

- Setup, Nutzung und Befehle: [README.md](README.md)
- Architektur und Datenfluss: [docs/architecture.md](docs/architecture.md)
- Spielablauf: [docs/game-concept.md](docs/game-concept.md)
- Einstieg und Oberfläche: `src/App.tsx`, `src/Quiz.tsx`
- Spiellogik: `src/game/`; Daten: `src/data/`; Spotify: `src/providers/spotify/`
- Playlist-Vorbereitung: `scripts/`, `worker/`

## Mindeststandard

- Änderungen klein halten und den Stil der angrenzenden Dateien übernehmen.
- TypeScript strikt und verständlich halten; `any` vermeiden.
- Bei Verhaltensänderungen passende Tests ergänzen oder aktualisieren.
- Daten wie CSVs und Audiodateien in `assets/` ablegen, außer Anwendung oder Tooling erfordern einen anderen Ort.
- Vor Abschluss `npm run lint` und `npm run typecheck` ausführen.
