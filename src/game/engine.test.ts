import {describe,it,expect} from 'vitest';
import {createGame,nextTurn,normalize,selectPosition,shuffle,submitGuess,validPositions,type Track} from './engine';
const track=(year:number,id=String(year)):Track=>({id,title:`Title ${id}`,artist:'Artist',year,source:'demo'});
describe('timeline',()=>{
 it('accepts beginning, end and equal years',()=>{const t=[track(1984,'a'),track(1984,'b'),track(1999)];expect(validPositions(t,1970)).toEqual([0]);expect(validPositions(t,2000)).toEqual([3]);expect(validPositions(t,1984)).toEqual([0,1,2]);expect(validPositions(t,NaN)).toEqual([])});
 it('shuffles without changing the original',()=>{const values=[1,2,3];expect(shuffle(values,()=>0)).toEqual([2,3,1]);expect(values).toEqual([1,2,3])});
 it('normalizes punctuation and accents',()=>expect(normalize('  Écho—  SONG! ')).toBe('echo song'));
});
describe('turns',()=>{
 it('scores once and advances without repeating tracks',()=>{let g=createGame([track(1980),track(1990),track(2000),track(2010)],['A'],['red'],2,'classic',()=>0);const pos=validPositions(g.players[0].timeline,g.current!.year)[0];g=selectPosition(g,pos);g=submitGuess(g,'','','');expect(g.players[0].correct).toBe(1);expect(submitGuess(g,'','','')).toEqual(g);expect(nextTurn(g).phase).toBe('over')});
 it('ends on exhaustion and consumes incorrect guesses',()=>{let g=createGame([track(1980),track(1990)],['A'],['red'],5,'classic',()=>0);const valid=validPositions(g.players[0].timeline,g.current!.year);g=selectPosition(g,valid[0]===0?1:0);g=submitGuess(g,'','','');expect(g.players[0].incorrect).toBe(1);expect(nextTurn(g).reason).toBe('exhausted')});
 it('requires exact year and text in legend mode',()=>{let g=createGame([track(1980),track(1990)],['A'],['red'],5,'legend',()=>0);g=selectPosition(g,validPositions(g.players[0].timeline,g.current!.year)[0]);g=submitGuess(g,String(g.current!.year),'wrong',g.current!.title);expect(g.correct).toBe(false)});
 it('accepts any credited artist in legend mode',()=>{let g=createGame([track(1980),track(1990)],['A'],['red'],5,'legend',()=>0);g={...g,current:{...g.current!,artist:'Artist One, Artist Two',artists:['Artist One','Artist Two']}};g=selectPosition(g,validPositions(g.players[0].timeline,g.current!.year)[0]);g=submitGuess(g,String(g.current!.year),'artist two',g.current!.title);expect(g.correct).toBe(true)});
});
