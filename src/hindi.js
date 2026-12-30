// Compares Hindi words however they're written: "kyunki", "kyonki" and "क्योंकि"
// all come out the same. Lyrics are often stored in Hindi script while people
// type in English letters, and everyone spells those a little differently.

const SCRIPT = /[\u0900-\u097f]/;
const LETTERS = {
    क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'ch', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
    त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'f', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', ळ: 'l', व: 'v',
    श: 'sh', ष: 'sh', स: 's', ह: 'ah', अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri', ए: 'e', ऐ: 'e', ओ: 'o', औ: 'o', ऑ: 'o',
    'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'e', 'ो': 'o', 'ौ': 'o', 'ॉ': 'o', 'ं': 'n', 'ँ': 'n',
};
const COMMON = new Set('hai hain hoon hun tu tum tera tere teri mera mere meri mein main mai ki ke ka ko na nahi nahin se jo yeh ye woh wo dil pyar pyaar ishq hum ho kya kyun aur bin jaan sanam piya sajna yaar raha rahe jaana tujhe mujhe tujh mujh'.split(' '));

export const isHindi = text => SCRIPT.test(text) || text.toLowerCase().split(/[^a-z]+/).filter(w => COMMON.has(w)).length >= 2;
export const inHindiScript = text => SCRIPT.test(text);

// The dot over a vowel is silent before य and ह, as in छैंया.
const toLatin = text => [...text.normalize('NFC').replace(/ज\u093c|\u095b/g, 'ज').replace(/[\u093c\u094d]/g, '').replace(/[\u0901\u0902](?=[यह])/g, '')].map(c => LETTERS[c] ?? (SCRIPT.test(c) ? ' ' : c)).join('');

// One plain spelling: no "a" (Hindi script leaves it out), no breathy "h", and
// letters people swap (w/v, z/j, e/i, o/u) made the same.
function plain(word) {
    return word
        .replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/w/g, 'v').replace(/z/g, 'j')
        .replace(/([kgcjtdbs])h/g, '$1').replace(/h$/, '')
        .replace(/oo/g, 'u').replace(/ee/g, 'i').replace(/a/g, '').replace(/[ey]/g, 'i').replace(/o/g, 'u')
        .replace(/m(?=[pb])/g, 'n').replace(/(.)\1+/g, '$1').replace(/n$/, '') || 'a';
}

export const hindiWords = text => toLatin(String(text).toLowerCase()).normalize('NFD').replace(/[\u0300-\u036f’']/g, '').split(/[^a-z]+/).filter(Boolean).map(plain);
