# Song Stuck in My Head

A small website for finding a song you can't name. You can search by a line of lyrics, describe the song (mood, era, genre, artist), or hum into the microphone. Plain HTML, CSS and JavaScript, no build step.

## Run it

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## How the search works

The song list lives in `assets/js/songs.js`: 170 songs across pop, rock, Bollywood, K-pop and other genres, each with a lyric snippet, description, tags, and labels for melody type, tempo and vocal style.

- **Lyrics search** looks for your text inside each song's lyric snippet, title or artist.
- **Description search** scores each song by how many of your words appear in its description (3 points), genre or tags (2 points), or title and artist (1 point), and sorts by score.
- **Humming** records from the microphone with the Web Audio API and MediaRecorder, but the audio itself isn't analyzed. The match is simulated: the app picks a recording length, maps it to rough labels (shorter hums lean toward simple melodies and children's songs, longer ones toward ballads and rock), and returns the top 5 songs whose labels fit. Real audio fingerprinting would be the next step.

## Files

```
index.html
assets/css/styles.css
assets/js/app.js          # Search, recording, results UI
assets/js/songs.js        # Song data
components/ui/            # responsive-hero-banner.tsx and demo.tsx, for a planned React version
```

## Planned React version

The `components/ui` folder has a TypeScript hero banner component meant for a Next.js + Tailwind + shadcn/ui rewrite. The rough setup:

```bash
npx create-next-app@latest music-hero-app --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --yes
cd music-hero-app
npx shadcn@latest init
npm install lucide-react tw-animate-css
```

```tsx
import ResponsiveHeroBanner from "@/components/ui/responsive-hero-banner";

export default function Home() {
    return (
        <ResponsiveHeroBanner
            title="Find Your Song"
            titleLine2="In Seconds"
            description="Hum, sing, or type lyrics to discover any song instantly."
            badgeText="Smart Music Recognition 2026"
        />
    );
}
```

The component takes `logoUrl`, `backgroundImageUrl`, `navLinks`, `badgeText`/`badgeLabel`, `title`/`titleLine2`, `description`, `primaryButtonText`/`primaryButtonHref`, `secondaryButtonText`/`secondaryButtonHref`, and `partners`. On mobile it stacks and uses a hamburger menu.

Still to do: move the current search into the React app, add real audio matching, and deploy.
