import {describe,expect,it} from 'vitest';
import {foundryInput,foundryPiece,foundryResultSchema,foundryRetryDelay,retryableFoundryError} from './foundry-playlist.ts';
import type {Track} from '../src/game/engine.ts';

const track:Track={id:'spotify:one',title:'Mars',artist:'Orchestra',year:2001,source:'spotify',isrc:'DEA550105306'};
const data={piece:'The Planets: Mars',composer:'Gustav Holst',era:'Moderne',subEra:null,pieceType:'Suite',year:1914,
  themes:[],historicalFact:null,funFact:null};

describe('Foundry playlist preparation',()=>{
  it('passes Spotify album year separately from the work year and marks agent results',()=>{
    expect(foundryInput(track)).toMatchObject({title:'Mars',releaseYear:2001,isrc:'DEA550105306'});
    expect(foundryPiece(foundryResultSchema.parse(data))).toEqual({piece:data.piece,composer:data.composer,
      era:data.era,pieceType:data.pieceType,year:1914,source:'foundry',subEra:null,themes:[],historicalFact:null,funFact:null});
  });
  it('does not make incomplete or implausible answers playable',()=>{
    expect(foundryPiece(foundryResultSchema.parse({...data,year:null}))).toBeUndefined();
    expect(foundryPiece(foundryResultSchema.parse({...data,composer:null}))).toBeUndefined();
    expect(foundryResultSchema.safeParse({...data,year:9999}).success).toBe(false);
    expect(foundryResultSchema.safeParse({...data,extra:'invalid'}).success).toBe(false);
  });
  it('retries transient service failures but not authorization failures',()=>{
    expect(retryableFoundryError({status:429})).toBe(true);
    expect(retryableFoundryError({status:503})).toBe(true);
    expect(retryableFoundryError({status:403})).toBe(false);
    expect(foundryRetryDelay({headers:new Headers({'retry-after-ms':'4500'})},0)).toBe(4500);
    expect(foundryRetryDelay({headers:new Headers({'retry-after':'3'})},0)).toBe(3000);
    expect(foundryRetryDelay({},2)).toBe(8000);
  });
});
