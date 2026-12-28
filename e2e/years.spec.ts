import {test, expect} from '@playwright/test';

test('keeps composition years separate on the timeline, reveal, reload and rematch', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Start playing'}).click();await page.getByRole('button',{name:'Play quiz'}).click();
  await page.getByRole('button',{name:/Your own music/}).click();
  const csv = 'title,artist,release_year,composition_year,filename,piece,composer,era,piece_type\nMars,Orchestra,2018,1914,a.wav,The Planets I,Gustav Holst,Moderne,Orchestersuite\nVenus,Orchestra,2020,,b.wav,The Planets II,Gustav Holst,Moderne,Orchestersuite\nUnknown,Other,2000,,c.wav,,,,';
  await page.locator('input[type=file]').first().setInputFiles({name:'works.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  await page.getByRole('button',{name:'Composition year'}).click();
  await expect(page.getByText('1 playable')).toBeVisible();
  await page.getByLabel('Composition year for Venus').fill('1914');
  await page.getByRole('button',{name:'Release year'}).click();
  await expect(page.getByLabel('Release year for Venus')).toHaveValue('2020');
  await page.getByRole('button',{name:'Composition year'}).click();
  await expect(page.getByText('2 playable')).toBeVisible();
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByRole('button',{name:'Remove player 2'}).click();
  await page.getByLabel('Difficulty').selectOption('expert');
  await page.getByRole('button',{name:'Start game'}).click();
  await expect(page.locator('.track-card strong')).toHaveText('1914');
  await page.reload();
  await page.getByRole('button',{name:'Continue game'}).click();
  await expect(page.locator('.mystery-info')).not.toContainText('Gustav Holst');
  await expect(page.locator('.work-facts')).toHaveCount(0);
  await page.getByLabel('Composition year').fill('1914');
  await page.getByRole('button',{name:'Insert at position 1'}).click();
  await page.getByRole('button',{name:'Lock in answer'}).click();
  await expect(page.getByText('Nailed it!')).toBeVisible();
  await expect(page.locator('.mystery-info h2')).toHaveText(/The Planets II?/);
  await expect(page.locator('.work-facts dt')).toHaveText(['Composer','Composition year','Period','Work type']);
  await expect(page.locator('.work-facts dd')).toHaveText(['Gustav Holst','1914','Modern','Orchestral suite']);
  await expect(page.locator('.recording-credit')).toContainText(/Orchestra · Release year (2018|2020)/);
  await page.getByRole('button',{name:'Next turn'}).click();
  await page.getByRole('button',{name:'Play again'}).click();
  await expect(page.locator('.track-card strong')).toHaveText('1914');
});

test('Spotify review links a recording by ISRC and applies only matching composition years', async ({page}) => {
  const scope='playlist-read-private streaming user-read-email user-read-private user-modify-playback-state';
  await page.addInitScript(scope => {
    sessionStorage.setItem('trackback.spotify.session.v1', JSON.stringify({
      clientId:'mock-client',redirectUri:'http://127.0.0.1:5174/',refreshToken:'test',scope
    }));
    localStorage.setItem('trackback.lang','de');
  },scope);
  const title='The Planets, Op. 32: I. Mars, the Bringer of War';
  const lookups:string[]=[];
  await page.route('https://musicbrainz.org/**', route => {
    lookups.push(route.request().url());
    return route.abort();
  });
  await page.route('https://accounts.spotify.com/api/token',route=>route.fulfill({
    json:{access_token:'access',refresh_token:'test',expires_in:3600,scope}
  }));
  await page.route('https://api.spotify.com/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/v1/me')return route.fulfill({json:{id:'host',display_name:'Test Host'}});
    if(path==='/v1/me/playlists')return route.fulfill({json:{
      items:[{id:'p1',name:'Planeten',owner:{id:'host'},items:{total:3}}],next:null
    }});
    return route.fulfill({json:{
      items:[title,'Venus','Saturn'].map((name,i)=>({item:{
        type:'track',id:'t'+i,name,artists:[{name:'Gustav Holst'},{name:'Orchestra'}],
        album:{release_date:'2018'},external_ids:i===0?{isrc:'DEA550105306'}:{}
      }})),next:null
    }});
  });
  await page.goto('http://127.0.0.1:5174/');
  await page.getByRole('button',{name:'Spiel starten'}).click();await page.getByRole('button',{name:'Spielen',exact:false}).first().click();await page.getByText('Zeitstrahl und Demo').click();
  await page.getByRole('button',{name:/Spotify-Playlist/}).click();
  await page.getByRole('button',{name:/Planeten/}).click();
  await page.getByRole('button',{name:'Kompositionsjahr'}).click();
  await expect(page.getByRole('link',{name:/MusicBrainz/})).toHaveAttribute('href','https://musicbrainz.org/isrc/DEA550105306');
  await expect(page.getByText('0 spielbar')).toBeVisible();
  await page.getByText('Kompositionsjahre importieren').click();
  await page.getByLabel('Jahresdatei').setInputFiles({
    name:'years.csv',mimeType:'text/csv',buffer:Buffer.from(`title,artist,composition_year\n"${title}",Gustav Holst,1914`)
  });
  await expect(page.getByLabel(/Kompositionsjahr für .*Mars/)).toHaveValue('1914');
  await page.getByLabel('Kompositionsjahr für Venus').fill('1914');
  await expect(page.getByText('2 spielbar')).toBeVisible();
  await expect(page.getByRole('button',{name:'Mit dieser Playlist weiterspielen'})).toBeEnabled();
  await page.getByRole('button',{name:'Erscheinungsjahr'}).click();
  await expect(page.getByLabel(/Erscheinungsjahr für .*Mars/)).toHaveValue('2018');
  expect(lookups).toEqual([]);
  expect(await page.evaluate(()=>localStorage.getItem('trackback.local.v1'))).toBeNull();
});
