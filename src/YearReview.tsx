import {useState} from 'react';
import {eligiblePieces} from './game/quiz';
import {ArrowRight} from 'lucide-react';
import {WorkEditor,WorkSummary} from './WorkDetails';
import {readCompositions} from './data/storage';
import {tracksForGame, type PlaylistTrack, type YearMode} from './data/years';
import type {Track} from './game/engine';

type Props = {
  lang: 'de' | 'en';
  tracks: PlaylistTrack[];
  onChange: (tracks: PlaylistTrack[]) => void;
  onReady: (tracks: Track[]) => void;
  spotify?: boolean;
  review?: boolean;
};

export function YearReview({lang, tracks, onChange, onReady, spotify, review}: Props) {
  const de = lang === 'de';
  const [mode, setMode] = useState<YearMode>(() =>
    review || tracks.some(t => t.compositionYear && (spotify || !t.year)) ? 'composition' : 'release');
  const [explicit, setExplicit] = useState(true);
  const [report, setReport] = useState('');
  const [importVersion, setImportVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const composing = mode === 'composition';
  const visible = explicit ? tracks : tracks.filter(t => !t.explicit);
  const dated = tracksForGame(visible, mode);
  const playable = review ? eligiblePieces(dated) : dated;
  const minimum = review ? 1 : 2;
  const missing = visible.length - playable.length;
  const release = de ? 'Erscheinungsjahr' : 'Release year';
  const composition = de ? 'Kompositionsjahr' : 'Composition year';

  function edit(track: PlaylistTrack, value: string) {
    const year = value === '' ? undefined : Number(value);
    if (year === undefined) {
      if (!composing || !track.year) return;
    } else if (!Number.isInteger(year) || year < 1000 || year > 2100) return;
    const change = composing ? {compositionYear: year} : {year, yearSource: 'manual' as const};
    onChange(tracks.map(t => t.id === track.id ? {...t, ...change} : t));
  }

  async function importYears(file: File) {
    setLoading(true);
    try {
      const works = readCompositions(await file.text(), file.name, tracks);
      onChange(tracks.map(t => works.has(t.id) ? {...t, ...works.get(t.id)} : t));
      setImportVersion(v => v + 1);
      setReport(de ? `${works.size} Titel eindeutig zugeordnet.` : `${works.size} tracks matched uniquely.`);
    } catch {
      setReport(de ? 'Import fehlgeschlagen. Prüfe die Spalten und Jahreszahlen.' : 'Import failed. Check column names and years.');
    } finally {
      setLoading(false);
    }
  }

  return <form onSubmit={e => {e.preventDefault(); if (playable.length >= minimum && !loading) onReady(playable)}}>
    <div className="panel year-review">
      <div className="panel-heading">
        <span>{review ? (de?'WERKDATEN PRÜFEN':'REVIEW WORKS') : de ? 'JAHRE PRÜFEN' : 'REVIEW YEARS'}</span>
        <small aria-live="polite">{playable.length} {de ? 'spielbar' : 'playable'}</small>
      </div>
      {!review && <div className="year-modes" role="group" aria-label={de ? 'Jahr für den Zeitstrahl' : 'Timeline year'}>
        <button type="button" aria-pressed={!composing} onClick={() => setMode('release')}>{release}</button>
        <button type="button" aria-pressed={composing} onClick={() => setMode('composition')}>{composition}</button>
      </div>}
      {composing ? <p>{de
        ? 'Für Klassik zählt das Jahr, in dem das Werk oder der Satz komponiert wurde. Leere Felder überspringt das Spiel.'
        : 'For classical music, use the year the work or movement was composed. Tracks with empty fields are skipped.'}</p>
        : spotify && <p>{de
          ? 'Spotify liefert das Erscheinungsjahr des Albums. Bei Neuauflagen oder Sammlungen kann es abweichen.'
          : 'Spotify supplies the album release year. Reissues and compilations may have different dates.'}</p>}
      {spotify && composing && <details>
        <summary>{de ? 'Kompositionsjahre importieren' : 'Import composition years'}</summary>
        <p>{de
          ? 'CSV oder JSON mit title und composition_year. Optional sind artist, piece, composer, era und piece_type. Nur eindeutige Treffer werden übernommen.'
          : 'Use CSV or JSON with title and composition_year. Optional fields include artist, piece, composer, era and piece_type. Only unique matches are applied.'}</p>
        <input aria-label={de ? 'Jahresdatei' : 'Year file'} type="file" accept=".csv,.json" disabled={loading}
          onChange={e => {const file=e.target.files?.[0]; if(file) void importYears(file); e.target.value=''}}/>
        <p role="status">{report}</p>
      </details>}
      {spotify && !review && <label className="spotify-explicit"><input type="checkbox" checked={explicit}
        onChange={e => setExplicit(e.target.checked)}/>{de ? 'Titel mit explizitem Inhalt erlauben' : 'Allow explicit tracks'}</label>}
      {missing > 0 && <p className="missing-years">{review ? (de ? `Unvollständige Werkdaten · ${missing}` : `Incomplete works · ${missing}`) : de ? `Ohne Jahresangabe ausgeschlossen · ${missing}` : `Skipped without a year · ${missing}`}</p>}
      <div className="year-list" key={mode + importVersion}>
        {visible.map(track => {
          const value = composing ? track.compositionYear : track.year;
          const label = composing && track.piece || track.title;
          return <div className={composing?'settings-row work-row':'settings-row'} key={track.id}>
            <div>
              {track.spotifyUrl ? <a href={track.spotifyUrl} title={track.title} target="_blank" rel="noreferrer">{label}</a> : <b>{label}</b>}
              {composing && <WorkSummary lang={lang} track={track}/>}
              <small>{track.artist}{track.explicit ? ' · E' : ''}</small>
              {composing && track.year && <small>{release} {track.year}</small>}
              {composing && track.isrc && <small>
                <a href={`https://musicbrainz.org/isrc/${track.isrc}`} target="_blank" rel="noreferrer">
                  {de ? 'Aufnahme bei MusicBrainz suchen' : 'Find recording on MusicBrainz'} ↗
                </a>
              </small>}
            </div>
            <input className="year-input" type="number" min="1000" max="2100" inputMode="numeric"
              aria-label={`${composing ? composition : release} ${de ? 'für' : 'for'} ${track.title}`}
              defaultValue={value ?? ''} placeholder="–" disabled={loading}
              required={!review && (composing ? !track.year : !!track.year)}
              onChange={e => edit(track, e.target.value)}/>
            {composing && <WorkEditor lang={lang} track={track} disabled={loading}
              onEdit={fields=>onChange(tracks.map(t=>t.id===track.id?{...t,...fields}:t))}/>}
          </div>;
        })}
      </div>
    </div>
    {!review && playable.length < 2 && <p className="notice">{de ? 'Mindestens zwei Titel brauchen eine Jahreszahl.' : 'At least two tracks need a year.'}</p>}
    <button className="button primary wide" disabled={playable.length < minimum || loading}>
      {review ? (de ? 'Speichern und zum Spiel' : 'Save and play') : spotify ? (de ? 'Mit dieser Playlist weiterspielen' : 'Continue with this playlist') : (de ? 'Weiter' : 'Continue')}<ArrowRight size={18}/>
    </button>
  </form>;
}
