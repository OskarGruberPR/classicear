import { defineConfig } from 'vite';
import {playlistPlugin} from './scripts/playlist-server.ts';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({base:process.env.VITE_APP_BASE_PATH || '/',plugins:[react(),playlistPlugin(),VitePWA({registerType:'autoUpdate',includeAssets:['icon.svg','demo/suite.wav'],manifest:{name:'ClassicEar — The Classical Music Quiz',short_name:'ClassicEar',description:'A shared-screen classical music quiz',theme_color:'#101114',background_color:'#101114',display:'standalone',icons:[{src:'icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},{src:'icon-512.png',sizes:'512x512',type:'image/png',purpose:'any maskable'}]},workbox:{maximumFileSizeToCacheInBytes: 15000000,globPatterns:['**/*.{js,css,html,svg,png,wav}'],navigateFallback:'index.html',runtimeCaching:[]}})]});
