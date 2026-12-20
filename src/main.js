import { songsDatabase } from './songs.js';
import { dedupe } from './search.js';
import { SongSearchApp } from './ui.js';

// Module scripts are deferred, so the DOM is ready here.
new SongSearchApp(dedupe(songsDatabase));
