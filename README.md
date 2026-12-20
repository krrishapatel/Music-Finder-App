# Song Stuck in My Head

A small website for finding a song you can't name. You can search by a line of lyrics, describe the song (mood, era, genre, artist), or sing a line into the microphone. Plain HTML, CSS and JavaScript modules, no build step. Because it uses ES modules, open it through a local server rather than as a file.

## Run it

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Tests

The search logic in `src/search.js` has no DOM code, so it runs under Node's built-in test runner (Node 18+, no dependencies):

```bash
npm test
```

## How the search works

The song list lives in `src/songs.js`: 96 songs across pop, rock, Bollywood, K-pop and other genres, each with a lyric snippet, description, tags, and labels for melody type, tempo and vocal style.

- **Lyrics search** scores each song by the share of your words found in its lyric snippet, title or artist, with a bonus when your words are in the title. Misspelled words still count, at 0.8 of an exact hit, if they are within one typo (words of 5 to 7 letters) or two (8 or more) and start with the same letter. Words of 4 letters or fewer must be exact, so "want" doesn't match "cant".
- **Description search** scores each song by how many of your words appear in its description (3 points), genre or tags (2 points), or title and artist (1 point), and sorts by score.
- **Singing** uses the browser's speech recognition (Chrome and Safari) to turn a sung or spoken line into words, then runs the same lyric search on them.
- **Play** fetches a 30-second preview from the iTunes Search API and plays it in the page. Save keeps songs in local storage.

## Files

```
index.html
assets/css/styles.css
src/main.js               # Entry point, loaded as an ES module
src/search.js             # Lyric and description search (pure functions)
src/ui.js                 # Inputs, singing, result cards
src/api.js                # iTunes preview and YouTube fallback
src/songs.js              # Song data
test/                     # node --test suites for the search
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
