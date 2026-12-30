// The two slow loops of src/melody.js, four numbers at a time. Same method, same results.
//   zig cc -target wasm32-freestanding -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--strip-all -o src/search.wasm tools/search.c
#include <wasm_simd128.h>
#define EXPORT(name) __attribute__((export_name(name)))
#define LONG 2048
#define MOST 512
#define SHORTLIST 100
#define FAR_AWAY 1e6f
static const float SKIP = 1.2f, SPLIT = 0.35f, WORST = 3, RHYTHM = 0.6f, FAR_OFF = 2.5f;
static const double FRAME = 0.1;

extern unsigned char __heap_base;
EXPORT("heap") unsigned char *heap(void) { return &__heap_base; }

// Filled in by the page: the hum's notes, its pitch line, seconds for each gap code, the speeds.
static float humPitch[MOST], humGap[MOST], line[256 + 8];
static double seconds[256], speeds[17];
static int topSong[SHORTLIST + 1];
static float topCost[SHORTLIST + 1];
static double topLine[SHORTLIST + 1];
EXPORT("humPitch") float *a1(void) { return humPitch; }
EXPORT("humGap") float *a2(void) { return humGap; }
EXPORT("line") float *a3(void) { return line; }
EXPORT("seconds") double *a4(void) { return seconds; }
EXPORT("speeds") double *a5(void) { return speeds; }
EXPORT("topSong") int *a6(void) { return topSong; }
EXPORT("topCost") float *a7(void) { return topCost; }
EXPORT("topLine") double *a8(void) { return topLine; }

static float step1[LONG + 8], step2[LONG + 8], turn1[LONG + 8], jump[LONG + 8], outside[LONG + 8];
static float rows[3][LONG + 16];
static float P[LONG + 8], G[LONG + 8];

static inline float lowest(v128_t v) {
    v = wasm_f32x4_pmin(v, wasm_i32x4_shuffle(v, v, 2, 3, 0, 1));
    v = wasm_f32x4_pmin(v, wasm_i32x4_shuffle(v, v, 1, 0, 3, 2));
    return wasm_f32x4_extract_lane(v, 0);
}
static inline v128_t apart(v128_t a, v128_t b, v128_t most) { return wasm_f32x4_pmin(wasm_f32x4_abs(wasm_f32x4_sub(a, b)), most); }
static inline float absf(float x) { return x < 0 ? -x : x; }

static float distance(int Q, const unsigned char *song, int N, double stop) {
    // Rows start 8 in, so reaching back past the first note finds a cost nothing would pick.
    float *now = rows[0] + 8, *before = rows[1] + 8, *next = rows[2] + 8;
    const int W = (N + 3) & ~3;
    for (int i = 0; i < N; i++) { P[i] = song[i * 2]; G[i] = song[i * 2 + 1] / 20.0f; }
    for (int i = -8; i < W; i++) { now[i] = i < 0 ? FAR_AWAY : 0; before[i] = FAR_AWAY; next[i] = FAR_AWAY; }
    for (int j = 0; j < W; j++) {
        const int in = j < N;
        step1[j] = in && j > 0 ? P[j] - P[j - 1] : 0;
        turn1[j] = in && j > 0 ? G[j] - G[j - 1] : 0;
        step2[j] = in && j > 1 ? P[j] - P[j - 2] : 0;
        jump[j] = in && j > 1 && (P[j - 1] == P[j - 2] || step1[j] == 0) ? SPLIT : SKIP;
        outside[j] = in ? 0 : FAR_AWAY;
    }
    const v128_t worst = wasm_f32x4_splat(WORST), skip = wasm_f32x4_splat(SKIP), slow = wasm_f32x4_splat(1.5f);
    for (int i = 1; i < Q; i++) {
        const float move = humPitch[i] - humPitch[i - 1], two = i > 1 ? humPitch[i] - humPitch[i - 2] : 0, turn = humGap[i] - humGap[i - 1];
        const float far = absf(move) < WORST ? absf(move) : WORST;
        const v128_t held = wasm_f32x4_splat((absf(move) < 0.6f ? SPLIT : SKIP) + far * 0.5f);
        const v128_t vm = wasm_f32x4_splat(move), vt = wasm_f32x4_splat(two), vr = wasm_f32x4_splat(turn), rhythm = wasm_f32x4_splat(i == Q - 1 ? 0 : RHYTHM);
        v128_t low = wasm_f32x4_splat(FAR_AWAY);
        for (int j = 0; j < W; j += 4) {
            const v128_t s1 = wasm_v128_load(step1 + j);
            v128_t best = wasm_f32x4_add(wasm_v128_load(now + j), held);
            v128_t c = wasm_f32x4_add(wasm_f32x4_add(wasm_v128_load(now + j - 1), apart(vm, s1, worst)), wasm_f32x4_mul(rhythm, apart(vr, wasm_v128_load(turn1 + j), slow)));
            best = wasm_f32x4_pmin(best, c);
            c = wasm_f32x4_add(wasm_f32x4_add(wasm_v128_load(now + j - 2), apart(vm, wasm_v128_load(step2 + j), worst)), wasm_v128_load(jump + j));
            best = wasm_f32x4_pmin(best, c);
            c = wasm_f32x4_add(wasm_f32x4_add(wasm_v128_load(before + j - 1), apart(vt, s1, worst)), skip);
            best = wasm_f32x4_pmin(best, c);
            wasm_v128_store(next + j, best);
            low = wasm_f32x4_pmin(low, wasm_f32x4_add(best, wasm_v128_load(outside + j)));
        }
        float *old = before; before = now; now = next; next = old;
        if (lowest(low) > stop * (Q - 1)) return __builtin_inff();
    }
    float best = FAR_AWAY;
    for (int j = 0; j < N; j++) if (now[j] < best) best = now[j];
    return best / (Q - 1);
}

static double overlay(int n, const unsigned char *song, int N) {
    static float times[LONG + 1], diff[256 + 8];
    for (int i = 0; i < N; i++) { P[i] = song[i * 2]; times[i + 1] = times[i] + seconds[song[i * 2 + 1]]; }
    const v128_t far = wasm_f32x4_splat(FAR_OFF);
    const int W = n & ~3;
    double best = FAR_OFF;
    for (int a = 0; a < N; a++) for (int s = 0; s < 17; s++) {
        const double speed = speeds[s];
        if (times[a] + n * FRAME * speed * 0.8 > times[N]) break;
        // Each note covers a run of frames, so fill in whole runs at once.
        const double pace = FRAME * speed;
        for (int i = 0, k = a; i < n; k++) {
            int end = n;
            if (k + 1 < N) {
                const double edge = times[k + 1];
                const double guess = (edge - times[a]) / pace;
                end = guess < i ? i : guess > n ? n : (int)guess;
                while (end > i && edge <= times[a] + (end - 1) * FRAME * speed) end--;
                while (end < n && edge > times[a] + end * FRAME * speed) end++;
            }
            const v128_t note = wasm_f32x4_splat(P[k]);
            for (int j = i; j < end; j += 4) wasm_v128_store(diff + j, wasm_f32x4_sub(wasm_v128_load(line + j), note));
            i = end;
        }
        v128_t all = wasm_f32x4_splat(0);
        for (int i = 0; i < W; i += 4) all = wasm_f32x4_add(all, wasm_v128_load(diff + i));
        double key = (double)wasm_f32x4_extract_lane(all, 0) + wasm_f32x4_extract_lane(all, 1) + wasm_f32x4_extract_lane(all, 2) + wasm_f32x4_extract_lane(all, 3);
        for (int i = W; i < n; i++) key += diff[i];
        key /= n;
        for (int round = 0; round < 2; round++) {
            v128_t sum = wasm_f32x4_splat(0), count = wasm_i32x4_splat(0); const v128_t k4 = wasm_f32x4_splat((float)key);
            for (int i = 0; i < W; i += 4) { const v128_t d = wasm_f32x4_sub(wasm_v128_load(diff + i), k4), ok = wasm_f32x4_lt(wasm_f32x4_abs(d), far); sum = wasm_f32x4_add(sum, wasm_v128_and(d, ok)); count = wasm_i32x4_sub(count, ok); }
            double total = (double)wasm_f32x4_extract_lane(sum, 0) + wasm_f32x4_extract_lane(sum, 1) + wasm_f32x4_extract_lane(sum, 2) + wasm_f32x4_extract_lane(sum, 3);
            int many = wasm_i32x4_extract_lane(count, 0) + wasm_i32x4_extract_lane(count, 1) + wasm_i32x4_extract_lane(count, 2) + wasm_i32x4_extract_lane(count, 3);
            for (int i = W; i < n; i++) { const double d = diff[i] - key; if (d < FAR_OFF && d > -FAR_OFF) { total += d; many++; } }
            if (many) key += total / many;
        }
        v128_t sum = wasm_f32x4_splat(0); const v128_t k4 = wasm_f32x4_splat((float)key);
        for (int i = 0; i < W; i += 4) sum = wasm_f32x4_add(sum, apart(wasm_v128_load(diff + i), k4, far));
        double cost = (double)wasm_f32x4_extract_lane(sum, 0) + wasm_f32x4_extract_lane(sum, 1) + wasm_f32x4_extract_lane(sum, 2) + wasm_f32x4_extract_lane(sum, 3);
        for (int i = W; i < n; i++) { const double d = diff[i] - key, e = d < 0 ? -d : d; cost += e < FAR_OFF ? e : FAR_OFF; }
        if (cost < best * n) best = cost / n;
    }
    return best;
}

// The shortlist of closest songs. Returns how many; the costs are in topCost and topLine.
EXPORT("search") int search(const unsigned char *file, int songs, int Q, int n) {
    int found = 0; const unsigned char *at = file; static const unsigned char *where[SHORTLIST + 1];
    for (int s = 0; s < songs; s++) {
        const int all = at[0] | at[1] << 8, N = all < LONG ? all : LONG; const unsigned char *song = at + 2; at = song + all * 2;
        const double stop = found < SHORTLIST ? __builtin_inf() : topCost[found - 1];
        const float cost = distance(Q, song, N, stop);
        if (cost >= stop) continue;
        int i = found;
        while (i > 0 && topCost[i - 1] > cost) { topCost[i] = topCost[i - 1]; topSong[i] = topSong[i - 1]; where[i] = where[i - 1]; i--; }
        topCost[i] = cost; topSong[i] = s; where[i] = song;
        if (found < SHORTLIST) found++;
    }
    for (int i = 0; i < found; i++) { const int all = where[i][-2] | where[i][-1] << 8; topLine[i] = overlay(n, where[i], all < LONG ? all : LONG); }
    return found;
}
