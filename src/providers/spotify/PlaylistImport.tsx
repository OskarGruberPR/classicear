import {useEffect,useRef,useState} from 'react';
import {YearReview} from '../../YearReview';
import type {Prepared} from '../../data/prepared';
import {saveImportedPlaylist} from '../../data/playlistStorage';
import type {PlaylistTrack} from '../../data/years';
import {workFields} from '../../data/works';
import type {Track} from '../../game/engine';
import {lookupEndpoint,prepareForReview} from './lookup';

type Props={
  lang:'de'|'en'; account:string; id:string; name:string; tracks:PlaylistTrack[];
  previous?:Prepared; onSaved:(id:string)=>void;
};
type Review=Awaited<ReturnType<typeof prepareForReview>>;

export function PlaylistImport({lang,account,id,name,tracks,previous,onSaved}:Props){
  const de=lang==='de';
  const endpoint=lookupEndpoint();
  const pending=useRef<AbortController|null>(null);
  const [done,setDone]=useState<number>();
  const [result,setResult]=useState<Review>();
  const [error,setError]=useState('');

  useEffect(()=>()=>{pending.current?.abort();pending.current=null},[]);

  async function start(){
    if (pending.current) return;
    const controller=new AbortController();
    pending.current=controller;
    setDone(0);
    setError('');
    try {
      const prepared=await prepareForReview(tracks,previous,endpoint,controller.signal,setDone);
      if (pending.current===controller) setResult(prepared);
    } catch {
      if (pending.current===controller) setError(de?'Bitte versuche es erneut.':'Please try again.');
    } finally {
      if (pending.current===controller) {
        pending.current=null;
        setDone(undefined);
      }
    }
  }

  function save(items:Track[]){
    if (!result) return;
    try {
      const edits=new Map(result.review.map(t=>[t.id,t]));
      const playable:Prepared['tracks']={};
      for (const item of items) {
        const original=result.entries[item.id];
        const fields=workFields.parse(edits.get(item.id));
        playable[item.id]=original?.year===item.year &&
          JSON.stringify(workFields.parse(original))===JSON.stringify(fields)
          ? original : {...fields,year:item.year,source:'reviewed'};
      }
      saveImportedPlaylist(account,{id,name,tracks:playable});
      onSaved(id);
    } catch {
      setError(de?'Speichern fehlgeschlagen. Prüfe, ob dein Browser genug freien Speicher hat und das Speichern zulässt.'
        :'Could not save your playlist. Check that browser storage is enabled and has space available.');
    }
  }

  if (!tracks.length) return <p role="alert">{de?'Keine spielbaren Aufnahmen.':'No playable recordings.'}</p>;
  return <>
    {result ? <>
      {result.unavailable && <p className="notice" role="alert">{de
        ?'Einige Werkdaten konnten nicht abgerufen werden. Du kannst fehlende Angaben ergänzen oder die Playlist später erneut vorbereiten.'
        :'Some work details could not be retrieved. Fill in missing details or prepare the playlist again later.'}</p>}
      <p className="notice">{de?'Prüfe die Angaben und ergänze fehlende Werkdaten. Nur vollständige Stücke kommen ins Quiz.'
        :'Review the suggestions and fill in missing details. Only complete pieces enter the quiz.'}</p>
      <YearReview spotify review lang={lang} tracks={result.review}
        onChange={review=>setResult({...result,review})} onReady={save}/>
    </> : done!==undefined ? <div className="panel playlist-preparation">
      <p role="status">{de?`Werkdaten für ${done} von ${tracks.length} Titeln geprüft`:`Checked ${done} of ${tracks.length} tracks`}</p>
      <progress className="wide" max={tracks.length} value={done} aria-label={de?'Fortschritt':'Progress'}/>
      <p>{de?'Lass diese Seite während der Suche geöffnet.':'Keep this page open while we look up your tracks.'}</p>
      <button className="text-button" onClick={()=>pending.current?.abort()}>{de?'Suche beenden und Angaben prüfen':'Stop and review'}</button>
    </div> : <div className="panel playlist-preparation">
      <p>{endpoint ? (de
        ?'Wir suchen für jedes Stück deiner Playlist den Komponisten, die Epoche, die Stückart und das Kompositionsjahr. Das kann einige Minuten dauern. Anschließend kannst du die Angaben prüfen und ergänzen.'
        :'We’ll look up the composer, period, work type and composition year for each piece. This may take a few minutes. You can then review the results and fill in any gaps.')
        : (de?'Die automatische Suche ist hier nicht verfügbar. Du kannst die Werkdaten selbst ergänzen oder aus einer Datei laden.'
        :'Automatic lookup is unavailable here. Enter the work details yourself or import them from a file.')}</p>
      <p>{de?'Deine Playlist wird nur auf diesem Gerät gespeichert.':'Your playlist is saved only on this device.'}</p>
      <button className="button primary wide" onClick={()=>void start()}>{de?'Playlist vorbereiten':'Prepare playlist'}</button>
    </div>}
    {error && <p className="notice" role="alert">{error}</p>}
  </>;
}
