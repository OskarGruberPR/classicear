import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
test('play, reveal, resume and finish a demo game',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Start playing'}).click();await page.getByRole('button',{name:'Play quiz'}).click();await page.getByRole('button',{name:/Demo collection/}).click();await page.getByLabel('Cards to win').selectOption('5');await page.getByRole('button',{name:'Start game'}).click();
 for(let i=0;i<9;i++){
  const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('trackback.game.v1')!));
  if(state.phase==='over')break;
  const timeline=state.players[state.active].timeline as {year:number}[];const year=state.current.year as number;const position=timeline.findIndex(x=>x.year>year);await page.getByRole('button',{name:`Insert at position ${position<0?timeline.length+1:position+1}`}).click();await page.getByRole('button',{name:'Lock in answer'}).click();await expect(page.getByText('Nailed it!')).toBeVisible();await page.getByRole('button',{name:'Next turn'}).click();
  if(i===1){await page.reload();await page.getByRole('button',{name:'Continue game'}).click()}
 }
 await expect(page.getByText('That’s a wrap.')).toBeVisible();
});
test('local validation, language and disabled Spotify',async({page})=>{
 const calls:string[]=[];page.on('request',req=>{if(req.url().includes('spotify.com'))calls.push(req.url())});await page.goto('/');await page.getByRole('button',{name:'Settings'}).click();await page.getByLabel('Language').selectOption('de');await page.getByRole('button',{name:'Zurück'}).click();await page.getByRole('button',{name:'Spiel starten'}).click();await page.getByRole('button',{name:'Spielen',exact:false}).first().click();await expect(page.getByText('SPOTIFY-ANMELDUNG').first()).toBeVisible();await page.getByRole('button',{name:/Eigene Musik/}).click();await page.locator('input[type=file]').first().setInputFiles({name:'invalid.csv',mimeType:'text/csv',buffer:Buffer.from('title,artist,release_year,filename\nA,B,,x.mp3')});await expect(page.getByRole('alert')).toBeVisible();expect(calls).toEqual([]);
});
test('mobile layout does not overflow',async({page})=>{await page.setViewportSize({width:375,height:812});await page.goto('/');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true)});
test('imports local audio and consumes an incorrect guess',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Start playing'}).click();await page.getByRole('button',{name:'Play quiz'}).click();await page.getByRole('button',{name:/Your own music/}).click();
 const csv='title,artist,release_year,filename\nOne,Artist,1980,a.wav\nTwo,Artist,1990,b.wav\nThree,Artist,2000,c.wav';await page.locator('input[type=file]').first().setInputFiles({name:'songs.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
 const audio=readFileSync('public/demo/suite.wav');await page.locator('input[type=file]').nth(1).setInputFiles(['a.wav','b.wav','c.wav'].map(name=>({name,mimeType:'audio/wav',buffer:audio})));await page.getByRole('button',{name:'Continue'}).click();await page.getByRole('button',{name:'Start game'}).click();await page.getByRole('button',{name:'Play track'}).click();await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
 const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('trackback.game.v1')!));const wrong=state.current.year<state.players[0].timeline[0].year?2:1;await page.getByRole('button',{name:`Insert at position ${wrong}`}).click();await page.getByRole('button',{name:'Lock in answer'}).click();await expect(page.getByText('Not quite!')).toBeVisible();await page.getByRole('button',{name:'Next turn'}).click();await expect(page.getByText('Player 2').first()).toBeVisible();
});
