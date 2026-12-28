import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,ChevronRight,Disc3,HelpCircle,Music2,Pause,Play,Plus,RotateCcw,Settings,SkipForward,Upload,Volume2,X} from 'lucide-react';
import {createGame,nextTurn,selectPosition,submitGuess,type Difficulty,type Game,type Track} from './game/engine';
import {QuizRound,QuizSetup,type Session} from './Quiz';
import {WorkReveal} from './WorkDetails';
import {YearReview} from './YearReview';
import {tracksForGame,type PlaylistTrack} from './data/years';
import {clearImportedPlaylists} from './data/playlistStorage';
import {demoTracks} from './data/demo';
import {getFile,loadGame,loadLocalTracks,parsePlaylist,saveFiles,saveGame,saveLocalTracks} from './data/storage';
import {useSpotifyAuth} from './providers/spotify/SpotifyAuthProvider';
import {SpotifyCard} from './providers/spotify/SpotifyCard';
import {SpotifyPlaylists} from './providers/spotify/SpotifyPlaylists';
import {SpotifyBrand} from './providers/spotify/SpotifyBrand';
import {SpotifyApi,SpotifyApiError} from './providers/spotify/api';
import {SpotifyPlayer,SpotifyPlayerError} from './providers/spotify/player';
import {spotifyRequest} from './providers/spotify/browser';

type Screen='play'|'import'|'quiz'|'home'|'source'|'local'|'spotify'|'setup'|'game'|'settings'|'how';
const colors=['#b9f76c','#b99bff','#ffad8b','#75d9cb','#f5cd79','#9cbfff','#ef9fc5','#d8e38b'];
const copy={en:{home:'Home',settings:'Settings',start:'Start playing',resume:'Continue game',eyebrow:'THE CLASSICAL MUSIC QUIZ',hero1:'One piece.',hero2:'Five questions.',intro:'Can you name the period, the composer and the piece? Listen closely and earn up to five points each round.',how:'How to play',players:'Players',round:'Round',source:'Choose your music',sourceSub:'What are we listening to today?',demo:'Demo collection',demoDesc:'Jump right in with fictional tracks and original audio.',local:'Your own music',localDesc:'Bring your audio files and a CSV or JSON playlist.',choose:'Choose',back:'Back',next:'Continue',setup:'Set the stage',setupSub:'A few little details before the music starts.',names:'PLAYER NAMES',add:'Add player',rules:'GAME RULES',target:'Cards to win',difficulty:'Difficulty',classic:'Classic',expert:'Expert',legend:'Legend',startGame:'Start game',turn:'YOUR TURN',mystery:'Mystery track',listen:'Listen closely',listenSub:'Where does this track belong in your timeline?',play:'Play track',pause:'Pause',restart:'Restart',timeline:'YOUR TIMELINE',place:'Choose where it belongs',confirm:'Lock in answer',correct:'Nailed it!',incorrect:'Not quite!',reveal:'THE TRACK WAS',nextTurn:'Next turn',results:'That’s a wrap.',winner:'Winner',exhausted:'The playlist ran out. Highest card count wins.',rematch:'Play again',newGame:'New game',exit:'Exit game',year:'Release year',composition:'Composition year',artist:'Artist',title:'Track title',import:'Import playlist',audio:'Select matching audio files',ready:'tracks loaded',language:'Language',clear:'Clear saved game, playlists and local files',privacy:'Your local music stays on this device. A Spotify connection is optional.',noTracks:'Choose a valid playlist first.',noFiles:'Some audio files are missing. Select them to enable playback.',demoNotice:'Demo years and names are fictional. Audio uses excerpts from one original generated suite.',approved:'Approval required',spotifyDesc:'Spotify gameplay is unavailable until specific written permission is confirmed and the integration is completed.',how1:'Listen to the mystery track.',how2:'Pick one of four cards for each question about period, composer, type, piece and composition year.',how3:'A correct answer earns one point. In a duel, the first correct tap wins the point. Highest score wins.',localHelp:'Upload a CSV or JSON with title, artist, filename and release_year or composition_year, then select the matching audio files. Files stay on this device.',error:'Something went wrong. Check the file format and try again.',notEnough:'The playlist may run out before someone wins. Lower the target or add more tracks.',selected:'Selected',position:'Insert at position',score:'cards',correctLabel:'correct',incorrectLabel:'incorrect'},de:{home:'Start',settings:'Einstellungen',start:'Spiel starten',resume:'Spiel fortsetzen',eyebrow:'DAS KLASSIKQUIZ',hero1:'Ein Stück.',hero2:'Fünf Fragen.',intro:'Erkennt ihr die Epoche, den Komponisten und das Werk? Hört genau hin und sammelt bis zu fünf Punkte pro Runde.',how:'Spielanleitung',players:'Spieler',round:'Runde',source:'Wählt eure Musik',sourceSub:'Was hören wir heute?',demo:'Demo-Sammlung',demoDesc:'Direkt loslegen mit fiktiven Titeln und Originalmusik.',local:'Eigene Musik',localDesc:'Eigene Audiodateien und eine CSV- oder JSON-Playlist verwenden.',choose:'Auswählen',back:'Zurück',next:'Weiter',setup:'Die Bühne ist bereit',setupSub:'Noch ein paar Details, bevor die Musik losgeht.',names:'SPIELERNAMEN',add:'Spieler hinzufügen',rules:'SPIELREGELN',target:'Karten zum Sieg',difficulty:'Schwierigkeit',classic:'Klassisch',expert:'Experte',legend:'Legende',startGame:'Spiel starten',turn:'DU BIST DRAN',mystery:'Geheimer Titel',listen:'Hör genau hin',listenSub:'Wo gehört dieser Titel auf deinen Zeitstrahl?',play:'Titel abspielen',pause:'Pause',restart:'Neustart',timeline:'DEIN ZEITSTRAHL',place:'Wähle die richtige Position',confirm:'Antwort bestätigen',correct:'Genau richtig!',incorrect:'Leider daneben!',reveal:'DER TITEL WAR',nextTurn:'Nächster Zug',results:'Das war’s.',winner:'Gewinner',exhausted:'Die Playlist ist zu Ende. Die meisten Karten gewinnen.',rematch:'Nochmal spielen',newGame:'Neues Spiel',exit:'Spiel verlassen',year:'Erscheinungsjahr',composition:'Kompositionsjahr',artist:'Interpret',title:'Titel',import:'Playlist importieren',audio:'Passende Audiodateien auswählen',ready:'Titel geladen',language:'Sprache',clear:'Spielstand, Playlists und lokale Dateien löschen',privacy:'Deine lokale Musik bleibt auf diesem Gerät. Eine Spotify-Verbindung ist optional.',noTracks:'Wähle zuerst eine gültige Playlist.',noFiles:'Einige Audiodateien fehlen. Wähle sie für die Wiedergabe aus.',demoNotice:'Demo-Jahre und Namen sind fiktiv. Die Audioausschnitte stammen aus einer original generierten Suite.',approved:'Genehmigung erforderlich',spotifyDesc:'Spotify ist erst verfügbar, wenn eine schriftliche Genehmigung vorliegt und die Integration abgeschlossen ist.',how1:'Hör dir den geheimen Titel an.',how2:'Wähle für Epoche, Komponist, Stückart, Stück und Kompositionsjahr jeweils eine von vier Karten.',how3:'Eine richtige Antwort zählt einen Punkt. Im Duell bekommt ihn, wer zuerst richtig tippt. Wer die meisten Punkte hat, gewinnt.',localHelp:'Lade eine CSV- oder JSON-Datei mit title, artist, filename und release_year oder composition_year hoch und wähle dann die passenden Audiodateien. Die Dateien bleiben auf diesem Gerät.',error:'Das hat nicht geklappt. Prüfe das Dateiformat und versuche es erneut.',notEnough:'Die Playlist könnte vor dem Sieg enden. Senke das Ziel oder füge Titel hinzu.',selected:'Ausgewählt',position:'Einfügen an Position',score:'Karten',correctLabel:'richtig',incorrectLabel:'falsch'}};

export default function App(){
 const [lang,setLang]=useState<'en'|'de'>(()=>{const s=localStorage.getItem('trackback.lang');return s==='de'||s==='en'?s:navigator.language.startsWith('de')?'de':'en'});const t=copy[lang];
 const [localTracks,setLocalTracks]=useState<PlaylistTrack[]>([]);
 const [localImport,setLocalImport]=useState(0);
 const [screen,setScreen]=useState<Screen>(()=>{
   const intent=sessionStorage.getItem('trackback.intent');
   return intent==='play'||intent==='import'?intent:'home';
 });const [game,setGame]=useState<Game|null>(loadGame);const [names,setNames]=useState(['Player 1','Player 2']);const [target,setTarget]=useState(10);const [difficulty,setDifficulty]=useState<Difficulty>('classic');const [tracks,setTracks]=useState<Track[]>(demoTracks);const [source,setSource]=useState<'demo'|'local'|'spotify'>('demo');const [error,setError]=useState('');const [year,setYear]=useState('');const [artist,setArtist]=useState('');const [title,setTitle]=useState('');const [playing,setPlaying]=useState(false);const [elapsed,setElapsed]=useState(0);const [duration,setDuration]=useState(0);const spotify=useSpotifyAuth();const audio=useRef<HTMLAudioElement|null>(null);const objectUrl=useRef<string|null>(null);const playbackVersion=useRef(0);const playbackPending=useRef(false);const spotifyPlayer=useRef<SpotifyPlayer|null>(null);const spotifyStarted=useRef(false);const [spotifyPlayerStatus,setSpotifyPlayerStatus]=useState<'idle'|'connecting'|'ready'|'starting'|'error'>('idle');const [spotifyPlayerMessage,setSpotifyPlayerMessage]=useState('');
 const de=lang==='de';
 const [session,setSession]=useState<Session|null>(null);
 const [selectedId,setSelectedId]=useState(()=>sessionStorage.getItem('trackback.playlist')??'');
 const activeTrack=screen==='quiz'?session?.quiz.deck[session.quiz.turn]:game?.current;
 const usesSpotifyPlayer=screen==='play'||screen==='quiz'||screen==='spotify'||(source==='spotify'&&(screen==='setup'||screen==='game'));
 useEffect(()=>{
  if(!usesSpotifyPlayer)return;
  return ()=>{spotifyPlayer.current?.disconnect();spotifyPlayer.current=null};
 },[usesSpotifyPlayer]);
 useEffect(()=>{sessionStorage.removeItem('trackback.intent');sessionStorage.removeItem('trackback.playlist')},[]);
 useEffect(()=>{saveGame(game)},[game]);useEffect(()=>{localStorage.setItem('trackback.lang',lang);document.documentElement.lang=lang},[lang]);useEffect(()=>{if(source==='local')saveLocalTracks(localTracks)},[localTracks,source]);
 useEffect(()=>()=>{audio.current?.pause();spotifyPlayer.current?.disconnect();spotifyPlayer.current=null;spotifyStarted.current=false;if(objectUrl.current)URL.revokeObjectURL(objectUrl.current)},[]);
 useEffect(()=>{if(!playing||activeTrack?.source!=='spotify')return;let active=true;const timer=window.setInterval(()=>{void spotifyPlayer.current?.state().then(state=>{if(active&&state){setElapsed(Math.max(0,state.position/1000));setDuration(Math.max(0,state.duration/1000));if(state.paused)setPlaying(false)}}).catch(()=>{})},1000);return()=>{active=false;window.clearInterval(timer)}},[playing,activeTrack?.id,activeTrack?.source]);
 useEffect(()=>{if(spotify.status==='disconnected'){if(spotifyPlayer.current){playbackVersion.current++;playbackPending.current=false;spotifyPlayer.current.disconnect()}spotifyPlayer.current=null;spotifyStarted.current=false;setSpotifyPlayerStatus('idle');setSpotifyPlayerMessage('');if(source==='spotify'||game?.current?.source==='spotify'){setPlaying(false);if(game?.current?.source==='spotify')setGame(null);setTracks(demoTracks);setSource('demo');setSession(null);if(screen==='game'||screen==='spotify'||screen==='setup'||screen==='quiz')setScreen('source')}}},[spotify.status]);
 function stop(){playbackVersion.current++;playbackPending.current=false;if(activeTrack?.source==='spotify'){setError('');setSpotifyPlayerStatus(spotifyPlayer.current?.isReady()?'ready':'idle')}spotifyStarted.current=false;spotifyPlayer.current?.stop();audio.current?.pause();audio.current=null;setPlaying(false);setElapsed(0);if(objectUrl.current){URL.revokeObjectURL(objectUrl.current);objectUrl.current=null}}
 async function play(restartTrack=false,track=activeTrack){
  if(!track||playbackPending.current)return;
  const version=playbackVersion.current;
  playbackPending.current=true;
  try{
   if(track.source==='spotify'){
    setError('');
    setSpotifyPlayerStatus('starting');
    const p=spotifyPlayer.current??createSpotifyPlayer();
    if(spotifyStarted.current&&p.isReady()){
     if(restartTrack)await p.restart();
     else await p.resume();
    }else await p.play(track.spotifyUri??'');
    if(version===playbackVersion.current){
     spotifyStarted.current=true;
     setSpotifyPlayerStatus('ready');
     setPlaying(true);
     setError('');
    }
    return;
   }
   if(audio.current){await audio.current.play();if(version===playbackVersion.current)setPlaying(true);return}let url=import.meta.env.BASE_URL+'demo/suite.wav';if(track.source==='local'){const file=await getFile(track.filename||'');if(version!==playbackVersion.current)return;if(!file){setError(t.noFiles);return}objectUrl.current=URL.createObjectURL(file);url=objectUrl.current}const a=new Audio(url);audio.current=a;a.onloadedmetadata=()=>{if(version!==playbackVersion.current)return;if(track.source==='demo')a.currentTime=track.start??0;setDuration(track.source==='demo'?8:a.duration)};a.ontimeupdate=()=>{if(version!==playbackVersion.current)return;const p=a.currentTime-(track.source==='demo'?(track.start??0):0);setElapsed(Math.max(0,p));if(track.source==='demo'&&p>=8){a.pause();setPlaying(false)}};a.onended=()=>{if(version===playbackVersion.current)setPlaying(false)};a.onerror=()=>{if(version===playbackVersion.current){setPlaying(false);setError(t.error)}};await a.play();if(version===playbackVersion.current){setPlaying(true);setError('')}else a.pause()
  }catch(cause){
   if(version===playbackVersion.current){
    if(track.source==='spotify'){
     spotifyStarted.current=false;
     setSpotifyPlayerStatus('error');
     setError(spotifyError(cause));
    }else setError(t.error);
    setPlaying(false);
   }
  }finally{if(version===playbackVersion.current)playbackPending.current=false}
 }
 function prepareQuizAudio(){
  // Preconnect without starting a track so the Start click can activate the SDK directly.
  const player=spotifyPlayer.current??createSpotifyPlayer();
  void prepareSpotifyPlayer(player).catch(()=>{});
 }
 function changeQuiz(next:Session){
  setSession(next);
  const {quiz}=next;
  // Use the incoming question while still in the click handler. A running piece spans all five questions.
  if(quiz.questions[quiz.answers.length]&&!playing)void play(false,quiz.deck[quiz.turn]);
 }
 function pause(){if(activeTrack?.source==='spotify')void spotifyPlayer.current?.pause().catch(()=>setError(lang==='de'?'Spotify-Pause fehlgeschlagen.':'Could not pause Spotify.'));else audio.current?.pause();setPlaying(false)}
 function restart(){if(activeTrack?.source==='spotify'){void play(true);return}if(audio.current){audio.current.currentTime=activeTrack?.source==='demo'?activeTrack.start??0:0;setElapsed(0);void play()}else void play()}
 function newGame(rematch=false){try{const trimmed=rematch&&game?game.players.map(p=>p.name):names.map(n=>n.trim());if(trimmed.some(n=>!n)||new Set(trimmed.map(n=>n.toLowerCase())).size!==trimmed.length){setError(lang==='de'?'Bitte eindeutige Namen eingeben.':'Please enter unique player names.');return}const gameTracks=rematch&&game?(game.current?.source==='local'?tracksForGame(loadLocalTracks(),game.current.yearSource==='composition'?'composition':'release'):game.current?.source==='spotify'?tracks:demoTracks):tracks;stop();setGame(createGame(gameTracks,trimmed,colors,rematch&&game?game.target:target,rematch&&game?game.difficulty:difficulty));setError('');setScreen('game')}catch{setError(t.noTracks)}}
 function goHome(){stop();setSession(null);spotifyPlayer.current?.disconnect();spotifyPlayer.current=null;setSpotifyPlayerStatus('idle');setSpotifyPlayerMessage('');setScreen('home');setError('')}
 async function prepareSpotifyPlayer(p:SpotifyPlayer){setSpotifyPlayerStatus('connecting');setSpotifyPlayerMessage('');try{await p.initialize();if(spotifyPlayer.current===p)setSpotifyPlayerStatus('ready')}catch(cause){if(spotifyPlayer.current===p){setSpotifyPlayerStatus('error');setSpotifyPlayerMessage(spotifyError(cause))}throw cause}}
 function createSpotifyPlayer(){
  spotifyPlayer.current?.disconnect();
  spotifyStarted.current=false;
  const p=new SpotifyPlayer(new SpotifyApi(spotifyRequest),spotify.getAccessToken,cause=>{
   if(spotifyPlayer.current!==p)return;
   if(playbackPending.current){
    // A not_ready event can accompany a recoverable 404. Let play() handle that response.
    if(cause.code==='not_ready')return;
    playbackVersion.current++;
    playbackPending.current=false;
    if(cause.code!=='autoplay')p.stop();
   }
   const message=spotifyError(cause);
   setError(message);
   setPlaying(false);
   spotifyStarted.current=false;
   if(cause.code!=='ended'){
    setSpotifyPlayerStatus('error');
    setSpotifyPlayerMessage(message);
   }
  },spotify.refreshAccessToken);
  spotifyPlayer.current=p;
  return p;
 }
 function startSpotifySetup(items:Track[]){
  const p=spotifyPlayer.current??createSpotifyPlayer();
  setTracks(items);setSource('spotify');setScreen('setup');
  void prepareSpotifyPlayer(p).catch(()=>{});
 }
 async function importPlaylist(file?:File){if(!file)return;try{const parsed=parsePlaylist(await file.text(),file.name);setLocalTracks(parsed);setLocalImport(n=>n+1);setSource('local');setError('')}catch{setError(t.error)}}
 async function importAudio(files:FileList|null){if(!files)return;try{await saveFiles(Array.from(files));setError('')}catch{setError(t.error)}}
 function spotifyError(cause:unknown){if(cause instanceof SpotifyPlayerError){const de=lang==='de';const messages={authentication:de?'Spotify hat den Player-Zugriff abgelehnt. Bitte Premium und die Streaming-Berechtigung prüfen oder Spotify erneut verbinden.':'Spotify rejected player access. Check Premium and streaming permission, or reconnect Spotify.',reauthorize:de?'Deine Spotify-Anmeldung ist nicht mehr gültig. Bitte erneut anmelden.':'Your Spotify authorization is no longer valid. Please sign in again.',configuration:de?'Spotify hat die Client ID abgelehnt. Bitte pruefe die App-Konfiguration.':'Spotify rejected the client ID. Check the app configuration.',account:de?'Spotify meldet, dass fuer dieses Konto Premium erforderlich ist.':'Spotify reports that this account needs Premium.',initialization:de?'Der Spotify-Webplayer konnte nicht starten. Bitte Browser und geschützte Inhalte prüfen.':'The Spotify web player could not start. Check your browser and protected-content settings.',temporary:de?'Spotify ist vorübergehend nicht erreichbar. Bitte erneut versuchen.':'Spotify is temporarily unavailable. Please try again.',not_ready:de?'Das Spotify-Wiedergabegerät ist nicht bereit. Bitte erneut versuchen.':'The Spotify playback device is not ready. Please try again.',playback:de?'Spotify konnte den Titel nicht abspielen.':'Spotify could not play this track.',autoplay:de?'Bitte die Wiedergabe erneut antippen. Falls das nicht hilft, prüfe, ob dein Browser für diese Seite Ton und automatische Wiedergabe erlaubt.':'Please tap play again. If playback is still blocked, check whether your browser allows sound and autoplay for this site.',ended:de?'Der Titel ist zu Ende. Bitte den nächsten Spielzug starten.':'The track has ended. Continue to the next turn.',cancelled:de?'Der Spotify-Player wurde gestoppt.':'The Spotify player was stopped.'};return messages[cause.code]}if(cause instanceof SpotifyApiError){
  if(cause.status===404){
   const de=lang==='de';
   if(cause.playbackFailure==='track')return de?'Dieser Titel ist bei Spotify nicht verfügbar (404).':'This track is unavailable on Spotify (404).';
   if(cause.playbackFailure==='device'||cause.playbackFailure==='no_active_device')return de?'Spotify findet den ClassicEar-Player nicht (404). Mit „Erneut versuchen“ verbindest du ihn im selben Zug neu.':'Spotify cannot find the ClassicEar player (404). Select “Try again” to reconnect this turn.';
   return de?'Spotify findet den Player oder Titel nicht (404). Du kannst es im selben Zug erneut versuchen.':'Spotify cannot find the player or track (404). You can try again this turn.';
  }
  if(cause.status===429)return lang==='de'?`Spotify begrenzt Anfragen. Bitte ${cause.retryAfter??30} Sekunden warten.`:`Spotify rate limit reached. Wait ${cause.retryAfter??30} seconds.`;if(cause.status===403)return lang==='de'?'Spotify verweigert die Wiedergabe. Bitte Premium, Berechtigungen und Wiedergabegerät prüfen.':'Spotify denied playback. Check Premium, permissions and playback device.'}return lang==='de'?'Spotify-Wiedergabe fehlgeschlagen. Bitte Premium, Internetverbindung und Browser prüfen.':'Spotify playback failed. Check Premium, network and browser.'}
 const player=game?.players[game.active];
 const composing=game?.current?.yearSource==='composition';
 const yearLabel=composing?t.composition:t.year;
 const spotifyBusy=activeTrack?.source==='spotify'&&(spotifyPlayerStatus==='starting'||spotifyPlayerStatus==='connecting');
 const spotifyRetry=activeTrack?.source==='spotify'&&spotifyPlayerStatus==='error';
 const controls=<div className="controls">
 <button className="button primary" disabled={spotifyBusy} onClick={()=>playing?pause():void play()}>
  {playing?<Pause size={18}/>:<Play size={18} fill="currentColor"/>}
  <span>{spotifyBusy?(lang==='de'?'Verbinde …':'Connecting…'):spotifyRetry?(lang==='de'?'Erneut versuchen':'Try again'):playing?t.pause:t.play}</span>
 </button>
 <button className="icon-btn circle" disabled={spotifyBusy} onClick={restart} aria-label={t.restart}><RotateCcw size={18}/></button><Volume2 size={17}/><span className="progress"><i style={{width:`${duration?Math.min(100,elapsed/duration*100):0}%`}}/></span></div>;
 return <div className="app"><header className="header"><button className="brand" onClick={goHome} aria-label="ClassicEar home"><span className="brand-icon"><Music2 size={20}/></span><span>Classic<span className="brand-accent">Ear</span></span></button><nav><button onClick={()=>{if(screen==='game'||screen==='quiz')stop();setScreen('how')}}><HelpCircle size={17}/><span>{t.how}</span></button><button onClick={()=>{if(screen==='game'||screen==='quiz')stop();setScreen('settings')}}><Settings size={17}/><span>{t.settings}</span></button></nav></header>
 <main>
 {screen==='home'&&<section className="home"><div className="home-copy"><div className="eyebrow"><span className="live-dot"/>{t.eyebrow}</div><h1>{t.hero1}<br/><em>{t.hero2}</em></h1><p className="hero-desc">{t.intro}</p><div className="home-actions"><button className="button primary" onClick={()=>setScreen('source')}>{t.start}<ArrowRight size={19}/></button>{game&&game.phase!=='over'&&<button className="button outline" onClick={()=>setScreen('game')}>{t.resume}</button>}<button className="text-button" onClick={()=>setScreen('how')}><span className="play-circle"><Play size={13} fill="currentColor"/></span>{t.how}</button></div><div className="home-meta"><span><span className="stack"><i/><i/><i/></span> 1—8 {t.players.toLowerCase()}</span><span className="separator"/><span><Disc3 size={17}/> {lang==='de'?'Für einen gemeinsamen Bildschirm':'Made for sharing a screen'}</span></div></div><div className="hero-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="floating-label label-top"><span>✦</span> GOOD TIMES AHEAD</div><div className="vinyl"><div className="vinyl-groove groove-one"/><div className="vinyl-groove groove-two"/><div className="record-label"><Music2 size={34}/><b>CLASSIC<br/>EAR</b><small>33⅓ RPM</small></div></div><div className="floating-label label-bottom"><span className="equalizer">▂ ▅ ▃ ▆ ▂</span><div><b>CLASSICAL QUIZ</b><small>Five questions per piece</small></div></div><div className="spark spark-a">✳</div><div className="spark spark-b">✦</div></div><div className="home-bottom"><span>01 / LISTEN</span><span>02 / GUESS</span><span>03 / CELEBRATE</span></div></section>}
 {screen==='source'&&<section className="content quiz-menu">
  <Back onClick={goHome} label={t.back}/>
  <div className="section-head"><div><div className="eyebrow">{de?'KLASSIKQUIZ':'CLASSICAL QUIZ'}</div>
    <h2>{de?'Was möchtet ihr tun?':'What would you like to do?'}</h2>
  </div></div>
  <div className="source-grid">
    <button className="source-card featured" onClick={()=>setScreen('play')}>
      <span className="card-icon lime"><Play/></span>
      <h3>{de?'Spielen':'Play quiz'}</h3>
      <p>{de?'Wählt eine Playlist und spielt solo, reihum oder im Duell.':'Choose a playlist and play solo, take turns or duel.'}</p>
      <span className="card-bottom">Spotify <ArrowRight size={18}/></span>
    </button>
    <button className="source-card" onClick={()=>setScreen('import')}>
      <span className="card-icon purple"><Upload/></span>
      <h3>{de?'Playlist importieren':'Import playlist'}</h3>
      <p>{de?'Holt eine Playlist aus eurer Bibliothek oder fügt einen Spotify-Link ein.':'Use your own library or paste a Spotify playlist link.'}</p>
      <span className="card-bottom">{de?'Werkdaten ermitteln':'Look up works'} <ArrowRight size={18}/></span>
    </button>
  </div>
 </section>}
 {(screen==='play'||screen==='import')&&<section className="content narrow">
  <Back onClick={()=>setScreen('source')} label={t.back}/>
  {screen==='import'&&spotify.canPlay&&spotify.status==='connected'&&spotify.profile&&<SpotifyPlaylists key={spotify.profile.id} lang={lang} onReady={startSpotifySetup} onSaved={id=>{setSelectedId(id);setScreen('play')}}/>}
  {spotify.canPlay && spotify.status==='connected' ? screen==='play' && <QuizSetup lang={lang} initialId={selectedId} ready={spotifyPlayerStatus==='ready'} playerError={spotifyPlayerStatus==='error'?spotifyPlayerMessage:''} onPrepare={prepareQuizAudio} onImport={()=>setScreen('import')} onStart={session=>{
       stop();setError('');setSource('spotify');setScreen('quiz');
       changeQuiz(session);
      }}/>
    : <div className="login-gate"><SpotifyCard lang={lang} onSignIn={()=>{sessionStorage.setItem('trackback.intent',screen);if(selectedId)sessionStorage.setItem('trackback.playlist',selectedId)}} onSelect={()=>setScreen(screen)}/></div>}
  {screen==='play'&&<details className="extra-modes" open={!spotify.gameEnabled}>
    <summary>{de?'Zeitstrahl und Demo':'Timeline and demo'}</summary>
    <div className="panel playlist-list">
      <button onClick={()=>{setTracks(demoTracks);setSource('demo');setScreen('setup')}}>{t.demo}<Disc3 size={18}/></button>
      <button onClick={()=>{setLocalTracks(loadLocalTracks());setSource('local');setScreen('local')}}>{t.local}<Upload size={18}/></button>
    </div>
    {spotify.canPlay&&<SpotifyCard lang={lang} onSelect={()=>setScreen('spotify')}/>}
  </details>}
 </section>}
 {screen==='quiz'&&session&&<QuizRound lang={lang} session={session} onChange={changeQuiz} controls={controls} onStop={stop} onExit={()=>{
   // Keep the registered Spotify device until we leave the quiz and its setup.
   stop();setSession(null);setScreen('play');
 }}/>}
 {(screen==='spotify'||(screen==='setup'&&source==='spotify'))&&<section className="content narrow" hidden={screen!=='spotify'}><Back onClick={()=>setScreen('play')} label={t.back}/><SpotifyPlaylists lang={lang} onReady={startSpotifySetup}/></section>}
 {(screen==='local'||(screen==='setup'&&source==='local'))&&<section className="content narrow" hidden={screen!=='local'}><Back onClick={()=>setScreen('play')} label={t.back}/><div className="section-head"><div><div className="eyebrow">01 / YOUR MUSIC</div><h2>{t.local}</h2><p>{t.localHelp}</p></div></div><div className="panel upload-panel"><label className="upload"><Upload/><b>{t.import}</b><small>CSV / JSON</small><input type="file" accept=".csv,.json,application/json,text/csv" onChange={e=>void importPlaylist(e.target.files?.[0])}/></label><label className="upload"><Music2/><b>{t.audio}</b><small>MP3 / WAV / OGG</small><input type="file" multiple accept="audio/*" onChange={e=>void importAudio(e.target.files)}/></label><p>{localTracks.length} {t.ready}</p></div>
 {localTracks.length>0&&<YearReview key={localImport} lang={lang} tracks={localTracks} onChange={setLocalTracks}
  onReady={items=>{setTracks(items);setScreen('setup')}}/>}</section>}
 {screen==='setup'&&<section className="content narrow"><Back onClick={()=>setScreen(source==='local'?'local':source==='spotify'?'spotify':'play')} label={t.back}/><div className="section-head"><div><div className="eyebrow">02 / THE LINEUP</div><h2>{t.setup}</h2><p>{tracks[0]?.yearSource==='composition'?`${t.composition} · ${tracks.length} ${t.ready}`:t.setupSub}</p></div><span className="step">02 <span>/ 03</span></span></div>{source==='spotify'&&<div className="panel" role="status"><div className="panel-heading"><span>SPOTIFY PLAYER</span></div><p>{spotifyPlayerStatus==='ready'?(lang==='de'?'Spotify-Player ist bereit.':'Spotify player is ready.'):spotifyPlayerStatus==='connecting'?(lang==='de'?'Spotify-Player wird verbunden...':'Connecting Spotify player...'):spotifyPlayerMessage}</p>{spotifyPlayerStatus==='error'&&<button className="spotify-action" onClick={()=>{const p=spotifyPlayer.current;if(p)void prepareSpotifyPlayer(p).catch(()=>{})}}>{lang==='de'?'Player erneut verbinden':'Retry player'}</button>}</div>}<div className="panel"><div className="panel-heading"><span>{t.names}</span><small>{names.length} / 8</small></div><div className="player-list">{names.map((name,i)=><div className="player-input" key={i}><span className="avatar" style={{background:colors[i],color:'#101114'}}>{i+1}</span><input aria-label={`${t.players} ${i+1}`} value={name} maxLength={30} onChange={e=>setNames(names.map((n,j)=>j===i?e.target.value:n))}/>{names.length>1&&<button className="icon-btn" aria-label={`Remove player ${i+1}`} onClick={()=>setNames(names.filter((_,j)=>j!==i))}><X size={18}/></button>}</div>)}</div>{names.length<8&&<button className="add-player" onClick={()=>setNames([...names,`Player ${names.length+1}`])}><Plus size={17}/> {t.add}</button>}</div><div className="panel"><div className="panel-heading"><span>{t.rules}</span></div><div className="settings-row"><label htmlFor="target">{t.target}</label><select id="target" value={target} onChange={e=>setTarget(Number(e.target.value))}>{[5,10,15,20].map(n=><option key={n}>{n}</option>)}</select></div><div className="settings-row"><label htmlFor="difficulty">{t.difficulty}</label><select id="difficulty" value={difficulty} onChange={e=>setDifficulty(e.target.value as Difficulty)}><option value="classic">{t.classic}</option><option value="expert">{t.expert}</option><option value="legend">{t.legend}</option></select></div></div>{tracks.length<=names.length?<p className="notice">{lang==='de'?'Ihr braucht mindestens einen Titel mehr als Spieler.':'You need at least one more track than players.'}</p>:tracks.length<names.length*target&&<p className="notice">✳ &nbsp;{t.notEnough}</p>}<button className="button primary wide" disabled={tracks.length<=names.length||(source==='spotify'&&spotifyPlayerStatus!=='ready')} onClick={()=>newGame()}>{t.startGame}<ArrowRight size={18}/></button></section>}
 {screen==='game'&&game&&player&&(game.phase==='over'?<section className="content narrow results"><div className="result-icon">✳</div><div className="eyebrow">GAME OVER</div><h2>{t.results}</h2><p>{game.reason==='exhausted'?t.exhausted:t.winner}</p><div className="panel leaderboard">{[...game.players].sort((a,b)=>b.timeline.length-a.timeline.length).map((p,i)=><div className="leader" key={p.name}><span className="rank">0{i+1}</span><span className="avatar" style={{background:p.color,color:'#101114'}}>{p.name[0]?.toUpperCase()}</span><div><b>{p.name}</b><small>{p.correct} {t.correctLabel} · {p.incorrect} {t.incorrectLabel}</small></div><strong>{p.timeline.length} <small>{t.score}</small></strong></div>)}</div><button className="button primary wide" onClick={()=>newGame(true)}>{t.rematch}<RotateCcw size={17}/></button><button className="button outline wide" onClick={()=>setScreen('source')}>{t.newGame}</button></section>:<section className="game-content"><div className="game-top"><button className="back" onClick={()=>{if(window.confirm(lang==='de'?'Spiel verlassen? Dein Spielstand bleibt gespeichert.':'Leave the game? Your progress will be saved.'))goHome()}}><ArrowLeft size={17}/> {t.exit}</button><span>{t.round} {game.round}</span><span>{game.pool.length} {lang==='de'?'übrig':'left'}</span></div><div className="game-layout"><div><div className="turn-label"><span className="avatar" style={{background:player.color,color:'#101114'}}>{player.name[0]?.toUpperCase()}</span><div><span>{t.turn}</span><b>{player.name}</b></div></div><div className="mystery-card"><div className="mystery-art"><div className="mystery-disc"><Music2 size={40}/></div><span className="sound-wave">▂ ▄ ▆ ▃ ▅ ▂ ▄ ▇ ▃ ▅ ▂</span></div><div className="mystery-info">{game.current?.source==='spotify'&&<SpotifyBrand href={game.phase==='reveal'?game.current.spotifyUrl:undefined}/>}
 {game.phase==='reveal' && composing && game.current
   ? <WorkReveal track={game.current} lang={lang}/>
   : <><div className="eyebrow">{game.phase==='reveal'?t.reveal:'NOW PLAYING'}</div>
     <h2>{game.phase==='reveal'?game.current?.title:t.mystery}</h2>
     <p>{game.phase==='reveal'?<>{game.current?.artist} · <b>{game.current?.year}</b></>:t.listenSub}</p></>}
 {controls}</div></div>{game.phase==='reveal'&&<div className={`feedback ${game.correct?'success':'failure'}`} role="status"><b>{game.correct?'✓':'×'} &nbsp;{game.correct?t.correct:t.incorrect}</b><span>{!game.correct&&`${t.position}: ${game.valid.map(i=>i+1).join(', ')}`}</span><button className="button primary" onClick={()=>{stop();setGame(nextTurn(game));setYear('');setArtist('');setTitle('')}}>{t.nextTurn}<SkipForward size={17}/></button></div>}</div><aside className="score-panel"><div className="panel-heading"><span>THE LINEUP</span><small>{t.target} {t.score}</small></div>{game.players.map((p,i)=><div className={`score-row ${i===game.active?'active':''}`} key={p.name}><span className="avatar" style={{background:p.color,color:'#101114'}}>{p.name[0]?.toUpperCase()}</span><b>{p.name}</b><strong>{p.timeline.length}<small> / {game.target}</small></strong></div>)}</aside></div><div className="timeline-section"><div className="timeline-title"><div><div className="eyebrow">{t.timeline}{composing&&' · '+t.composition}</div><h2>{t.place}</h2></div><span>{player.timeline.length} {t.score}</span></div><div className="timeline-scroll"><div className="timeline">{Array.from({length:player.timeline.length+1},(_,i)=><div className="timeline-item" key={i}><button disabled={game.phase!=='guess'} aria-label={`${t.position} ${i+1}`} aria-pressed={game.selected===i} className={`insert ${game.selected===i?'selected':''} ${game.phase==='reveal'&&game.valid.includes(i)?'valid':''}`} onClick={()=>setGame(selectPosition(game,i))}>{game.selected===i?<Check size={18}/>:<Plus size={18}/>}</button>{i<player.timeline.length&&<div className="track-card"><span className="track-number">{String(i+1).padStart(2,'0')}</span><strong>{player.timeline[i].year}</strong>{player.timeline[i].source==='spotify'?<a href={player.timeline[i].spotifyUrl} target="_blank" rel="noreferrer">{(composing&&player.timeline[i].piece)||player.timeline[i].title}</a>:<b>{(composing&&player.timeline[i].piece)||player.timeline[i].title}</b>}<small>{(composing&&player.timeline[i].composer)||player.timeline[i].artist}</small></div>}</div>)}</div></div>{game.phase==='guess'&&<div className="guess-actions">{game.difficulty!=='classic'&&<input type="number" placeholder={yearLabel} aria-label={yearLabel} value={year} onChange={e=>setYear(e.target.value)}/ >}{game.difficulty==='legend'&&<><input placeholder={t.artist} aria-label={t.artist} value={artist} onChange={e=>setArtist(e.target.value)}/><input placeholder={t.title} aria-label={t.title} value={title} onChange={e=>setTitle(e.target.value)}/></>}<button className="button primary" disabled={game.selected===null} onClick={()=>{stop();setGame(submitGuess(game,year,artist,title))}}>{t.confirm}<ArrowRight size={17}/></button></div>}</div></section>)}
 {screen==='how'&&<section className="content narrow"><Back onClick={goHome} label={t.back}/><div className="section-head"><div><div className="eyebrow">THE BASICS</div><h2>{t.how}</h2><p>{de?'Spielt solo, reihum mit bis zu acht Personen oder zu zweit im Duell.':'Play solo, take turns with up to eight people or duel on one phone.'}</p></div></div><div className="panel how-list">{[t.how1,t.how2,t.how3].map((s,i)=><div key={s}><span>0{i+1}</span><b>{s}</b><ChevronRight size={18}/></div>)}</div><button className="button primary wide" onClick={()=>setScreen('source')}>{t.start}<ArrowRight size={18}/></button></section>}
 {screen==='settings'&&<section className="content narrow"><Back onClick={goHome} label={t.back}/><div className="section-head"><div><div className="eyebrow">MAKE IT YOURS</div><h2>{t.settings}</h2></div></div><div className="panel"><div className="settings-row"><label htmlFor="language">{t.language}</label><select id="language" value={lang} onChange={e=>setLang(e.target.value as 'en'|'de')}><option value="en">English</option><option value="de">Deutsch</option></select></div></div><div className="panel"><h3>Privacy & Spotify</h3><p>{t.privacy}</p><p>Spotify: {spotify.status==='connected'?spotify.profile?.displayName:(lang==='de'?'Nicht verbunden':'Not connected')}. <a href="https://www.spotify.com/account/apps/" target="_blank" rel="noreferrer">Manage Spotify app access ↗</a></p><button className="danger" onClick={()=>{if(window.confirm(t.clear+'?')){stop();spotify.signOut();setGame(null);saveGame(null);clearImportedPlaylists();setSelectedId('');localStorage.removeItem('trackback.local.v1');indexedDB.deleteDatabase('trackback');setLocalTracks([]);setTracks(demoTracks);setSource('demo')}}}>{t.clear}</button></div></section>}
 {error&&<div className="toast" role="alert">{error}<button onClick={()=>setError('')} aria-label="Close"><X size={16}/></button></div>}
 </main><footer><span>© CLASSICEAR</span><span>MADE FOR MUSIC & GOOD COMPANY <span className="footer-star">✳</span></span></footer></div>
}
function Back({onClick,label}:{onClick:()=>void;label:string}){return <button className="back" onClick={onClick}><ArrowLeft size={17}/> {label}</button>}
