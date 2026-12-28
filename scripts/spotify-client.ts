import {SpotifyApi} from '../src/providers/spotify/api.ts';

export async function spotify(env:Record<string,string|undefined>=process.env) {
  const client = env.SPOTIFY_CLIENT_ID || env.VITE_SPOTIFY_CLIENT_ID;
  const secret = env.SPOTIFY_CLIENT_SECRET;
  if (!client || !secret) throw Error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET for the preparation job.');
  const credentials = Buffer.from(`${client}:${secret}`).toString('base64');
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method:'POST', headers:{Authorization:`Basic ${credentials}`},
    body:new URLSearchParams({grant_type:'client_credentials'}),
    redirect:'error', signal:AbortSignal.timeout(20000)
  });
  if (!response.ok) throw Error(`Spotify authentication failed (${response.status})`);
  const token = (await response.json()).access_token;
  if (typeof token !== 'string' || !token) throw Error('Missing Spotify token');
  return new SpotifyApi(path => fetch('https://api.spotify.com' + path, {
    headers:{Authorization:`Bearer ${token}`}, redirect:'error', signal:AbortSignal.timeout(20000)
  }));
}
