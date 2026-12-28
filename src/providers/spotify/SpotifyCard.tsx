import {Music2} from 'lucide-react';
import {useSpotifyAuth} from './SpotifyAuthProvider';

export function SpotifyCard({lang,onSelect,onSignIn}:{onSignIn?:()=>void;lang:'en'|'de';onSelect:()=>void}){
  const auth=useSpotifyAuth();const de=lang==='de';
  const errors={
    reauthorize:de?'Die Spotify-Anmeldung ist abgelaufen. Bitte melde dich erneut an.':'Your Spotify authorization expired. Please sign in again.',
    configuration:de?'Spotify hat die Client ID abgelehnt. Bitte prüfe die Konfiguration.':'Spotify rejected the client ID. Check the configuration.',
    temporary:de?'Spotify ist vorübergehend nicht erreichbar. Deine Sitzung bleibt erhalten.':'Spotify is temporarily unavailable. Your session has been retained.',
    unknown:de?'Die Spotify-Anmeldung konnte nicht abgeschlossen werden. Bitte versuche es erneut.':'Spotify sign-in could not be completed. Please try again.',
  };
  return <div className="source-card">
    <span className="card-icon muted"><Music2/></span>
    <span className="card-tag muted-tag">{auth.status==='connected'?(de?'VERBUNDEN':'CONNECTED'):auth.status==='connecting'?(de?'ANMELDUNG':'CONNECTING'):(de?'SPOTIFY-ANMELDUNG':'SPOTIFY SIGN-IN')}</span>
    <h3>Spotify</h3>
    <p>{auth.profile?(de?'Angemeldet als ':'Signed in as ')+auth.profile.displayName:(de?'Einmal als Host mit Spotify anmelden.':'Sign in once as host with Spotify.')}</p>
    {auth.error&&<p role="alert">{errors[auth.error]}</p>}
    {auth.profile&&auth.status==='connected'?<>
      {auth.gameEnabled?(auth.canPlay?<button className="spotify-action" onClick={onSelect}>{de?'Spotify-Playlist wählen':'Choose Spotify playlist'}</button>:<><p>{de?'Der Spotify-Webplayer benötigt zusätzliche Kontoberechtigungen. ClassicEar liest oder speichert deine E-Mail-Adresse nicht.':'The Spotify web player requires additional account permissions. ClassicEar does not read or store your email address.'}</p><button className="spotify-action" onClick={()=>{onSignIn?.();auth.signIn(true)}}>{de?'Spotify-Spielzugriff erlauben':'Authorize Spotify gameplay'}</button></>):<p>{de?'Die Genehmigung für Spotify-Spiele und das Verbergen von Metadaten muss in der Konfiguration bestätigt sein.':'Spotify gameplay and mystery metadata approval must be confirmed in configuration.'}</p>}
      {auth.refreshedAt&&<small role="status">{de?'Verbindung aktualisiert':'Connection refreshed'}</small>}
      <button className="spotify-action" disabled={auth.refreshing} onClick={()=>{void auth.refreshAccessToken().catch(()=>{})}}>{auth.refreshing?(de?'Aktualisieren...':'Refreshing...'):(de?'Verbindung aktualisieren':'Refresh connection')}</button>
      <button className="spotify-action" onClick={auth.signOut}>{de?'Abmelden':'Disconnect'}</button>
    </>:<>
      {auth.status==='error'&&<button className="spotify-action" onClick={auth.retry}>{de?'Erneut versuchen':'Try again'}</button>}
      {auth.gameEnabled&&<p>{de?'Für den Spotify-Webplayer werden auch Konto- und E-Mail-Berechtigungen angefragt. ClassicEar liest oder speichert deine E-Mail-Adresse nicht.':'The Spotify web player also requests account and email permissions. ClassicEar does not read or store your email address.'}</p>}
      <button className="spotify-action" disabled={!auth.configured||auth.status==='connecting'} onClick={()=>{onSignIn?.();auth.signIn(auth.gameEnabled)}}>{auth.status==='connecting'?(de?'Anmeldung läuft...':'Connecting...'):auth.configured?(de?'Mit Spotify anmelden':'Sign in with Spotify'):(de?'Client ID fehlt oder Zugriff deaktiviert':'Client ID missing or access disabled')}</button>
    </>}
  </div>;
}
