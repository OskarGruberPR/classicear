import type { Track } from '../game/engine';
import demo from '../../assets/demo.json';

export const demoTracks:Track[]=demo.map(track=>({...track,source:'demo'}));
