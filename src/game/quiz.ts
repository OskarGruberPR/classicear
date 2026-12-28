import {normalize, shuffle, type Track} from './engine';
import fallback from '../../assets/quiz-options.json';

export const topics = ['era', 'composer', 'pieceType', 'piece', 'year'] as const;
type Topic = typeof topics[number];
type Random = () => number;
export type Piece = Track & Required<Pick<Track, 'era'|'composer'|'pieceType'|'piece'>>;
export type Question = {topic:Topic; correct:string; options:string[]};
export type QuizMode = 'solo'|'turns'|'duel';
export type DuelPicks = [string?,string?];
type QuizPlayer = {name:string; score:number; byTopic:Record<Topic,number>};
type QuizAnswer = {winner:number|null; choice?:string};
export type Quiz = {
  mode:QuizMode;
  rounds:number;
  players:QuizPlayer[];
  deck:Piece[];
  turn:number;
  questions:Question[];
  answers:QuizAnswer[];
};

function clean(value?:string) {
  return value?.trim().replace(/^≈\s*/, '') || '';
}

export function eligiblePieces(tracks:Track[]):Piece[] {
  return tracks.flatMap(t => {
    const piece = clean(t.piece), composer = clean(t.composer), pieceType = clean(t.pieceType);
    const era = clean(t.era).replace(/^Wiener Klassik$/i, 'Klassik');
    if (t.yearSource !== 'composition' || !Number.isInteger(t.year) ||
        ![piece,composer,pieceType,era].every(v => normalize(v))) return [];
    return [{...t, piece, composer, pieceType, era}];
  });
}

function years(year:number, random:Random) {
  const values = new Set([year]);
  for (let tries=0; values.size<4 && tries<100; tries++) {
    // Box–Muller, standard deviation 50 years. Reject duplicates and future dates.
    const z = Math.sqrt(-2*Math.log(1-random())) * Math.cos(2*Math.PI*random());
    const value = Math.round(year + 50*z);
    if (value >= 1000 && value <= new Date().getFullYear()) values.add(value);
  }
  for (let offset=1; values.size<4; offset++) values.add(year < 1500 ? year+offset : year-offset);
  return [...values].map(String);
}

export function questionsFor(track:Piece, pool:Piece[], random:Random = Math.random):Question[] {
  const same = (a:string,b:string) => normalize(a) === normalize(b);
  return topics.map(topic => {
    const correct = String(track[topic]);
    if (topic === 'year') return {topic, correct, options: shuffle(years(track.year,random), random)};
    const options = [correct];
    function candidates(items:Piece[]) {
      const unique = new Map<string,string>();
      for (const t of items) {
        const value = String(t[topic]);
        if (!same(value,correct)) unique.set(normalize(value),value);
      }
      return shuffle([...unique.values()],random);
    }
    function fill(values:string[], limit=4) {
      for (const value of values) {
        if (options.length >= limit) break;
        if (!options.some(v => same(v,value))) options.push(value);
      }
    }
    if (topic === 'composer') {
      fill(candidates(pool.filter(t => same(t.era,track.era))));
    }
    if (topic === 'piece') {
      const composer = candidates(pool.filter(t => same(t.composer,track.composer)));
      const style = candidates(pool.filter(t => same(t.era,track.era) && same(t.pieceType,track.pieceType)));
      // Reserve a sole matching work for the second slot if another is available.
      if (style.length === 1 && composer.length > 1) fill(composer.filter(v=>!same(v,style[0])),2);
      fill(composer,2);
      fill(style,options.length+1);
    }
    fill(candidates(pool));
    if (options.length < 4) fill(shuffle(fallback[topic],random));
    return {topic,correct,options:shuffle(options,random)};
  });
}

export function distinctPieces(pool:Piece[]) {
  return [...new Map(pool.map(t => [normalize(t.composer)+'|'+normalize(t.piece), t])).values()];
}

export function createQuiz(pool:Piece[], names:string[], rounds:number, random:Random=Math.random,
  mode:QuizMode=names.length===1?'solo':'turns'):Quiz {
  const players = names.map(name => ({
    name:name.trim(),score:0,byTopic:{era:0,composer:0,pieceType:0,piece:0,year:0}
  }));
  const validCount=mode==='duel'?players.length===2:mode==='solo'?players.length===1:players.length>=2&&players.length<=8;
  if (!validCount || players.some(p => !p.name) ||
      new Set(players.map(p => p.name.toLowerCase())).size!==players.length) throw Error('Invalid players');
  const deck = distinctPieces(shuffle(pool,random));
  const count=mode==='turns'?rounds*players.length:rounds;
  if (!Number.isInteger(rounds) || rounds<1 || count>deck.length) throw Error('Not enough pieces');
  return {mode,rounds,players,deck:deck.slice(0,count),turn:0,questions:questionsFor(deck[0],pool,random),answers:[]};
}

export function points(q:Quiz, player=q.turn%q.players.length) {
  return q.answers.filter(a=>a.winner===player).length;
}

export function pickDuel(question:Question, picks:DuelPicks, player:0|1, choice:string):DuelPicks {
  if (picks[player] || picks.includes(question.correct) || !question.options.includes(choice)) return picks;
  const next:DuelPicks=[...picks];
  next[player]=choice;
  return next;
}

export function answerQuiz(q:Quiz, choice:string|DuelPicks):Quiz {
  const question=q.questions[q.answers.length];
  if (!question) return q;
  let answer:QuizAnswer;
  if (typeof choice==='string') {
    if (q.mode==='duel' || !question.options.includes(choice)) return q;
    answer={choice,winner:choice===question.correct?q.turn%q.players.length:null};
  } else {
    if (q.mode!=='duel' || choice.some(v=>v!==undefined&&!question.options.includes(v))) return q;
    const winner=choice.indexOf(question.correct);
    if (winner===-1 && (!choice[0] || !choice[1])) return q;
    answer={winner:winner===-1?null:winner};
  }
  const next = {...q,answers:[...q.answers,answer]};
  if (next.answers.length===topics.length) {
    next.players=q.players.map((p,i) => {
      const correct=q.questions.filter((_,j)=>next.answers[j].winner===i);
      if (!correct.length) return p;
      const byTopic={...p.byTopic};
      for (const {topic} of correct) byTopic[topic]++;
      return {...p,score:p.score+correct.length,byTopic};
    });
  }
  return next;
}

export function nextQuiz(q:Quiz, pool:Piece[], random:Random=Math.random):Quiz {
  const turn = q.turn+1;
  if (q.answers.length!==topics.length || !q.deck[turn]) return q;
  return {...q,turn,questions:questionsFor(q.deck[turn],pool,random),answers:[]};
}
