import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {ArrowRight,AudioLines,CalendarDays,Check,ChevronRight,Landmark,ListMusic,Music2,Plus,RotateCcw,Trophy,UserRound,X} from 'lucide-react';
import {answerQuiz,createQuiz,distinctPieces,eligiblePieces,nextQuiz,pickDuel,points,topics,type DuelPicks,type Piece,type Question,type Quiz,type QuizMode} from './game/quiz';
import {term} from './WorkDetails';
import {SpotifyBrand} from './providers/spotify/SpotifyBrand';
import {catalogFor,defaultPlaylistId} from './providers/spotify/presets';
import {useSpotifyAuth} from './providers/spotify/SpotifyAuthProvider';
import {spotifyUrl} from './providers/spotify/api';
import type {Prepared} from './data/prepared';
import './quiz.css';

type Language='de'|'en';
export type Session={quiz:Quiz;pool:Piece[]};

function playlistPieces(playlist?:Prepared){
  if(!playlist)return [];
  const excluded=new Set(playlist.excluded);
  return eligiblePieces(Object.entries(playlist.tracks).filter(([id])=>!excluded.has(id)).map(([id,t])=>({
    ...t,id,title:t.piece??'',artist:t.composer??'',source:'spotify',yearSource:'composition',
    spotifyUri:'spotify:track:'+id.slice(8),spotifyUrl:spotifyUrl('track',id.slice(8))
  })));
}

export function QuizSetup({lang,initialId,onStart,onImport,onPrepare,ready,playerError}:{
  ready:boolean;playerError:string;
  lang:Language;initialId:string;onStart:(session:Session)=>void;onImport:()=>void;onPrepare:()=>void
}){
  const de=lang==='de';
  const {profile}=useSpotifyAuth();
  const catalog=useMemo(()=>[...catalogFor(profile?.id).values()],[profile?.id]);
  const [id,setId]=useState(initialId || defaultPlaylistId);
  const playlist=catalog.find(p=>p.id===id)??catalog.find(p=>p.id===defaultPlaylistId)??catalog[0];
  const pool=useMemo(()=>playlistPieces(playlist),[playlist]);
  const count=useMemo(()=>distinctPieces(pool).length,[pool]);
  const [mode,setMode]=useState<QuizMode>('solo');
  const [names,setNames]=useState(de?['Spieler 1','Spieler 2']:['Player 1','Player 2']);
  const players=mode==='solo'?['Solo']:mode==='duel'?names.slice(0,2):names;
  const valid=players.every(p=>p.trim()) && new Set(players.map(p=>p.trim().toLowerCase())).size===players.length;
  const [rounds,setRounds]=useState(5);
  const maximum=mode==='turns'?Math.floor(count/players.length):count;
  const length=Math.min(rounds,maximum);
  useEffect(()=>{window.scrollTo(0,0);onPrepare()},[]);

  return <>
    <div className="spotify-heading"><div>
      <div className="eyebrow">{de?'KLASSIKQUIZ':'CLASSICAL QUIZ'}</div>
      <h2>{de?'Wie spielt ihr?':'How will you play?'}</h2>
      <p>{de?'Fünf Fragen pro Stück. Ein Punkt pro Frage.':'Five questions per piece. One point per question.'}</p>
    </div><SpotifyBrand href={playlist && spotifyUrl('playlist',playlist.id)}/></div>
    <div className="panel quiz-setup">
      <label htmlFor="quiz-list">Playlist</label>
      <select id="quiz-list" value={playlist?.id??''} onChange={e=>setId(e.target.value)}>
        {catalog.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <div className="quiz-meta"><span>{count} {de?'verschiedene Stücke':'distinct pieces'}</span>
        <button className="text-button" onClick={onImport}>{de?'Playlist importieren':'Import playlist'}</button>
      </div>
      <div className="year-modes" role="group" aria-label={de?'Spielmodus':'Mode'}>
        <button aria-pressed={mode==='solo'} onClick={()=>setMode('solo')}>Solo</button>
        <button aria-pressed={mode==='turns'} onClick={()=>setMode('turns')}>{de?'Reihum':'Take turns'}</button>
        <button aria-pressed={mode==='duel'} onClick={()=>setMode('duel')}>{de?'Duell':'Duel'}</button>
      </div>
      {mode==='duel'&&<p className="duel-hint">{de
        ?'Legt das Handy zwischen euch. Wer zuerst richtig tippt, bekommt den Punkt. Ihr habt je einen Versuch pro Frage.'
        :'Place the phone between you. The first correct tap wins the point. You each get one try per question.'}</p>}
      {mode!=='solo'&&<>
        <div className="player-list">{players.map((name,i)=><div className="player-input" key={i}>
          <span className="avatar">{i+1}</span>
          <input aria-label={(de?'Spieler ':'Player ')+(i+1)} value={name} maxLength={30}
            onChange={e=>setNames(names.map((n,j)=>i===j?e.target.value:n))}/>
          {players.length>2&&<button className="icon-btn" aria-label={(de?'Entfernen ':'Remove ')+(i+1)}
            onClick={()=>setNames(names.filter((_,j)=>j!==i))}><X size={16}/></button>}
        </div>)}</div>
        {mode==='turns'&&names.length<8&&<button className="add-player" onClick={()=>setNames([...names,''])}>
          <Plus size={16}/>{de?'Spieler hinzufügen':'Add player'}
        </button>}
        {!valid&&<p role="alert">{de?'Bitte unterschiedliche Namen eingeben.':'Enter a different name for each player.'}</p>}
      </>}
      {maximum>0?<div className="settings-row">
        <label htmlFor="rounds">{de?(mode==='turns'?'Stücke pro Person':'Stücke pro Spiel'):(mode==='turns'?'Pieces per player':'Pieces per game')}</label>
        <select id="rounds" value={length} onChange={e=>setRounds(Number(e.target.value))}>
          {Array.from(new Set([1,3,5,10,15,20,maximum])).filter(v=>v<=maximum).map(v=><option key={v}>{v}</option>)}
        </select>
      </div>:<p role="alert">{mode==='turns'
        ?(de?'Ihr braucht mindestens ein vollständiges Stück pro Person.':'You need at least one complete piece per player.')
        :(de?'Ihr braucht mindestens ein vollständiges Stück.':'You need at least one complete piece.')}</p>}
    </div>
    {playerError?<><p role="status">{playerError}</p>
      <button className="button primary wide" onClick={onPrepare}>{de?'Player erneut verbinden':'Retry player'}</button></>:
      <button className="button primary wide" disabled={!ready||!valid||!maximum}
        onClick={()=>onStart({quiz:createQuiz(pool,players,length,Math.random,mode),pool})}>
        {ready?(de?'Quiz starten':'Start quiz'):(de?'Verbinde mit Spotify …':'Connecting to Spotify…')}<ArrowRight size={18}/></button>}
    <p className="notice">{de?'Spotify und die Systemsteuerung können den Titel verraten.':'Spotify and system controls may reveal the title.'}</p>
  </>;
}

const labels={
  de:{era:'Epoche',composer:'Komponist',pieceType:'Stückart',piece:'Stück',year:'Kompositionsjahr'},
  en:{era:'Period',composer:'Composer',pieceType:'Work type',piece:'Piece',year:'Composition year'}
};
const prompts={
  de:{era:'Aus welcher Epoche stammt das Stück?',composer:'Wer hat es komponiert?',pieceType:'Welche Stückart hört ihr?',piece:'Welches Stück ist es?',year:'Wann wurde es komponiert?'},
  en:{era:'Which period is it from?',composer:'Who composed it?',pieceType:'What type of work is this?',piece:'Which piece is it?',year:'When was it composed?'}
};

function AnswerGrid({lang,question,choice,revealed,duel,onChoose}:{
  lang:Language;question:Question;choice?:string;revealed:boolean;duel?:boolean;onChoose:(value:string)=>void
}){
  const long=duel&&question.options.some(value=>term(value,lang).length>30);
  const extraLong=duel&&question.options.some(value=>term(value,lang).length>70);
  return <div className="answer-grid" data-long={long||undefined} data-extra-long={extraLong||undefined}>
    {question.options.map((value,i)=>{
      const selected=choice===value;
      const correct=revealed&&value===question.correct;
      const text=term(value,lang);
      return <button key={value} aria-pressed={selected} disabled={revealed||!!choice}
        className={correct?'correct':selected?'incorrect':''}
        onPointerDown={event=>{
          if(!duel||event.button!==0)return;
          // Leave scrolling available for unusually long imported titles. A tap still fires click.
          const label=event.currentTarget.querySelector('b');
          if(!label||label.scrollHeight<=label.clientHeight)onChoose(value);
        }}
        onClick={()=>onChoose(value)}>
        <span aria-hidden="true">
          {correct?<Check size={18}/>:selected?<X size={18}/>:'ABCD'[i]}
        </span>
        {duel?<b>{text}</b>:text}
      </button>;
    })}
  </div>;
}

function DuelQuestion({lang,quiz,controls,onExit,onNext}:{
  lang:Language;quiz:Quiz;controls:ReactNode;onExit:()=>void;onNext:(next:Quiz)=>void
}){
  const de=lang==='de';
  const [picks,setPicks]=useState<DuelPicks>([]);
  const index=quiz.answers.length;
  const question=quiz.questions[index];
  const next=answerQuiz(quiz,picks);
  const result=next.answers[index];
  const last=index===topics.length-1;

  function side(player:0|1){
    const {name,score}=quiz.players[player];
    const pick=picks[player];
    let message=prompts[lang][question.topic];
    if(result?.winner===null)message=de?'Kein Punkt':'No point';
    else if(result?.winner===player)message=de?'+1 Punkt!':'+1 point!';
    else if(result)message=pick?(de?'Falsch':'Incorrect'):(de?'Zu langsam':'Too slow');
    else if(pick)message=de?'Falsch – bitte warten':'Incorrect – please wait';
    function choose(value:string){
      // Process both fingers in event order, even when React batches the updates.
      setPicks(previous=>pickDuel(question,previous,player,value));
    }
    return <section className="duel-side" aria-label={name}>
      <div className="duel-player">
        <span className="avatar">{player+1}</span><b>{name}</b>
        <strong><Trophy size={16}/>{score+points(next,player)}</strong>
        <small>{de?'Runde':'Round'} {quiz.turn+1}/{quiz.rounds} · {de?'Frage':'Question'} {index+1}/{topics.length}</small>
      </div>
      <div className="duel-prompt">
        <h2 aria-live="polite">{message}</h2>
        {result&&<button className="button primary" onClick={()=>onNext(next)}>
          {last?(de?'Runde auswerten':'Show results'):(de?'Nächste Frage':'Next question')}<ArrowRight size={16}/>
        </button>}
      </div>
      <AnswerGrid lang={lang} question={question} choice={pick} revealed={!!result} duel onChoose={choose}/>
    </section>;
  }

  return <section className="duel-board" aria-label={de?'Duell':'Duel'}>
    {side(1)}
    <div className="duel-controls">
      <button className="icon-btn" onClick={onExit} aria-label={de?'Beenden':'Exit'}><X size={20}/></button>
      {controls}
      <SpotifyBrand/>
    </div>
    {side(0)}
  </section>;
}

export function QuizRound({lang,session,onChange,onExit,onStop,controls}:{
  lang:Language;session:Session;onChange:(session:Session)=>void;onExit:()=>void;onStop:()=>void;controls:ReactNode
}){
  const de=lang==='de';
  const {quiz:q,pool}=session;
  const duel=q.mode==='duel';
  const [choice,select]=useState('');
  const [showFinal,setShowFinal]=useState(false);
  const current=q.deck[q.turn];
  const active=q.turn%q.players.length;
  const question=q.questions[q.answers.length];
  const last=q.turn===q.deck.length-1;
  const label=labels[lang];
  const reviewing=!question;
  useEffect(()=>{window.scrollTo(0,0)},[reviewing,showFinal]);

  function confirm(quiz:Quiz){
    if(quiz.answers.length===topics.length)onStop();
    onChange({quiz,pool});
    select('');
  }
  function replay(){
    onChange({pool,quiz:createQuiz(pool,q.players.map(p=>p.name),q.rounds,Math.random,q.mode)});
    setShowFinal(false);
  }
  if(showFinal)return <QuizResults lang={lang} quiz={q} onReplay={replay} onNewGame={onExit}/>;
  if(duel&&question)return <DuelQuestion key={question.topic} lang={lang} quiz={q} controls={controls} onExit={onExit} onNext={confirm}/>;

  return <section className={reviewing?'content quiz-round reviewing':'content quiz-round'}>
    <div className="game-top">
      <button className="back" onClick={onExit}><X size={16}/>{de?'Beenden':'Exit'}</button>
      <span>{de?'Runde':'Round'} {q.turn+1} / {q.deck.length}</span>
      <SpotifyBrand href={question?undefined:current.spotifyUrl}/>
    </div>
    {question ? <>
      <div className="quiz-meta">
        <b>{q.players[active].name}</b>
        <span>{q.players[active].score} {de?'Punkte':'points'}</span>
      </div>
      <div className="quiz-audio">{controls}</div>
      <div className="quiz-steps">{topics.map((topic,i)=>
        <span key={topic} aria-current={question.topic===topic?'step':undefined} className={i<q.answers.length?'answered':''}>{label[topic]}</span>
      )}</div>
      <div aria-live="polite">
        <div className="eyebrow">{de?'FRAGE':'QUESTION'} {q.answers.length+1} / {topics.length} · {label[question.topic].toUpperCase()}</div>
        <h2>{prompts[lang][question.topic]}</h2>
      </div>
      <AnswerGrid key={question.topic} lang={lang} question={question} choice={choice} revealed={!!choice} onChoose={select}/>
      <div role="status" className="quiz-announcement">
        {choice && (choice===question.correct
          ? (de?'Richtig!':'Correct!')
          : (de?'Falsch. Richtig ist ':'Incorrect. The correct answer is ')+term(question.correct,lang))}
      </div>
      <button className="button primary wide" disabled={!choice} onClick={()=>confirm(answerQuiz(q,choice))}>
        {q.answers.length===topics.length-1?(de?'Runde auswerten':'Show results'):(de?'Nächste Frage':'Next question')}<ArrowRight size={18}/>
      </button>
    </>:<>
      <div className="eyebrow">
        <span>{de?'AUFLÖSUNG':'ANSWERS'}</span>
        {q.mode==='turns'&&<span>· {q.players[active].name}</span>}
      </div>
      {duel?<h2 className="duel-score">
        <span>{q.players[0].name}</span><strong>{points(q,0)} : {points(q,1)}</strong><span>{q.players[1].name}</span>
      </h2>:<h2>{points(q)} / {topics.length} {de?'Punkte':'points'}</h2>}
      <div className="panel quiz-review">
        {q.questions.map(({topic,correct},i)=>{
          const {winner,choice}=q.answers[i];
          const right=winner!==null;
          return <div key={topic} className={right?'right':'wrong'}>
            {right?<Check aria-label={de?'Richtig':'Correct'}/>:<X aria-label={de?'Falsch':'Wrong'}/>}
            <div><small>{label[topic]}</small><b>{term(correct,lang)}</b>
              {duel?<small>{right?q.players[winner].name+' +1':(de?'Kein Punkt':'No point')}</small>
                :!right&&<s>{term(choice,lang)}</s>}
            </div>
          </div>;
        })}
      </div>
      <button className="button primary wide" onClick={()=>last?setShowFinal(true):onChange({pool,quiz:nextQuiz(q,pool)})}>
        {last?(de?'Endstand anzeigen':'Show final scores'):(de?'Nächste Runde':'Next round')+(duel?'':' · '+q.players[(active+1)%q.players.length].name)}
        {last?<Trophy size={18}/>:<ArrowRight size={18}/>}
      </button>
    </>}
  </section>;
}

const topicIcons={era:Landmark,composer:UserRound,pieceType:ListMusic,piece:Music2,year:CalendarDays};

function QuizResults({lang,quiz,onReplay,onNewGame}:{
  lang:Language;quiz:Quiz;onReplay:()=>void;onNewGame:()=>void
}){
  const de=lang==='de';
  const ranking=[...quiz.players].sort((a,b)=>b.score-a.score);
  const leader=ranking[0];
  const multi=ranking.length>1;
  const tied=leader.score===ranking[1]?.score;
  const pieces=quiz.rounds;
  const maximum=pieces*topics.length;
  const [selected,setSelected]=useState(leader);
  const title=useRef<HTMLHeadingElement>(null);
  const chart=useRef<HTMLElement>(null);
  useEffect(()=>{title.current?.focus({preventScroll:true})},[]);

  return <section className={multi?'content quiz-results multiplayer':'content quiz-results'}>
    <div className="final-banner">
      <div className="final-record" aria-hidden="true">
        <div><Trophy/></div>
        <span>✦</span><span>✦</span><span>✦</span>
      </div>
      <h2 ref={title} tabIndex={-1}><AudioLines size={20}/>{de?'Endstand':'Final scores'}</h2>
      {multi&&<p className="final-winner">
        {tied?(de?'Gleichstand!':'It’s a tie!'):leader.name+(de?' gewinnt!':' wins!')}
      </p>}
      <p className="final-score">
        <strong>{leader.score}</strong> / {maximum} {de?'Punkte':'points'}
      </p>
      <p className="final-meta">
        {pieces} {de?'Stück'+(pieces===1?'':'e'):'piece'+(pieces===1?'':'s')}
        {quiz.mode==='turns'&&(de?' pro Person':' per player')} · {Math.round(leader.score/maximum*100)}{de?' % richtig':'% correct'}
      </p>
    </div>
    <div className="final-details">
      {multi&&<section className="final-ranking">
        <h3>{de?'Rangliste':'Leaderboard'}</h3>
        {ranking.map(player=>{
          const rank=ranking.findIndex(p=>p.score===player.score)+1;
          return <button key={player.name} aria-pressed={selected===player} aria-controls="topic-chart"
            onClick={()=>{
              setSelected(player);
              chart.current?.scrollIntoView({block:'nearest'});
            }}>
            <span>{rank}</span><b>{player.name}</b>
            <strong>{player.score} / {maximum}</strong><ChevronRight size={16}/>
          </button>;
        })}
      </section>}
      <section ref={chart} id="topic-chart" className="topic-chart" aria-labelledby="chart-title">
        <h3 id="chart-title">{de?'Punkte je Frage':'Points per question'}
          {multi&&<span aria-live="polite">{selected.name}</span>}
        </h3>
        <div key={selected.name}>
          {topics.map((topic,i)=>{
            const Icon=topicIcons[topic];
            const score=selected.byTopic[topic];
            return <div key={topic} className="topic-row" role="meter" aria-label={labels[lang][topic]}
              aria-valuenow={score} aria-valuemin={0} aria-valuemax={pieces} aria-valuetext={score+(de?' von ':' out of ')+pieces}>
              <span><Icon size={17}/>{labels[lang][topic]}</span>
              <div className="topic-track">
                <div style={{width:score/pieces*100+'%',animationDelay:i*65+'ms'}}/>
              </div>
              <span><b>{score}</b> / {pieces}</span>
            </div>;
          })}
        </div>
      </section>
    </div>
    <div className="final-actions">
      <button className="button primary" onClick={onReplay}><RotateCcw size={18}/>{de?'Nochmal spielen':'Play again'}</button>
      <button className="button outline" onClick={onNewGame}><Plus size={19}/>{de?'Neues Spiel':'New game'}</button>
    </div>
  </section>;
}
