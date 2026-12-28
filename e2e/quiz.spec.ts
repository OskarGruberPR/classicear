import {test,expect,type Page} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import playlist from '../assets/playlists/public/5Qzl6GyEPtMWOky2XPmYty.json' with {type:'json'};
import type {Prepared} from '../src/data/prepared';

const origin='http://127.0.0.1:5174/';
const scope='playlist-read-private streaming user-read-email user-read-private user-modify-playback-state';

test.beforeEach(async({page})=>{
  await page.addInitScript(({origin,scope})=>{
    localStorage.setItem('trackback.lang','de');
    sessionStorage.setItem('trackback.spotify.session.v1',JSON.stringify({
      clientId:'mock-client',redirectUri:origin,refreshToken:'test',scope
    }));
  },{origin,scope});
  await page.route('https://accounts.spotify.com/api/token',route=>route.fulfill({
    json:{access_token:'access',refresh_token:'test',expires_in:3600,scope}
  }));
  await page.route('https://api.spotify.com/v1/me',route=>route.fulfill({json:{id:'host'}}));
  await page.goto(origin);
  await page.getByRole('button',{name:'Spiel starten'}).click();
  await expect(page.locator('.quiz-menu .source-card')).toHaveCount(2);
});

async function mockPlayer(page:Page,autoReady=true){
  await page.route('https://sdk.scdn.co/spotify-player.js',route=>route.fulfill({
    contentType:'application/javascript',body:`window.Spotify={Player:class {
      addListener(name,fn){this[name]=fn}
      connect(){window.quizPlayer=this;if(${autoReady})this.ready({device_id:'mock'});return Promise.resolve(true)}
      disconnect(){} activateElement(){return Promise.resolve()}
      async pause(){window.pauses=(window.pauses||0)+1}
      async resume(){window.resumes=(window.resumes||0)+1}
      getCurrentState(){return Promise.resolve({paused:false,position:1000,duration:200000})}
    }};window.onSpotifyWebPlaybackSDKReady();`
  }));
  let id='';
  await page.route('https://api.spotify.com/v1/me/player/play**',route=>{
    if(route.request().method()==='PUT')id=route.request().postDataJSON().uris[0].replace('spotify:track:','spotify:');
    return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'PUT, OPTIONS','access-control-allow-headers':'authorization,content-type'}});
  });
  const tracks=playlist.tracks as Prepared['tracks'];
  return ()=>tracks[id];
}

test('selects the standard playlist for a new quiz',async({page})=>{
  await mockPlayer(page,false);
  await page.getByRole('button',{name:/Spielen/}).first().click();
  await expect(page.locator('#quiz-list')).toHaveValue(playlist.id);
  await expect(page.getByRole('button',{name:/Verbinde mit Spotify/})).toBeDisabled();
  await page.waitForFunction(()=>!!Reflect.get(window,'quizPlayer'));
  await page.evaluate(()=>Reflect.get(window,'quizPlayer').ready({device_id:'mock'}));
  await expect(page.getByRole('button',{name:'Quiz starten'})).toBeEnabled();
});

test('stops the old track and reuses the Spotify device for the next quiz',async({page})=>{
  await mockPlayer(page);
  const starts:string[]=[];
  page.on('request',request=>{
    if(request.method()==='PUT'&&request.url().includes('/me/player/play?'))starts.push(request.url());
  });
  await page.getByRole('button',{name:/Spielen/}).first().click();
  const start=page.getByRole('button',{name:'Quiz starten'});
  const pause=page.getByRole('button',{name:'Pause'});
  await start.click();
  await expect(pause).toBeVisible();
  const device=await page.evaluateHandle(()=>Reflect.get(window,'quizPlayer'));
  await page.getByRole('button',{name:'Beenden'}).click();
  expect(await page.evaluate(()=>Reflect.get(window,'pauses'))).toBe(1);
  await start.click();
  await expect(pause).toBeVisible();
  expect(starts).toHaveLength(2);
  expect(await device.evaluate(first=>first===Reflect.get(window,'quizPlayer'))).toBe(true);
});

test('plays through the questions, resumes after a pause and stops for the review',async({page})=>{
  await mockPlayer(page);
  const starts:string[]=[];
  page.on('request',request=>{
    if(request.method()==='PUT'&&request.url().includes('/me/player/play?'))starts.push(request.postDataJSON().uris[0]);
  });
  await page.getByRole('button',{name:/Spielen/}).first().click();
  await page.locator('#quiz-list').selectOption(playlist.id);
  await page.getByLabel('Stücke pro Spiel').focus();
  await page.waitForFunction(()=>!!Reflect.get(window,'quizPlayer'));
  expect(starts).toHaveLength(0);
  await page.getByRole('button',{name:'Quiz starten'}).click();
  const pause=page.getByRole('button',{name:'Pause'});
  for(let i=0;i<5;i++){
    await expect(pause).toBeVisible();
    if(i===1||i===3)await pause.click();
    await page.locator('.answer-grid button').first().click();
    if(i===1||i===3)await expect(page.getByRole('button',{name:'Titel abspielen'})).toBeVisible();
    await page.getByRole('button',{name:i===4?'Runde auswerten':'Nächste Frage'}).click();
  }
  await expect(page.locator('.quiz-review')).toBeVisible();
  expect(starts).toHaveLength(1);
  expect(await page.evaluate(()=>Reflect.get(window,'resumes'))).toBe(2);
  expect(await page.evaluate(()=>Reflect.get(window,'pauses'))).toBe(3);
});

test('allows a manual retry on the same question when the browser blocks autoplay',async({page})=>{
  const currentWork=await mockPlayer(page);
  const starts:string[]=[];
  page.on('request',request=>{
    if(request.method()==='PUT'&&request.url().includes('/me/player/play?'))starts.push(request.postDataJSON().uris[0]);
  });
  await page.getByRole('button',{name:/Spielen/}).first().click();
  await page.locator('#quiz-list').selectOption(playlist.id);
  await page.getByRole('button',{name:'Quiz starten'}).click();
  await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
  const first=currentWork();
  await page.evaluate(uri=>{
    const player=Reflect.get(window,'quizPlayer');
    player.getCurrentState=async()=>({paused:true,track_window:{current_track:{uri}}});
    player.autoplay_failed();
  },starts[0]);
  await expect(page.getByRole('alert')).toContainText('Bitte die Wiedergabe erneut antippen');
  await page.getByRole('button',{name:'Erneut versuchen'}).click();
  await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(starts).toHaveLength(1);
  expect(await page.evaluate(()=>Reflect.get(window,'resumes'))).toBe(1);
  await expect(page.getByText('FRAGE 1 / 5',{exact:false})).toBeVisible();
  expect(currentWork()).toEqual(first);
});

test('reviews the final turn before showing scores and switching between players',async({page})=>{
  const currentWork=await mockPlayer(page);
  await page.setViewportSize({width:375,height:812});
  await page.getByRole('button',{name:/Spielen/}).first().click();
  await page.locator('#quiz-list').selectOption(playlist.id);
  await page.getByRole('button',{name:'Reihum'}).click();
  await page.getByLabel('Stücke pro Person').selectOption('1');
  await page.getByRole('button',{name:'Quiz starten'}).click();
  await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
  const work=currentWork();
  for (const [i,value] of [work.era,work.composer,work.pieceType,work.piece,work.year].entries()){
    const grid=page.locator('.answer-grid');
    await expect(grid.getByRole('button')).toHaveCount(4);
    expect(new Set(await grid.getByRole('button').allInnerTexts()).size).toBe(4);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await expect(grid.locator('button:enabled')).toHaveCount(4);
    await expect(grid.locator('.correct')).toHaveCount(0);
    const answer=grid.getByRole('button',{name:String(value),exact:true});
    await answer.click();
    await expect(answer).toHaveClass('correct');
    await expect(answer).toHaveCSS('background-color','rgb(34, 55, 31)');
    await expect(grid.locator('button:disabled')).toHaveCount(4);
    await expect(page.getByRole('status')).toHaveText('Richtig!');
    await page.getByRole('button',{name:i===4?'Runde auswerten':'Nächste Frage'}).click();
  }
  await expect(page.getByRole('heading',{name:'5 / 5 Punkte'})).toBeVisible();
  await page.getByRole('button',{name:/Nächste Runde/}).click();
  await expect(page.locator('.quiz-meta')).toContainText('Spieler 2');
  await expect(page.locator('.quiz-meta')).toContainText('0 Punkte');
  await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
  const second=currentWork();
  expect(second).not.toEqual(work);
  for(let i=0;i<5;i++){
    const grid=page.locator('.answer-grid');
    const correct=grid.getByRole('button',{name:second.era,exact:true});
    if(i===0){
      await grid.getByRole('button').filter({hasNotText:second.era}).first().click();
      await expect(grid.locator('button.incorrect')).toHaveCSS('background-color','rgb(65, 32, 35)');
      await expect(correct).toHaveClass('correct');
      await expect(correct).toBeDisabled();
      await expect(page.getByRole('status')).toContainText('Falsch. Richtig ist '+second.era);
    }else await grid.getByRole('button').first().click();
    await page.getByRole('button',{name:i===4?'Runde auswerten':'Nächste Frage'}).click();
  }
  await expect(page.getByText('AUFLÖSUNG')).toBeVisible();
  await expect(page.locator('.quiz-review>div')).toHaveCount(5);
  await expect(page.getByRole('heading',{name:'Endstand'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Nochmal spielen'})).toHaveCount(0);
  await page.getByRole('button',{name:'Endstand anzeigen'}).click();
  await expect(page.locator('.quiz-review')).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Endstand'})).toBeFocused();
  await expect(page.getByText('Spieler 1 gewinnt!')).toBeVisible();
  await expect(page.getByRole('button',{name:/Spieler 1/,pressed:true})).toContainText('5 / 5');
  await expect(page.getByRole('meter')).toHaveCount(5);
  const era=page.getByRole('meter',{name:'Epoche'});
  await expect(era).toHaveAttribute('aria-valuenow','1');
  await page.getByRole('button',{name:/Spieler 2/}).click();
  await expect(era).toHaveAttribute('aria-valuenow','0');
  await expect(page.getByRole('heading',{name:/Punkte je Frage/})).toContainText('Spieler 2');
  await page.getByRole('button',{name:'Nochmal spielen'}).click();
  await expect(page.getByText('Runde 1 / 2')).toBeVisible();
  await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
  await expect(page.locator('.quiz-meta')).toContainText('Spieler 1');
  await expect(page.locator('.quiz-meta')).toContainText('0 Punkte');
});

test('adds solo points per question across pieces and returns to setup for a new game',async({page})=>{
  const currentWork=await mockPlayer(page);
  await page.getByRole('button',{name:/Spielen/}).first().click();
  await page.locator('#quiz-list').selectOption(playlist.id);
  await page.getByLabel('Stücke pro Spiel').selectOption('3');
  await page.getByRole('button',{name:'Quiz starten'}).click();
  for(const [turn,count] of [5,3,1].entries()){
    await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
    const work=currentWork();
    for(const [i,value] of [work.era,work.composer,work.pieceType,work.piece,work.year].entries()){
      const grid=page.locator('.answer-grid');
      const correct=grid.getByRole('button',{name:String(value),exact:true});
      const wrong=grid.getByRole('button').filter({hasNotText:String(value)}).first();
      await (i<count?correct:wrong).click();
      await page.getByRole('button',{name:i===4?'Runde auswerten':'Nächste Frage'}).click();
    }
    await expect(page.getByRole('heading',{name:count+' / 5 Punkte'})).toBeVisible();
    if(turn<2)await page.getByRole('button',{name:/Nächste Runde/}).click();
  }
  await page.getByRole('button',{name:'Endstand anzeigen'}).click();
  await expect(page.getByText('9 / 15 Punkte')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Rangliste'})).toHaveCount(0);
  const scores={Epoche:3,Komponist:2,Stückart:2,Stück:1,Kompositionsjahr:1};
  for(const [name,score] of Object.entries(scores)){
    const meter=page.getByRole('meter',{name,exact:true});
    await expect(meter).toHaveAttribute('aria-valuetext',score+' von 3');
    await expect(meter).toContainText(score+' / 3');
  }
  await page.getByRole('button',{name:'Neues Spiel'}).click();
  await expect(page.getByRole('heading',{name:'Wie spielt ihr?'})).toBeVisible();
});

test.describe('duel on one phone',()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:375,height:812}});

  test('mirrors the choices and counts only the first correct tap per question',async({page})=>{
    const currentWork=await mockPlayer(page);
    await page.getByRole('button',{name:/Spielen/}).first().tap();
    const pieces=page.getByLabel('Stücke pro Spiel');
    const count=await pieces.inputValue();
    await page.getByRole('button',{name:'Duell'}).tap();
    await expect(page.getByRole('textbox')).toHaveCount(2);
    await expect(pieces).toHaveValue(count);
    await pieces.selectOption('1');
    await page.getByRole('button',{name:'Quiz starten'}).tap();
    await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
    const bottom=page.getByRole('region',{name:'Spieler 1'});
    const top=page.getByRole('region',{name:'Spieler 2'});
    await expect(top).toHaveCSS('transform','matrix(-1, 0, 0, -1, 0, 0)');
    const work=currentWork();
    for(const [i,value] of [work.era,work.composer,work.pieceType,work.piece,work.year].entries()){
      if(i===3)await page.setViewportSize({width:320,height:568});
      if(i===4)await page.setViewportSize({width:667,height:375});
      const options=bottom.locator('.answer-grid button');
      await expect(options).toHaveCount(4);
      expect(await top.locator('.answer-grid button').allInnerTexts()).toEqual(await options.allInnerTexts());
      expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      expect(await options.locator('b').evaluateAll(labels=>labels.filter(label=>{
        if(label.scrollHeight<=label.clientHeight)return false;
        const original=label.scrollTop;
        label.scrollTop=label.scrollHeight;
        const scrollable=getComputedStyle(label).overflowY==='auto'&&label.scrollTop>0;
        label.scrollTop=original;
        return !scrollable;
      }).map(label=>label.textContent))).toEqual([]);
      const correct={name:String(value),exact:true};
      if(i===0){
        await top.getByRole('button',correct).dispatchEvent('pointerdown',{pointerType:'touch',pointerId:1});
        await bottom.getByRole('button',correct).dispatchEvent('pointerdown',{pointerType:'touch',pointerId:2});
        await expect(top.locator('strong')).toHaveText('1');
        await expect(bottom.locator('strong')).toHaveText('0');
      }else if(i===1||i===2){
        await options.filter({hasNotText:String(value)}).first().tap();
        await expect(bottom.locator('.answer-grid button:enabled')).toHaveCount(0);
        await expect(top.locator('.answer-grid button:enabled')).toHaveCount(4);
        await expect(page.locator('.answer-grid .correct')).toHaveCount(0);
        if(i===1)await top.getByRole('button',correct).tap();
        else{
          await top.locator('.answer-grid button').filter({hasNotText:String(value)}).first().tap();
          await expect(bottom.getByText('Kein Punkt')).toBeVisible();
        }
      }else await bottom.getByRole('button',correct).tap();
      await expect(page.locator('.answer-grid button:disabled')).toHaveCount(8);
      await expect(page.locator('.answer-grid .correct')).toHaveCount(2);
      await (i%2===0?top:bottom).getByRole('button',{name:i===4?'Runde auswerten':'Nächste Frage'}).tap();
    }
    await expect(page.locator('.duel-score')).toContainText('2 : 2');
    await expect(page.locator('.quiz-review')).toContainText('Kein Punkt');
    await page.getByRole('button',{name:'Endstand anzeigen'}).tap();
    await expect(page.getByText('Gleichstand!')).toBeVisible();
    await expect(page.getByRole('button',{name:/Spieler 2/})).toContainText('2 / 5');
    await page.getByRole('button',{name:'Nochmal spielen'}).tap();
    await expect(page.locator('.duel-player strong')).toHaveText(['0','0']);
    await expect(page.locator('.answer-grid button:enabled')).toHaveCount(8);
    await page.getByRole('button',{name:'Beenden'}).tap();
    await expect(page.getByRole('heading',{name:'Wie spielt ihr?'})).toBeVisible();
  });
});

test('imports by ISRC, restores edits after reload and separates Spotify accounts',async({page})=>{
  await mockPlayer(page);
  const id=randomBytes(11).toString('hex');
  await page.setViewportSize({width:375,height:812});
  const sent:string[]=[];
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve});
  await page.route('https://metadata.test/lookup',async route=>{
    const request=route.request();
    expect(request.method()).toBe('POST');
    expect(request.headers().authorization).toBeUndefined();
    sent.push(request.postData()!);
    await pending;
    await route.fulfill({headers:{'access-control-allow-origin':new URL(origin).origin},
      json:{reason:'Ambiguous date',details:{piece:'Mars',composer:'Gustav Holst'}}});
  });
  const localCalls:string[]=[];
  page.on('request',req=>{if(req.url().includes('/api/playlists'))localCalls.push(req.url())});
  await page.route('https://api.spotify.com/v1/me/playlists**',route=>route.fulfill({json:{
    items:[{id,name:'Eigene Testliste',owner:{id:'host'},items:{total:1}}],next:null
  }}));
  await page.route('https://api.spotify.com/v1/playlists/**',route=>route.fulfill({
    json:route.request().url().includes('/items')?{items:[{item:{
      id:'testTrack',type:'track',name:'Mars',artists:[{name:'Orchester'}],album:{release_date:'2018'},
      external_ids:{isrc:'DEA550105306'}
    }}],next:null}:{name:'Testliste'}
  }));
  await page.getByRole('button',{name:/Playlist importieren/}).click();
  await expect(page.getByRole('button',{name:/Eigene Testliste/})).toBeVisible();
  await page.getByLabel('Spotify-Link').fill('https://open.spotify.com/playlist/'+id+'?si=test');
  await page.getByRole('button',{name:'Playlist laden'}).click();
  await expect(page.getByText('Deine Playlist wird nur auf diesem Gerät gespeichert.')).toBeVisible();
  await page.getByRole('button',{name:'Playlist vorbereiten'}).click();
  await expect(page.getByRole('progressbar')).toBeVisible();
  release();
  await expect(page.getByText('0 spielbar')).toBeVisible();
  expect(sent).toEqual(['DEA550105306']);
  await expect(page.getByLabel('Kompositionsjahr für Mars')).toHaveValue('');
  await page.getByLabel('Kompositionsjahr für Mars').fill('1914');
  await page.locator('summary').filter({hasText:'Werkdaten bearbeiten'}).click();
  await expect(page.getByLabel('Komponist',{exact:true})).toHaveValue('Gustav Holst');
  await page.getByLabel('Epoche',{exact:true}).fill('Moderne');
  await page.getByLabel('Stückart',{exact:true}).fill('Orchestersuite');
  await page.getByRole('button',{name:'Speichern und zum Spiel'}).click();
  await expect(page.locator('#quiz-list')).toHaveValue(id);
  await expect(page.getByRole('button',{name:'Quiz starten'})).toBeEnabled();
  await page.reload();
  await page.getByRole('button',{name:'Spiel starten'}).click();
  await page.getByRole('button',{name:/Spielen/}).first().click();
  await page.locator('#quiz-list').selectOption(id);
  await expect(page.getByRole('button',{name:'Quiz starten'})).toBeEnabled();
  await page.getByRole('button',{name:'Playlist importieren'}).click();
  await page.getByRole('button',{name:/Eigene Testliste/}).click();
  await page.getByRole('button',{name:'Playlist vorbereiten'}).click();
  await expect(page.getByLabel('Kompositionsjahr für Mars')).toHaveValue('1914');
  await expect(page.getByText('Gustav Holst · Moderne · Orchestersuite')).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(localCalls).toEqual([]);
  await page.route('https://api.spotify.com/v1/me',route=>route.fulfill({json:{id:'another'}}));
  await page.reload();
  await page.getByRole('button',{name:'Spiel starten'}).click();
  await page.getByRole('button',{name:/Spielen/}).first().click();
  await expect(page.locator('#quiz-list')).toBeVisible();
  await expect(page.locator('#quiz-list')).not.toContainText('Testliste');
});
