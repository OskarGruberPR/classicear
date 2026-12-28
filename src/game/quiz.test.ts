import {describe,expect,it} from 'vitest';
import {answerQuiz,createQuiz,eligiblePieces,nextQuiz,pickDuel,points,questionsFor,topics,type Piece} from './quiz';
import playlist from '../../assets/playlists/public/5Qzl6GyEPtMWOky2XPmYty.json';

const pool=eligiblePieces(Object.entries(playlist.tracks).map(([id,t])=>({
  ...t,id,source:'spotify',yearSource:'composition',title:t.piece,artist:t.composer
})));
const fixed=()=>0.5;
describe('classical quiz',()=>{
  it('uses the playlist metadata and never fills a missing answer with recording metadata',()=>{
    const track=pool[0];
    expect(eligiblePieces([{...track,composer:''},{...track,piece:undefined},{...track,yearSource:'album'}])).toEqual([]);
    expect(eligiblePieces([{...track,era:'≈ Moderne'}])[0].era).toBe('Moderne');
  });
  it('produces exactly four distinct choices with one correct answer per topic, even with one piece',()=>{
    for(const track of pool)for(const source of [[track],pool]){
      const questions=questionsFor(track,source,fixed);
      expect(questions.map(q=>q.topic)).toEqual(topics);
      for(const q of questions){
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options).size).toBe(4);
        expect(q.options).toContain(String(track[q.topic]));
      }
    }
  });
  it('uses same-era composers and reserves an overlapping style match',()=>{
    const collection:Piece[]=['A','B','C','D','E','F'].map((piece,i)=>({
      ...pool[0],piece,composer:i<=2?'X':piece,pieceType:i<=1?'Lied':piece,era:'Moderne'
    }));
    collection.push({...pool[0],piece:'G',composer:'G',era:'Barock'});
    const [,,types,works]=questionsFor(collection[0],collection,fixed);
    expect(works.options).toEqual(expect.arrayContaining(['A','B','C']));
    expect(types.options.every(v=>collection.some(t=>t.pieceType===v))).toBe(true);
    expect(questionsFor(collection[0],collection,fixed)[1].options.sort()).toEqual(['D','E','F','X']);
  });
  it('draws years with a standard deviation close to 50 around the composition year',()=>{
    let seed=42;
    const random=()=>((seed=seed*16807%2147483647)/2147483647);
    const t={...pool[0],year:1700};
    const offsets=Array.from({length:1000},()=>questionsFor(t,[t],random)[4].options.map(v=>Number(v)-1700)).flat().filter(Boolean);
    expect(offsets.length).toBe(3000);
    expect(Math.abs(offsets.reduce((a,b)=>a+b,0)/3000)).toBeLessThan(3);
    expect(Math.sqrt(offsets.reduce((a,b)=>a+b*b,0)/3000)).toBeCloseTo(50,-1);
  });
  it('scores once at the end of each turn and rotates players without repeating works',()=>{
    let q=createQuiz(pool,['Anna','Ben'],2,fixed);
    expect(q.deck.length).toBe(4);
    expect(nextQuiz(q,pool)).toBe(q);
    for(const count of [5,0,3,2]){
      for(const [i,question] of q.questions.entries()){
        q=answerQuiz(q,question.options.find(v=>(v===question.correct)===(i<count))!);
      }
      expect(points(q)).toBe(count);
      expect(answerQuiz(q,'invalid')).toBe(q);
      q=nextQuiz(q,pool,fixed);
    }
    expect(q.players.map(p=>p.score)).toEqual([8,2]);
    expect(q.players.map(p=>p.byTopic)).toEqual([
      {era:2,composer:2,pieceType:2,piece:1,year:1},
      {era:1,composer:1,pieceType:0,piece:0,year:0}
    ]);
    expect(q.turn).toBe(3);
    expect(()=>createQuiz([pool[0],pool[0]],['Anna','Ben'],1)).toThrow();
  });

  it('shares each piece between exactly two players in a duel',()=>{
    const one=[pool[0]];
    expect(createQuiz(one,['Anna','Ben'],1,fixed,'duel').deck).toEqual(one);
    expect(()=>createQuiz(one,['Anna'],1,fixed,'duel')).toThrow();
    expect(()=>createQuiz(one,['Anna','Ben','Chris'],1,fixed,'duel')).toThrow();
    expect(()=>createQuiz(one,['Anna','Ben'],2,fixed,'duel')).toThrow();
  });

  it('locks each duel pick and awards only the first correct tap',()=>{
    const q=createQuiz(pool,['Anna','Ben'],1,fixed,'duel');
    const question=q.questions[0];
    const {correct}=question;
    const wrong=question.options.find(v=>v!==correct)!;
    expect(pickDuel(question,[],0,'invalid')).toEqual([]);
    expect(answerQuiz(q,correct)).toBe(q);
    const miss=pickDuel(question,[],0,wrong);
    expect(answerQuiz(q,miss)).toBe(q);
    expect(pickDuel(question,miss,0,correct)).toBe(miss);
    const win=pickDuel(question,miss,1,correct);
    expect(points(answerQuiz(q,win),1)).toBe(1);
    const fast=pickDuel(question,[],1,correct);
    expect(pickDuel(question,fast,0,correct)).toBe(fast);
    expect(points(answerQuiz(q,fast),0)).toBe(0);
    const bothWrong=answerQuiz(q,pickDuel(question,miss,1,wrong));
    expect(bothWrong.answers).toEqual([{winner:null}]);
  });

  it('keeps individual duel scores and topic totals across shared rounds',()=>{
    let q=createQuiz(pool,['Anna','Ben'],2,fixed,'duel');
    for(let round=0;round<2;round++){
      expect(q.turn).toBe(round);
      expect(q.answers).toEqual([]);
      for(const [i,question] of q.questions.entries()){
        q=answerQuiz(q,pickDuel(question,[],i%2===0?0:1,question.correct));
      }
      expect(points(q,0)).toBe(3);
      expect(points(q,1)).toBe(2);
      expect(answerQuiz(q,[])).toBe(q);
      q=nextQuiz(q,pool,fixed);
    }
    expect(q.players.map(p=>p.score)).toEqual([6,4]);
    expect(q.players.map(p=>p.byTopic)).toEqual([
      {era:2,composer:0,pieceType:2,piece:0,year:2},
      {era:0,composer:2,pieceType:0,piece:2,year:0}
    ]);
  });
});
