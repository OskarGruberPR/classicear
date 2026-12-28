import {describe, expect, it} from 'vitest';
import {createGame, selectPosition, submitGuess} from '../game/engine';
import {normalizeSpotifyTrack} from '../providers/spotify/api';
import {parsePlaylist, readCompositions} from './storage';
import {tracksForGame} from './years';
import {applyYears,preparedSchema} from './prepared';

const mars = {title:'The Planets, Op. 32: I. Mars, the Bringer of War', artist:'Gustav Holst',
  filename:'mars.wav', release_year:2018, composition_year:1914};

describe('composition years', () => {
  it('keeps composition data separate from recording credits and release years',()=>{
    const data=preparedSchema.parse({id:'a'.repeat(22),name:'Example',tracks:{'spotify:abc':{
      year:1928,source:'reviewed',piece:'Boléro',composer:'Maurice Ravel',era:'Moderne',pieceType:'Ballett'
    }}});
    const track=normalizeSpotifyTrack({item:{type:'track',id:'abc',name:'Boléro, M. 81',
      artists:[{name:'London Symphony Orchestra'}],album:{release_date:'1990'}}})!;
    const playlist=applyYears(data,[track]);
    expect(applyYears(undefined,[track])).toEqual([track]);
    expect(tracksForGame(playlist,'composition')[0]).toMatchObject({
      title:track.title,artist:track.artist,year:1928,releaseYear:1990,piece:'Boléro',
      composer:'Maurice Ravel',era:'Moderne',pieceType:'Ballett'
    });
    expect(tracksForGame(playlist,'release')[0].year).toBe(1990);
    const imported=readCompositions(JSON.stringify([{title:track.title,composition_year:1928,composer:'Maurice Ravel',
      piece:'Boléro',era:'Moderne',piece_type:'Ballett'}]),'ravel.json',[track]);
    expect(imported.get(track.id)).toEqual({compositionYear:1928,composer:'Maurice Ravel',
      piece:'Boléro',era:'Moderne',pieceType:'Ballett'});
    const yearOnly=readCompositions(JSON.stringify([{title:track.title,composition_year:1928}]),'years.json',[track]);
    expect(yearOnly.get(track.id)).toEqual({compositionYear:1928});
  });
  it('uses the same year for placement and exact guesses even if releases are reversed', () => {
    const playlist = parsePlaylist(JSON.stringify([
      mars, {...mars,title:'Other',filename:'other.wav',release_year:1992,composition_year:1920}
    ]),'works.json');
    const tracks = tracksForGame(playlist, 'composition');
    expect(tracksForGame(playlist, 'release').map(t => t.year)).toEqual([2018,1992]);
    const game = selectPosition(createGame(tracks,['A'],['red'],5,'expert',()=>0.9),0);
    expect(game.current).toMatchObject({year:1914, releaseYear:2018, yearSource:'composition'});
    expect(submitGuess(game,'1914','','').correct).toBe(true);
    expect(submitGuess(game,'2018','','').correct).toBe(false);
  });
  it('accepts a single date and never substitutes the other kind of date', () => {
    const tracks = parsePlaylist('title,artist,release_year,composition_year,filename\nA,B,,1914,a.wav\nC,D,2018,,b.wav','works.csv');
    expect(tracksForGame(tracks,'composition').map(t=>t.year)).toEqual([1914]);
    expect(tracksForGame(tracks,'release').map(t=>t.year)).toEqual([2018]);
    expect(()=>parsePlaylist(JSON.stringify([{...mars,composition_year:1900.1}]),'works.json')).toThrow();
  });
  it('matches unique recordings by title and credited artist, rejecting contradictory years', () => {
    const tracks = [{id:'a',title:'Mars',artist:'Gustav Holst, Orchestra',artists:['Gustav Holst','Orchestra'],source:'spotify' as const},
      {id:'b',title:'Mars',artist:'Other',source:'spotify' as const}];
    expect(readCompositions('title,composition_year\nMars,1914','x.csv',tracks).size).toBe(0);
    const csv='title,artist,composition_year\nMars,Gustav Holst,1914';
    expect(readCompositions(csv,'x.csv',tracks)).toEqual(new Map([['a',{compositionYear:1914}]]));
    expect(()=>readCompositions(csv+'\nMars,Orchestra,1916','x.csv',tracks)).toThrow();
  });
  it('accepts only well-formed ISRCs for recording links', () => {
    const track = (isrc:string) => normalizeSpotifyTrack({item:{id:'abc',type:'track',name:'Mars',
      artists:[{name:'Gustav Holst'}],album:{release_date:'2018'},external_ids:{isrc}}});
    expect(track('dea550105306')).toMatchObject({year:2018,isrc:'DEA550105306'});
    expect(track('../search')).not.toBeNull();
    expect(track('../search')?.isrc).toBeUndefined();
  });
});
