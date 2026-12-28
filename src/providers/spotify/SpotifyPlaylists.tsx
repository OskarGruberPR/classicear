import {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowRight, Pin} from 'lucide-react';
import type {Track} from '../../game/engine';
import {YearReview} from '../../YearReview';
import type {PlaylistTrack} from '../../data/years';
import {PlaylistImport} from './PlaylistImport';
import {applyYears,parsePlaylistId} from '../../data/prepared';
import {SpotifyApi, SpotifyApiError, type SpotifyImport, type SpotifyPlaylist} from './api';
import {spotifyRequest} from './browser';
import {groupPlaylists, catalogFor} from './presets';
import {SpotifyBrand} from './SpotifyBrand';
import {useSpotifyAuth} from './SpotifyAuthProvider';

const api = new SpotifyApi(spotifyRequest);
type Review = Omit<SpotifyImport, 'tracks'> & {tracks: PlaylistTrack[]};

export function SpotifyPlaylists({lang, onReady,onSaved}: {onSaved?:(id:string)=>void;lang: 'en' | 'de'; onReady: (tracks: Track[]) => void}) {
  const de = lang === 'de';
  const {canPlay, profile} = useSpotifyAuth();
  const [library, setLibrary] = useState<SpotifyPlaylist[] | null>(null);
  const [libraryError, setLibraryError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [url,setUrl]=useState('');
  const [linkError,setLinkError]=useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SpotifyPlaylist | null>(null);
  const [data, setData] = useState<Review | null>(null);
  const [trackError, setTrackError] = useState('');
  const [retryAt, setRetryAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const version = useRef(0);

  function handleError(error: unknown) {
    if (error instanceof SpotifyApiError && error.status === 429) {
      const time = Date.now();
      setNow(time);
      setRetryAt(previous => Math.max(previous, time + (error.retryAfter ?? 30) * 1000));
    }
    return message(error, de);
  }

  // A preset can be opened while the library is still loading or unavailable.
  useEffect(() => {
    if (!canPlay || !profile) return;
    let active = true;
    setLibrary(null);
    setLibraryError('');
    // Let StrictMode discard its first effect before requesting the library.
    window.queueMicrotask(() => {
      if (!active) return;
      void api.playlists(profile.id).then(items => {
        if (active) setLibrary(items);
      }).catch(error => {
        if (active) setLibraryError(handleError(error));
      });
    });
    return () => {active = false};
  }, [canPlay, profile, attempt, de]);

  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= retryAt) setRetryAt(0);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);
  useEffect(() => () => {version.current++}, []);

  const catalog=useMemo(()=>catalogFor(profile?.id),[profile?.id]);
  const visible = useMemo(() => groupPlaylists(library ?? [], search, catalog), [library, search, catalog]);
  const own=onSaved ? [...visible.presets,...visible.library].filter(p=>p.owner===profile?.id) : visible.library;
  const error = selected ? trackError : libraryError;
  const waiting = retryAt > now;
  const countdown = `${de ? 'Warten' : 'Wait'} ${Math.ceil((retryAt - now) / 1000)} s`;

  async function choose(playlist: SpotifyPlaylist) {
    const request = ++version.current;
    setSelected(playlist);
    setData(null);
    setTrackError('');
    try {
      const result=await api.tracks(playlist.id);
      if (request!==version.current) return;
      const name=playlist.name || await api.playlistName(playlist.id);
      if (request === version.current) {
        setSelected({...playlist,name});
        setData({...result,tracks:applyYears(catalog.get(playlist.id),result.tracks)});
      }
    } catch (cause) {
      if (request === version.current) setTrackError(handleError(cause));
    }
  }

  function playlistButton(playlist: SpotifyPlaylist) {
    const details = [
      Object.keys(catalog.get(playlist.id)?.tracks ?? {}).length > 0 &&
        (de ? 'Kompositionsjahre vorbereitet' : 'Composition years ready'),
      playlist.total !== null && `${playlist.total} ${de ? 'Titel' : 'tracks'}`,
      playlist.owner === profile?.id && (de ? 'Deine Playlist' : 'Your playlist'),
    ].filter(Boolean).join(' · ');
    return <button key={playlist.id} disabled={waiting} onClick={() => void choose(playlist)}>
      <span><b>{playlist.name}</b>{details && <small>{details}</small>}</span>
      <ArrowRight size={18}/>
    </button>;
  }

  if (!onSaved && !canPlay) return <div className="panel" role="alert">{de
    ? 'Bitte melde dich erneut an und erlaube den Spotify-Spielzugriff.'
    : 'Please reconnect and authorize Spotify gameplay.'}</div>;

  return <>
    <div className="spotify-heading">
      <div>
        <div className="eyebrow">SPOTIFY</div>
        <h2>{selected?.name || (onSaved ? (de?'Playlist importieren':'Import playlist') : de ? 'Playlist auswählen' : 'Choose a playlist')}</h2>
        {(!onSaved || !selected) && <p>{onSaved ? (de?'Wähle eine eigene Playlist oder füge einen Spotify-Link ein.':'Choose your own playlist or paste a Spotify link.') : de ? 'Spotify- und Systemsteuerungen können den geheimen Titel anzeigen.'
          : 'Spotify and system controls may reveal the mystery track.'}</p>}
      </div>
      <SpotifyBrand href={selected?.url}/>
    </div>
    {!selected ? <>
      {onSaved && <form className="panel" onSubmit={e=>{
        e.preventDefault();
        try {
          const id=parsePlaylistId(url);
          setLinkError('');
          void choose({id,name:'',owner:null,total:null,url:'https://open.spotify.com/playlist/'+id});
        } catch {setLinkError(de?'Bitte einen gültigen Spotify-Playlist-Link eingeben.':'Enter a valid Spotify playlist URL.')}
      }}>
        <label className="spotify-search">{de?'Spotify-Link':'Spotify URL'}
          <input required placeholder="https://open.spotify.com/playlist/…" value={url} onChange={e=>setUrl(e.target.value)}/>
        </label>
        {linkError&&<p role="alert">{linkError}</p>}
        <button className="button primary wide" disabled={waiting}>{de?'Playlist laden':'Load playlist'}</button>
      </form>}
      {canPlay && profile && <><label className="spotify-search">{de ? 'Playlists durchsuchen' : 'Search playlists'}
        <input type="search" value={search} onChange={e => setSearch(e.target.value)}/>
      </label>
      {!onSaved && visible.presets.length > 0 && <section className="panel playlist-list playlist-presets" aria-labelledby="playlist-presets">
        <h3 id="playlist-presets" className="eyebrow"><Pin size={14}/>{de ? 'Im Spiel hinterlegt' : 'Game playlists'}</h3>
        {visible.presets.map(playlistButton)}
      </section>}
      {own.length > 0 && <section className="panel playlist-list" aria-labelledby="playlist-library">
        <h3 id="playlist-library" className="eyebrow">{de ? 'Deine Bibliothek' : 'Your library'}</h3>
        {own.map(playlistButton)}
      </section>}
      {!library && !error && <p className="notice" role="status">{de ? 'Bibliothek wird geladen …' : 'Loading library…'}</p>}
      {library && (onSaved || !visible.presets.length) && !own.length &&
        <p className="notice">{de ? 'Keine Playlists gefunden.' : 'No playlists found.'}</p>}</>}
      {waiting && !error && <p className="notice" role="status">{countdown}</p>}
    </> : <>
      <button className="back" onClick={() => {
        version.current++;
        setSelected(null);
        setData(null);
        setTrackError('');
      }}>{de ? 'Andere Playlist wählen' : 'Choose another playlist'}</button>
      {!data && !error && <p className="notice" role="status">{de ? 'Titel werden geladen …' : 'Loading tracks…'}</p>}
      {data && <>
        <p className="playlist-stats">{data.total} {de ? 'Titel insgesamt' : 'items total'} · {data.excluded} {de ? 'ausgeschlossen' : 'excluded'}</p>
        {onSaved && profile ? <PlaylistImport account={profile.id} id={selected.id} name={selected.name}
          previous={catalog.get(selected.id)} lang={lang} tracks={data.tracks} onSaved={onSaved}/>
          : <YearReview spotify lang={lang} tracks={data.tracks} onChange={tracks => setData({...data, tracks})} onReady={onReady}/>}
      </>}
    </>}
    {error && <div className="notice playlist-error" role="alert">
      {!selected && <b>{de ? 'Bibliothek konnte nicht geladen werden. ' : 'Could not load your library. '}</b>}
      {error}
      <button className="spotify-action" disabled={waiting} onClick={() => selected ? void choose(selected) : setAttempt(attempt + 1)}>
        {waiting ? countdown : (de ? 'Erneut versuchen' : 'Try again')}
      </button>
    </div>}
  </>;
}
function message(error:unknown,de:boolean){if(error instanceof SpotifyApiError){if(error.status===429)return de?`Spotify begrenzt Anfragen. ${error.retryAfter?`Bitte ${error.retryAfter} Sekunden warten.`:'Bitte später erneut versuchen.'}`:`Spotify rate limit reached. ${error.retryAfter?`Wait ${error.retryAfter} seconds.`:'Try again later.'}`;if(error.status===403)return de?'Spotify verweigert den Zugriff. Prüfe Spotify Premium, App-Zugriff und Playlist-Berechtigung.':'Spotify denied access. Check Premium, app access and playlist permissions.';if(error.status===404)return de?'Diese Playlist ist für deine App nicht verfügbar.':'This playlist is unavailable to your app.'}return de?'Die Spotify-Anfrage ist fehlgeschlagen. Bitte versuche es erneut.':'The Spotify request failed. Please try again.'}
