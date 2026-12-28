import {expect, test} from '@playwright/test';

const origin = 'http://127.0.0.1:5174/';
const id = '5Qzl6GyEPtMWOky2XPmYty';
const scope = 'playlist-read-private streaming user-read-email user-read-private user-modify-playback-state';

test.beforeEach(async ({page}) => {
  await page.addInitScript(({origin, scope}) => {
    localStorage.setItem('trackback.lang', 'de');
    sessionStorage.setItem('trackback.spotify.session.v1', JSON.stringify({
      clientId: 'mock-client', redirectUri: origin, refreshToken: 'test', scope,
    }));
  }, {origin, scope});
  await page.route('https://accounts.spotify.com/api/token', route => route.fulfill({
    json: {access_token: 'access', refresh_token: 'test', expires_in: 3600, scope},
  }));
  await page.route('https://api.spotify.com/v1/me', route => route.fulfill({json: {id: 'host'}}));
  await page.goto(origin);
  await page.getByRole('button', {name: 'Spiel starten'}).click();await page.getByRole('button',{name:'Spielen',exact:false}).first().click();await page.getByText('Zeitstrahl und Demo').click();
});

test('opens the preset before the library loads and keeps it usable if the library fails', async ({page}) => {
  await page.setViewportSize({width: 375, height: 812});
  let releaseLibrary!: () => void;
  const pending = new Promise<void>(resolve => {releaseLibrary = resolve});
  let libraryRequests = 0;
  await page.route('https://api.spotify.com/v1/me/playlists**', async route => {
    libraryRequests++;
    await pending;
    await route.fulfill({status: 503});
  });
  let requests = 0;
  await page.route('https://api.spotify.com/v1/playlists/**', route => {
    requests++;
    expect(new URL(route.request().url()).pathname).toBe(`/v1/playlists/${id}/items`);
    return route.fulfill({json: {
      items: ['One', 'Two', 'Three'].map((name, i) => ({item: {
        type: 'track', id: 'recording' + i, name, artists: [{name: 'Artist'}], album: {release_date: '2017'},
      }})), next: null,
    }});
  });
  await page.getByRole('button', {name: 'Spotify-Playlist wählen'}).click();
  await expect(page.getByText('Bibliothek wird geladen …')).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole('region', {name: 'Im Spiel hinterlegt'}).getByRole('button', {name: 'ClassicEar 1.0'}).click();
  await expect(page.getByText('3 spielbar')).toBeVisible();
  expect(requests).toBe(1);
  releaseLibrary();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('link', {name: 'Open in Spotify'})).toHaveAttribute('href', `https://open.spotify.com/playlist/${id}`);
  await page.getByRole('button', {name: 'Kompositionsjahr'}).click();
  await expect(page.getByLabel('Kompositionsjahr für One')).toBeVisible();
  await page.getByRole('button', {name: 'Andere Playlist wählen'}).click();
  await expect(page.getByRole('alert')).toContainText('Bibliothek konnte nicht geladen werden');
  expect(libraryRequests).toBe(1);
  await page.getByRole('button', {name: 'ClassicEar 1.0'}).click();
  await expect(page.getByText('3 spielbar')).toBeVisible();
  expect(requests).toBe(2);
});

test('prepares the timeline by track ID without browser lookups or a CSV upload', async ({page}) => {
  const external:string[]=[];
  await page.route(/https:\/\/(musicbrainz\.org|query\.wikidata\.org)\//,route=>{
    external.push(route.request().url());
    return route.abort();
  });
  await page.route('https://api.spotify.com/v1/me/playlists**',route=>route.fulfill({json:{items:[],next:null}}));
  await page.route('https://api.spotify.com/v1/playlists/**',route=>route.fulfill({json:{
    items:[['new','New work'],['20ZYjuXxzdfpCnYf6MXPjO','Tanz'],['0f8CP1qp31CMruelob5bEM','Romanze']]
      .map(([trackId,name])=>({item:{id:trackId,name,type:'track',artists:[{name:'Orchestra'}],album:{release_date:'2018'}}})),
    next:null
  }}));
  await page.getByRole('button',{name:'Spotify-Playlist wählen'}).click();
  await page.getByRole('button',{name:/ClassicEar 1.0/}).click();
  await expect(page.getByRole('button',{name:'Kompositionsjahr'})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByLabel('Kompositionsjahr für Tanz')).toHaveValue('1886');
  await expect(page.getByLabel('Kompositionsjahr für Romanze')).toHaveValue('1835');
  await expect(page.getByLabel('Kompositionsjahr für New work')).toHaveValue('');
  const work=page.locator('.work-row').filter({has:page.getByLabel('Kompositionsjahr für Tanz')});
  await expect(work).toContainText('Antonín Dvořák · Romantik · Orchestertanz');
  await work.getByText('Werkdaten bearbeiten').click();
  await expect(work.getByLabel('Stück',{exact:true})).toHaveValue(/Slawische Tänze/);
  await expect(work.getByLabel('Komponist')).toHaveValue('Antonín Dvořák');
  await expect(work.getByLabel('Stückart')).toHaveValue('Orchestertanz');
  await work.getByLabel('Epoche').fill('Spätromantik');
  await expect(work).toContainText('Antonín Dvořák · Spätromantik · Orchestertanz');
  await expect(page.getByText('2 spielbar')).toBeVisible();
  expect(external).toEqual([]);
});

test('searches both groups and keeps the library usable if Spotify denies the preset', async ({page}) => {
  await page.route('https://api.spotify.com/v1/me/playlists**', route => route.fulfill({json: {
    items: [
      {id, name: 'ClassicEar 1.0', owner: {id: 'host'}, items: {total: 12}},
      {id: 'other', name: 'Disco', owner: {id: 'host'}, items: {total: 15}},
    ], next: null,
  }}));
  await page.route('https://api.spotify.com/v1/playlists/**', route => route.fulfill({status: 403}));
  await page.getByRole('button', {name: 'Spotify-Playlist wählen'}).click();
  const preset = page.getByRole('button', {name: /ClassicEar 1.0/});
  const other = page.getByRole('button', {name: /Disco/});
  await expect(other).toBeVisible();
  await expect(preset).toHaveCount(1);
  await expect(preset).toContainText('12 Titel');
  const search = page.getByLabel('Playlists durchsuchen');
  await search.fill('disco');
  await expect(preset).toHaveCount(0);
  await expect(other).toBeVisible();
  await search.fill('CLASSICEAR');
  await expect(other).toHaveCount(0);
  await preset.click();
  await expect(page.getByRole('alert')).toContainText('Spotify verweigert den Zugriff');
  await page.getByRole('button', {name: 'Andere Playlist wählen'}).click();
  await search.clear();
  await expect(other).toBeVisible();
});
