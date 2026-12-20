// Network calls: iTunes for 30-second previews, YouTube search as a fallback.

export async function fetchPreviewUrl(song) {
    try {
        const term = encodeURIComponent(`${song.title} ${song.artist.split(/ ft\.| &/)[0]}`);
        const res = await fetch(`https://itunes.apple.com/search?term=${term}&media=music&entity=song&limit=1`);
        const data = await res.json();
        return data.results?.[0]?.previewUrl || null;
    } catch (e) {
        return null;
    }
}

export function youtubeSearchUrl(song) {
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.title} ${song.artist}`)}`;
}
