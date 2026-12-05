// Song Stuck in My Head: search a small song list by lyric, by description,
// or by singing a line out loud (the browser turns speech into words, then we
// run the same lyric search on them).

// The source list has repeats; keep the first copy of each song.
const songs = (() => {
    const seen = new Set();
    return songsDatabase.filter(song => {
        const key = `${song.title}|${song.artist}`.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
})();

const SAVED_KEY = 'ssimh-saved';

// Lowercase, drop punctuation, and treat "believin'" and "believing" as the same word.
function words(text) {
    return text
        .toLowerCase()
        .replace(/[’']/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .map(w => w.replace(/ing$/, 'in'));
}

function escapeHTML(text) {
    return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

class SongSearchApp {
    constructor() {
        this.$ = id => document.getElementById(id);
        this.lyricsInput = this.$('lyrics-input');
        this.descriptionInput = this.$('description-input');
        this.resultsSection = this.$('results-section');
        this.resultsTitle = this.resultsSection.querySelector('h2');
        this.resultsContainer = this.$('results-container');
        this.singStatus = this.$('sing-status');
        this.singText = this.$('sing-text');
        this.startBtn = this.$('start-recording-btn');
        this.stopBtn = this.$('stop-recording-btn');

        this.audio = new Audio();
        this.playingId = null;
        this.previewCache = new Map();
        this.saved = new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'));

        const count = this.$('song-count');
        if (count) count.textContent = songs.length;

        this.bindSearch(this.lyricsInput, this.$('lyrics-search-btn'), () => this.searchLyrics(this.lyricsInput.value));
        this.bindSearch(this.descriptionInput, this.$('description-search-btn'), () => this.searchDescription(this.descriptionInput.value));
        this.setupSinging();

        // One listener for every Play / Save / Share button in the results.
        this.resultsContainer.addEventListener('click', event => {
            const btn = event.target.closest('button[data-action]');
            if (!btn) return;
            const song = songs.find(s => s.id === Number(btn.dataset.id));
            if (song) this[btn.dataset.action](song, btn);
        });

        this.audio.addEventListener('ended', () => this.setPlaying(null));
    }

    bindSearch(input, button, run) {
        button.addEventListener('click', run);
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                run();
            }
        });
    }

    // ---------- searching ----------

    searchLyrics(raw) {
        const query = words(raw);
        if (!query.length) return this.lyricsInput.focus();

        const results = songs
            .map(song => {
                const haystack = new Set(words(`${song.title} ${song.lyrics} ${song.artist}`));
                const hits = query.filter(w => haystack.has(w)).length;
                const inTitle = words(song.title).join(' ').includes(query.join(' '));
                return { song, score: hits / query.length + (inTitle ? 1 : 0) };
            })
            .filter(r => r.score >= 0.6)
            .sort((a, b) => b.score - a.score)
            .map(r => r.song);

        this.show(results, `“${raw.trim()}”`);
    }

    searchDescription(raw) {
        const query = words(raw).filter(w => w.length > 2);
        if (!query.length) return this.descriptionInput.focus();

        const results = songs
            .map(song => {
                const fields = [
                    [song.description, 3],
                    [song.tags.join(' '), 2],
                    [song.genre, 2],
                    [String(song.year), 2],
                    [`${song.title} ${song.artist}`, 1],
                ].map(([text, weight]) => [new Set(words(text)), weight]);
                const decade = `${String(song.year).slice(2, 3)}0s`;
                let score = 0;
                for (const w of query) {
                    for (const [set, weight] of fields) if (set.has(w)) score += weight;
                    if (w === decade || w === `${String(song.year).slice(0, 3)}0s`) score += 2;
                }
                return { song, score };
            })
            .filter(r => r.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 9)
            .map(r => r.song);

        this.show(results, `“${raw.trim()}”`);
    }

    show(results, label) {
        this.resultsContainer.innerHTML = '';
        this.resultsSection.classList.remove('hidden');

        if (!results.length) {
            this.resultsTitle.textContent = `nothing for ${label}`;
            this.resultsContainer.innerHTML = `
                <div class="song-result empty-result">
                    <p>No song in the list matches that. Try a different line, or describe it instead (like “sad 2010s pop”).</p>
                </div>`;
        } else {
            this.resultsTitle.textContent = `${results.length} ${results.length === 1 ? 'match' : 'matches'} for ${label}`;
            this.resultsContainer.innerHTML = results.map(song => this.card(song)).join('');
        }

        this.resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    card(song) {
        const firstLine = song.lyrics.split('.')[0];
        const saved = this.saved.has(song.id);
        return `
            <div class="song-result">
                <h3 class="song-title">${escapeHTML(song.title)}</h3>
                <p class="song-artist">by ${escapeHTML(song.artist)}</p>
                <div class="song-info">
                    <span class="song-tag">${song.year}</span>
                    <span class="song-tag">${escapeHTML(song.genre)}</span>
                    <span class="song-tag">${escapeHTML(song.album)}</span>
                </div>
                <div class="song-lyrics">“${escapeHTML(firstLine)}…”</div>
                <div class="song-description"><small>${escapeHTML(song.description)}</small></div>
                <div class="song-actions">
                    <button class="action-btn play-btn${this.playingId === song.id ? ' is-playing' : ''}" data-action="play" data-id="${song.id}">${this.playingId === song.id ? 'Pause' : 'Play'}</button>
                    <button class="action-btn${saved ? ' is-saved' : ''}" data-action="save" data-id="${song.id}">${saved ? 'Saved' : 'Save'}</button>
                    <button class="action-btn" data-action="share" data-id="${song.id}">Share</button>
                </div>
            </div>`;
    }

    // ---------- singing ----------

    setupSinging() {
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Recognition) {
            this.startBtn.disabled = true;
            this.setSingStatus('This browser can’t turn singing into words. Try Chrome or Safari, or type the line instead.');
            return;
        }

        this.recognition = new Recognition();
        this.recognition.lang = 'en-US';
        this.recognition.interimResults = true;
        this.recognition.continuous = true;

        this.recognition.onresult = event => {
            this.heard = Array.from(event.results).map(r => r[0].transcript).join(' ').trim();
            if (this.heard) this.setSingStatus(`hearing “${this.heard}”`, 'listening');
        };
        this.recognition.onerror = event => {
            this.errored = true;
            const msg = event.error === 'not-allowed' || event.error === 'service-not-allowed'
                ? 'Microphone is blocked. Allow it from the icon in the address bar, then try again.'
                : event.error === 'no-speech'
                    ? 'Didn’t catch anything. Sing or say a line a little louder.'
                    : 'Something went wrong listening. Try again.';
            this.setSingStatus(msg);
            this.resetSingButtons();
        };
        this.recognition.onend = () => {
            this.resetSingButtons();
            if (this.errored) return;
            if (this.heard) {
                this.setSingStatus(`heard “${this.heard}”. Sing another line any time.`);
                this.searchLyrics(this.heard);
            } else {
                this.setSingStatus('Didn’t catch any words. Humming has no words to match, so sing or say a line.');
            }
        };

        this.startBtn.addEventListener('click', () => {
            this.heard = '';
            this.errored = false;
            this.startBtn.disabled = true;
            this.stopBtn.disabled = false;
            this.setSingStatus('listening… sing or say a line', 'listening');
            try { this.recognition.start(); } catch (e) { /* already running */ }
        });
        this.stopBtn.addEventListener('click', () => {
            this.stopBtn.disabled = true;
            this.recognition.stop();
        });
    }

    setSingStatus(text, state = '') {
        this.singText.textContent = text;
        this.singStatus.classList.toggle('is-listening', state === 'listening');
    }

    resetSingButtons() {
        this.startBtn.disabled = false;
        this.stopBtn.disabled = true;
    }

    // ---------- song actions ----------

    async play(song, btn) {
        if (this.playingId === song.id) {
            this.audio.pause();
            return this.setPlaying(null);
        }

        btn.textContent = 'Loading…';
        let url = this.previewCache.get(song.id);
        if (url === undefined) {
            try {
                const term = encodeURIComponent(`${song.title} ${song.artist.split(/ ft\.| &/)[0]}`);
                const res = await fetch(`https://itunes.apple.com/search?term=${term}&media=music&entity=song&limit=1`);
                const data = await res.json();
                url = data.results?.[0]?.previewUrl || null;
            } catch (e) {
                url = null;
            }
            this.previewCache.set(song.id, url);
        }

        if (!url) {
            btn.textContent = 'Play';
            window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.title} ${song.artist}`)}`, '_blank', 'noopener');
            return;
        }

        this.audio.src = url;
        this.audio.play();
        this.setPlaying(song.id);
    }

    setPlaying(id) {
        this.playingId = id;
        this.resultsContainer.querySelectorAll('.play-btn').forEach(b => {
            const on = Number(b.dataset.id) === id;
            b.textContent = on ? 'Pause' : 'Play';
            b.classList.toggle('is-playing', on);
        });
    }

    save(song, btn) {
        if (this.saved.has(song.id)) this.saved.delete(song.id);
        else this.saved.add(song.id);
        localStorage.setItem(SAVED_KEY, JSON.stringify([...this.saved]));
        const on = this.saved.has(song.id);
        btn.textContent = on ? 'Saved' : 'Save';
        btn.classList.toggle('is-saved', on);
    }

    async share(song, btn) {
        const text = `${song.title} by ${song.artist}`;
        try {
            if (navigator.share) await navigator.share({ title: text, text, url: location.href });
            else {
                await navigator.clipboard.writeText(`${text} (${location.href})`);
                btn.textContent = 'Copied';
                setTimeout(() => (btn.textContent = 'Share'), 1500);
            }
        } catch (e) { /* share sheet closed */ }
    }
}

let app;
document.addEventListener('DOMContentLoaded', () => {
    app = new SongSearchApp();
});
