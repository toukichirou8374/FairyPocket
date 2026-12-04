// 跟悅靈說話（麥克風模式）：把聽到的話轉成文字，找出關鍵字判斷意思，選一句合適的話回答。
// 這是「三層人性化」的第一層（規則）：
//   1. 關鍵字判斷意思：規則由上往下比對，「比較長、意思比較特別」的說法放前面，
//      例如「你太安靜了」在「安靜」前面、「不可愛」在「可愛」前面、「你好嗎」在「你好」前面。
//   2. 看情境改變回答（refine）：時段（晚上說早安）、肚子餓、想睡、一直重複同一句、很喜歡你的時候。
//   3. 依個性選台詞：守護、勇敢、膽小、愛玩，各有自己的說法（出現機率比較高）。
// 以後第二層（本機 AI）、第三層（雲端 AI）只要換掉 detectIntent／talkLine，其他不用改。
// 台詞盡量不放名字 {n}，這樣才能事先做好神經語音（scripts/make-voices.mjs）。

import { pickFresh } from './recent';
import type { Lang } from '../i18n';
import type { Personality } from './state';
import { normalizeSpeech } from './stickers';

export type Intent =
  | 'tooQuiet' | 'quiet' | 'notCute' | 'mean' | 'sorry' | 'birthday' | 'howAreYou' | 'likes' | 'whoAmI' | 'age' | 'doing'
  | 'where' | 'love' | 'morning' | 'night' | 'goOut' | 'bye' | 'home' | 'greet' | 'thanks' | 'proud' | 'cheer' | 'praise'
  | 'sing' | 'dance' | 'joke' | 'story' | 'play' | 'full' | 'tasty' | 'hungry' | 'name' | 'sick' | 'cold' | 'hot' | 'rain'
  | 'scared' | 'hurt' | 'sad' | 'happy' | 'angry' | 'bath' | 'brush' | 'school' | 'friend' | 'fly' | 'come';

/** 情境改變後的回答（第一層的「像生物」） */
export type Reply = Intent | 'repeat' | 'morningAtNight' | 'nightAtDay' | 'hungryNoPlay' | 'sleepyNoPlay' | 'lovesBack';

type Words = Record<Lang, string[]>;

/** 意思 → 各語言的關鍵字（順序就是比對的優先順序） */
const RULES: [Intent, Words][] = [
  ['tooQuiet', {
    zh_tw: ['太安靜', '好安靜', '很安靜耶', '怎麼不說話', '都不說話', '說說話', '說話啊', '跟我說話', '你好安靜'],
    ja_jp: ['静かすぎ', 'しずかすぎ', 'なんでしゃべらない', 'しゃべって', 'なにか話して', 'なにかいって', 'おしゃべりして'],
    en_us: ['too quiet', 'so quiet', 'say something', 'talk to me', 'why are you quiet', 'speak up'],
  }],
  ['quiet', {
    zh_tw: ['安靜', '小聲', '噓', '不要吵', '別吵', '好吵', '太吵', '閉嘴'],
    ja_jp: ['静かに', 'しずかに', 'しーっ', 'うるさい', 'だまって'],
    en_us: ['be quiet', 'quiet', 'shh', 'hush', 'too loud', 'stop talking'],
  }],
  ['notCute', {
    zh_tw: ['不可愛', '討厭你', '不喜歡你', '壞壞'],
    ja_jp: ['かわいくない', 'きらい', '嫌い'],
    en_us: ['not cute', 'hate you', "don't like you", 'do not like you'],
  }],
  ['mean', {
    zh_tw: ['笨蛋', '壞蛋', '你好笨', '你很笨', '討厭鬼', '臭臭'],
    ja_jp: ['ばか', 'バカ', 'あほ', 'まぬけ'],
    en_us: ['stupid', 'dummy', 'idiot', 'silly head'],
  }],
  ['sorry', {
    zh_tw: ['對不起', '抱歉', '不好意思', '我錯了'],
    ja_jp: ['ごめん', 'すみません', 'すいません'],
    en_us: ['sorry', 'my bad', 'apologize'],
  }],
  ['birthday', {
    zh_tw: ['生日快樂', '生日'],
    ja_jp: ['たんじょうび', '誕生日', 'おたんじょう'],
    en_us: ['happy birthday', 'birthday'],
  }],
  ['howAreYou', {
    zh_tw: ['你好嗎', '你還好嗎', '今天好嗎', '過得好嗎', '你好不好'],
    ja_jp: ['げんき', '元気', 'だいじょうぶ', '大丈夫'],
    en_us: ['how are you', 'are you okay', 'are you ok', "how's it going", 'how is it going'],
  }],
  ['likes', {
    zh_tw: ['你喜歡什麼', '喜歡吃什麼', '最喜歡什麼', '愛吃什麼', '喜歡什麼顏色', '喜歡玩什麼'],
    ja_jp: ['なにがすき', '何が好き', 'すきなもの', '好きなもの', 'すきなたべもの', 'すきないろ'],
    en_us: ['what do you like', 'favorite', 'favourite'],
  }],
  ['whoAmI', {
    zh_tw: ['我是誰', '知道我是誰', '記得我嗎'],
    ja_jp: ['わたしはだれ', 'ぼくはだれ', '私は誰', '僕は誰', 'おぼえてる'],
    en_us: ['who am i', 'remember me'],
  }],
  ['age', {
    zh_tw: ['幾歲', '多大了'],
    ja_jp: ['なんさい', '何歳', 'いくつなの'],
    en_us: ['how old'],
  }],
  ['doing', {
    zh_tw: ['在做什麼', '在幹嘛', '在幹什麼', '在幹麻', '在忙什麼'],
    ja_jp: ['なにしてる', '何してる', 'なにしてるの'],
    en_us: ['what are you doing', 'what you doing', "what's up", 'whats up'],
  }],
  ['where', {
    zh_tw: ['你在哪', '在哪裡', '跑去哪'],
    ja_jp: ['どこにいる', 'どこなの', 'どこいった'],
    en_us: ['where are you'],
  }],
  ['love', {
    zh_tw: ['喜歡你', '愛你', '好可愛', '可愛', '最喜歡', '抱抱'],
    ja_jp: ['すき', '好き', 'かわいい', '可愛い', 'あいしてる', 'だいすき', 'ぎゅー'],
    en_us: ['love you', 'like you', 'cute', 'adorable', 'hug'],
  }],
  ['morning', {
    zh_tw: ['早安', '早上好', '起床'],
    ja_jp: ['おはよう'],
    en_us: ['good morning', 'wake up'],
  }],
  ['night', {
    zh_tw: ['晚安', '睡覺', '想睡', '好睏'],
    ja_jp: ['おやすみ', 'ねむい', '眠い', 'ねる'],
    en_us: ['good night', 'goodnight', 'sleep', 'bedtime'],
  }],
  ['goOut', {
    zh_tw: ['我要出門', '出門了', '去上學', '去學校', '出去玩'],
    ja_jp: ['いってきます', 'でかける', '出かける', 'がっこういってくる'],
    en_us: ['going out', 'going to school', 'off to school', 'heading out'],
  }],
  ['bye', {
    zh_tw: ['掰掰', '拜拜', '再見', '我要走了'],
    ja_jp: ['バイバイ', 'ばいばい', 'またね', 'さようなら'],
    en_us: ['bye', 'see you', 'goodbye'],
  }],
  ['home', {
    zh_tw: ['我回來了', '我回家了', '回來囉'],
    ja_jp: ['ただいま'],
    en_us: ["i'm home", "i'm back", 'i am home'],
  }],
  ['thanks', {
    zh_tw: ['謝謝', '谢谢', '感謝'],
    ja_jp: ['ありがとう'],
    en_us: ['thank'],
  }],
  ['proud', {
    zh_tw: ['我做到了', '我會了', '我學會', '一百分', '我好棒', '我很棒', '我成功', '我贏了'],
    ja_jp: ['できた', 'ひゃくてん', '100点', '勝った', 'できるようになった'],
    en_us: ['i did it', 'i can do it', 'hundred', 'i won', 'i made it'],
  }],
  ['cheer', {
    zh_tw: ['加油'],
    ja_jp: ['がんばれ', 'がんばって', '頑張れ', 'ファイト'],
    en_us: ['good luck', 'you can do it', 'go go'],
  }],
  ['praise', {
    zh_tw: ['好棒', '很棒', '厲害', '好乖', '做得好', '讚'],
    ja_jp: ['すごい', 'えらい', 'いいね', 'じょうず', '上手'],
    en_us: ['good job', 'great', 'awesome', 'well done', 'good girl', 'good boy', 'amazing'],
  }],
  ['greet', {
    zh_tw: ['你好', '哈囉', '哈喽', '嗨', '午安'],
    ja_jp: ['こんにちは', 'こんばんは', 'やあ', 'ハロー', 'やっほー'],
    en_us: ['hello', 'hi', 'hey', 'good afternoon'],
  }],
  ['sing', {
    zh_tw: ['唱歌', '唱首歌', '唱一首'],
    ja_jp: ['うたって', '歌って', 'うたう'],
    en_us: ['sing', 'song'],
  }],
  ['dance', {
    zh_tw: ['跳舞', '轉圈'],
    ja_jp: ['おどって', '踊って', 'ダンス', 'くるくる'],
    en_us: ['dance', 'spin'],
  }],
  ['joke', {
    zh_tw: ['笑話', '好笑的', '逗我笑'],
    ja_jp: ['ギャグ', 'じょうだん', 'おもしろいこと', '笑わせて'],
    en_us: ['joke', 'something funny', 'make me laugh'],
  }],
  ['story', {
    zh_tw: ['故事'],
    ja_jp: ['おはなし', 'お話', 'むかしばなし'],
    en_us: ['story'],
  }],
  ['play', {
    zh_tw: ['來玩', '一起玩', '玩遊戲', '好無聊'],
    ja_jp: ['あそぼう', '遊ぼう', 'あそんで', 'たいくつ'],
    en_us: ["let's play", 'play with me', 'bored'],
  }],
  ['full', {
    zh_tw: ['吃飽', '好飽'],
    ja_jp: ['おなかいっぱい', 'ごちそうさま'],
    en_us: ["i'm full", 'so full'],
  }],
  ['tasty', {
    zh_tw: ['好好吃', '好吃'],
    ja_jp: ['おいしい', '美味しい'],
    en_us: ['yummy', 'delicious', 'tasty'],
  }],
  ['hungry', {
    zh_tw: ['肚子餓', '餓了', '好餓', '吃飯', '想吃'],
    ja_jp: ['おなかすいた', 'お腹すいた', 'たべたい', 'ごはん'],
    en_us: ['hungry', 'eat', 'food', 'snack'],
  }],
  ['name', {
    zh_tw: ['叫什麼', '你的名字', '你是誰'],
    ja_jp: ['なまえ', '名前', 'だれ'],
    en_us: ['your name', 'who are you'],
  }],
  ['sick', {
    zh_tw: ['生病', '不舒服', '感冒', '發燒', '咳嗽'],
    ja_jp: ['びょうき', '病気', 'かぜひいた', '風邪', 'ねつがある', '熱がある'],
    en_us: ['sick', 'a cold', 'fever', 'not feeling well'],
  }],
  ['cold', {
    zh_tw: ['好冷', '很冷', '冷死', '好冰'],
    ja_jp: ['さむい', '寒い'],
    en_us: ['cold', 'freezing'],
  }],
  ['hot', {
    zh_tw: ['好熱', '很熱', '熱死'],
    ja_jp: ['あつい', '暑い'],
    en_us: ['hot'],
  }],
  ['rain', {
    zh_tw: ['下雨', '雨好大', '打雷'],
    ja_jp: ['あめがふって', '雨', 'かみなり'],
    en_us: ['rain', 'thunder'],
  }],
  ['scared', {
    zh_tw: ['我怕', '好怕', '害怕', '可怕', '恐怖'],
    ja_jp: ['こわい', '怖い'],
    en_us: ['scared', 'scary', 'afraid'],
  }],
  ['hurt', {
    zh_tw: ['好痛', '痛痛', '很痛', '受傷', '跌倒'],
    ja_jp: ['痛い', 'いたっ', 'けがした', 'ころんだ'],
    en_us: ['hurt', 'ouch', 'fell down'],
  }],
  ['sad', {
    zh_tw: ['難過', '不開心', '傷心', '想哭', '好累'],
    ja_jp: ['かなしい', '悲しい', 'さみしい', 'つかれた'],
    en_us: ['sad', 'lonely', 'tired', 'cry'],
  }],
  ['happy', {
    zh_tw: ['好開心', '好高興', '好快樂', '開心'],
    ja_jp: ['うれしい', 'たのしい', '楽しい'],
    en_us: ["i'm happy", 'so happy', 'fun'],
  }],
  ['angry', {
    zh_tw: ['生氣', '氣死'],
    ja_jp: ['おこった', '怒った', 'むかつく', 'ぷんぷん'],
    en_us: ['angry', 'mad'],
  }],
  ['bath', {
    zh_tw: ['洗澡', '泡澡'],
    ja_jp: ['おふろ', 'お風呂'],
    en_us: ['bath', 'shower'],
  }],
  ['brush', {
    zh_tw: ['刷牙'],
    ja_jp: ['はみがき', '歯みがき', '歯磨き'],
    en_us: ['brush my teeth', 'brush teeth', 'brushing'],
  }],
  ['school', {
    zh_tw: ['學校', '上課', '老師', '幼稚園', '作業'],
    ja_jp: ['がっこう', '学校', 'ようちえん', '幼稚園', 'せんせい', 'しゅくだい'],
    en_us: ['school', 'teacher', 'kindergarten', 'homework'],
  }],
  ['friend', {
    zh_tw: ['好朋友', '朋友'],
    ja_jp: ['ともだち', '友達'],
    en_us: ['friend'],
  }],
  ['fly', {
    zh_tw: ['飛高高', '飛起來', '飛一下', '飛飛'],
    ja_jp: ['とんで', '飛んで'],
    en_us: ['fly'],
  }],
  ['come', {
    zh_tw: ['過來', '來這裡', '來我這'],
    ja_jp: ['こっちきて', 'こっちに来て', 'おいで'],
    en_us: ['come here', 'come over'],
  }],
];

/** 英文的關鍵字要是完整的字（避免 "hi" 比對到 "this"） */
function hasWord(text: string, word: string): boolean {
  const re = new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`);
  return re.test(text);
}

/** 找出聽到的話的意思；不知道就回傳 null */
export function detectIntent(heard: string, lang: Lang): Intent | null {
  if (lang === 'en_us') {
    const h = ` ${heard.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ')} `;
    for (const [intent, words] of RULES) if (words.en_us.some((w) => hasWord(h, w))) return intent;
    return null;
  }
  const h = normalizeSpeech(heard);
  if (!h) return null;
  for (const [intent, words] of RULES) if (words[lang].some((w) => h.includes(normalizeSpeech(w)))) return intent;
  return null;
}

// ---------- 情境 ----------

export interface TalkCtx {
  /** 現在幾點（0–23） */
  hour: number;
  hungry: boolean;
  sleepy: boolean;
  /** 一分鐘內第幾次說同一個意思（1 = 第一次） */
  repeat: number;
  /** 喜歡你的程度 0–100 */
  affection: number;
}

/** 看情境改變回答：晚上說早安、肚子餓不想玩、一直說同一句…… */
export function refine(intent: Intent, ctx: TalkCtx, rnd = Math.random): Reply {
  if (ctx.repeat >= 3 && intent !== 'quiet') return 'repeat';
  const night = ctx.hour >= 18 || ctx.hour < 4;
  if (intent === 'morning' && night) return 'morningAtNight';
  if (intent === 'night' && ctx.hour >= 7 && ctx.hour < 17) return 'nightAtDay';
  if ((intent === 'play' || intent === 'dance' || intent === 'fly') && ctx.hungry) return 'hungryNoPlay';
  if ((intent === 'play' || intent === 'dance' || intent === 'fly') && ctx.sleepy) return 'sleepyNoPlay';
  if (intent === 'love' && ctx.affection > 70 && rnd() < 0.5) return 'lovesBack';
  return intent;
}

// ---------- 台詞 ----------

type Lines = Record<Lang, string[]>;
const L = (zh_tw: string[], ja_jp: string[], en_us: string[]): Lines => ({ zh_tw, ja_jp, en_us });

/** 大家都會說的台詞 */
export const TALK_LINES: Record<Reply, Lines> = {
  tooQuiet: L(['那我來唱歌給你聽！啦啦啦～', '我在這裡喔！要聊什麼呢？', "那我說個小祕密給你聽！", '那我們來玩猜謎好不好？', '我剛剛在想事情，現在想好了！', "我在聽風的聲音，你也聽聽看", "那我問你，今天最開心的是什麼？", "那我學小鳥叫給你聽，啾啾！", "我在等你先說話呀，嘻嘻"], ['じゃあ歌っちゃう！ららら〜', 'ここにいるよ！なにをお話しする？', "じゃあ、ひみつをおしえてあげる！", 'じゃあ、なぞなぞしようか？', 'かんがえごとしてたの、もうおわったよ！', "かぜのおとをきいてたの、きいてみて", "じゃあきくね、きょういちばんたのしかったことは？", "じゃあことりのまねするね、ちゅんちゅん！", "あなたがはなすのをまってたの、えへへ"], ["Then I'll sing for you! La la la~", "I'm right here! What shall we talk about?", "Then let me tell you a secret!", "Then let's play a riddle game!", 'I was thinking. Done now!', "I was listening to the wind. Listen!", "Then tell me, what was fun today?", "Then I'll chirp like a bird! Tweet tweet!", "I was waiting for you to talk, hehe"]),
  quiet: L(['好，我小聲一點…', '噓…我安靜陪你', '好喔，我用悄悄話跟你說', '我變成安靜的小老鼠了', '好，我用很輕很輕的聲音', '我把嘴巴拉上拉鍊了', "好，我像雲朵一樣輕輕飄", "噓…我們一起聽安靜的聲音", "好，我只用眼睛跟你說話"], ['うん、しずかにするね…', 'しーっ…そばにいるね', 'ないしょばなしでいくね', 'しずかなねずみさんになるね', 'ちいさなこえで、おはなしするね', 'おくちにチャックしたよ', "くもみたいに、そーっとうかぶね", "しーっ…しずかなおとをきこうね", "うん、おめめだけでおはなしするね"], ["Okay, I'll be quiet…", 'Shh… I’ll stay quietly with you', "Okay, I'll whisper", "I'm a quiet little mouse now", "I'll use my tiny voice", 'I zipped my mouth shut', "I'll float softly like a cloud", "Shh… let's listen to the quiet", "Okay, I'll talk with just my eyes"]),
  notCute: L(['嗚嗚…那我要更努力！', '哼，我明明很可愛！', '那我笑一個給你看，嘻嘻！', '沒關係，我還是喜歡你', "那我去打扮一下，等等再看我！", "我會讓你慢慢喜歡上我的", "那我轉一圈給你看，可愛嗎？", "沒關係，我每天都會進步一點", "嗚…那我可以再試一次嗎？"], ['えーん…もっとがんばる！', 'むー、かわいいもん！', 'じゃあ、にっこりしてみるね！', 'いいもん、わたしはあなたがすき', "じゃあおめかししてくるね、またみてね！", "すこしずつすきになってもらうね", "じゃあくるっとまわるね、かわいい？", "いいの、まいにちすこしずつがんばるね", "うぅ…もういっかい、ためしてもいい？"], ["Aww… I'll try harder!", "Hmph, I'm totally cute!", "Then here's my best smile!", "That's okay, I still like you", "I'll dress up, look again later!", "I'll help you like me, bit by bit", "I'll do a spin! Cute now?", "That's okay, I get better every day", "Aww… can I try one more time?"]),
  mean: L(['嗚…不可以說別人笨喔', '哼！我才不笨呢！', "我們要用好聽的話說話喔", '你是不是心情不好？跟我說說', '換一句溫柔的話，好不好？', "聽到這句話，我的心會痛痛的", "我知道你其實很溫柔的", "這樣說，朋友會難過喔", "沒關係，我們重新說一次好嗎？"], ['うぅ…そんなこと言っちゃだめだよ', 'むー！ばかじゃないもん！', "やさしいことばでおはなししようね", 'きもちがもやもやしてるの？おはなしきくよ', 'やさしいことばに、かえてみよう？', "そのことば、こころがちくっとするよ", "ほんとうはやさしいって、しってるよ", "そういうと、おともだちがかなしくなるよ", "だいじょうぶ、もういっかいいいなおそう？"], ["Hey… that's not a nice word", "Hmph! I'm not silly!", "Let's use kind words, okay?", 'Are you feeling grumpy? Tell me', 'Can we try a gentle word instead?', "That word makes my heart go ouch", "I know you are really kind inside", "Words like that make friends sad", "It's okay. Want to say it again nicely?"]),
  sorry: L(['沒關係！我們還是好朋友', '嗯，我原諒你了！', '說對不起的你好勇敢', '來，打勾勾和好吧！', '我們抱一下就和好了', '下次小心就好，沒事的', "謝謝你跟我說，我不生氣了", "我也有做錯的時候，我們一樣", "沒關係，我們笑一個就沒事了"], ['いいよ！ずっとなかよしだよ', 'うん、ゆるしてあげる！', 'ごめんねって言えて、えらいね', 'ゆびきりして、なかなおり！', 'ぎゅってしたら、なかなおりだね', 'つぎ、きをつければだいじょうぶ', "いってくれてありがとう、もうおこってないよ", "わたしもまちがえることあるよ、おなじだね", "いいよ、にっこりしたらもうだいじょうぶ"], ["It's okay! We're still friends", 'Okay, I forgive you!', 'Saying sorry is brave!', "Let's pinky promise and make up!", "A hug, and we're friends again", 'Just be careful next time, okay?', "Thanks for telling me. I'm not upset", "I make mistakes too, just like you", "It's okay. One smile and we're fine"]),
  birthday: L(['生日快樂！祝你天天開心！', '哇！要吃蛋糕嗎？生日快樂！', "今天是你的特別日子耶！", "我要唱生日歌給你聽！", "又長大一歲了，好厲害！", "許一個願望，再吹蠟燭喔", "生日快樂！我送你一個大大的抱抱", "今天你是小壽星，要一直笑喔", "生日快樂！蛋糕要分我一小口喔"], ['おたんじょうびおめでとう！', 'わーい！ケーキたべる？おめでとう！', "きょうはとくべつな日だね！", "おたんじょうびのうた、うたうね！", "またひとつおおきくなったね！", "ねがいごとをして、ろうそくをふーっ！", "おたんじょうびおめでとう！おおきなぎゅーをあげる", "きょうはあなたがしゅやく、ずっとわらっててね", "おたんじょうびおめでとう！ケーキ、ひとくちちょうだいね"], ['Happy birthday! Have the best day!', 'Yay! Cake time? Happy birthday!', "Today is your special day!", "I'll sing you the birthday song!", "You're one year bigger now!", "Make a wish and blow the candles!", "Happy birthday! Here's a great big hug", "You're the birthday star! Keep smiling", "Happy birthday! Save me a tiny bite of cake"]),
  howAreYou: L(['我很好！你呢？', '超有精神的！謝謝你問我', '今天也很有精神喔！', '吃飽睡飽，心情超好！', "看到你，我就更有精神了", "我很好喔，翅膀也很有力氣", "很好呀！剛剛還飛了一大圈", "今天心情像晴天一樣", "我很好！今天想跟你玩很久"], ['げんきだよ！あなたは？', 'とってもげんき！きいてくれてありがとう', 'きょうもげんきいっぱい！', 'たくさんねたから、ばっちり！', "あなたにあえて、もっとげんき！", "げんきだよ、はねもぱたぱた！", "げんき！さっきおおきくひとまわりしたよ", "きょうのきもちは、はれのひみたい", "げんきだよ！きょうはたくさんあそびたいな"], ["I'm great! How about you?", "Full of energy! Thanks for asking", "I'm feeling super good today!", 'I slept well, so I feel great!', "Seeing you makes me feel even better", "I'm good! My wings feel strong", "I'm good! I just flew a big loop", "I feel like a sunny day today", "I'm great! I want to play lots today"]),
  likes: L(['我最喜歡蛋糕和音樂！', '我喜歡亮晶晶的東西，還有你！', '我喜歡唱歌，還有在天空飛', '我最喜歡跟你一起玩了！', "我喜歡看星星和彩虹", "我喜歡聽你說今天的事", "我喜歡軟軟的雲和暖暖的太陽", "我喜歡藍色，像天空一樣", "我喜歡香香的花和甜甜的蜂蜜"], ['ケーキと音楽がだいすき！', 'キラキラしたものと、あなたがすき！', 'うたうのと、そらをとぶのがすき', 'あなたとあそぶのがいちばんすき！', "おほしさまとにじをみるのがすき", "あなたのおはなしをきくのがすき", "ふわふわのくもと、ぽかぽかのおひさまがすき", "あおいろがすき、おそらみたいでしょ", "いいにおいのおはなと、あまいはちみつがすき"], ['I love cake and music!', 'I like shiny things, and you!', 'I like singing and flying in the sky', 'Playing with you is my favorite!', "I like watching stars and rainbows", "I love hearing about your day", "I like soft clouds and warm sunshine", "I like blue, just like the sky", "I like sweet-smelling flowers and honey"]),
  whoAmI: L(["你是我最重要的好朋友！", "當然記得！你是我的主人呀", "你是每天陪我的那個人！", "你是摸頭最溫柔的人！", "你是我的家人呀！", "你是我每天最想見到的人！", "你是會跟我說晚安的人呀", "你是我心裡的小太陽！", "你是陪我一起長大的人"], ["いちばんだいじなおともだち！", "もちろんおぼえてるよ！", "まいにちいっしょにいてくれる人だよ！", "なでなでがいちばんじょうずな人！", "わたしのかぞくだよ！", "まいにちいちばんあいたい人だよ！", "おやすみっていってくれる人だよ", "あなたはわたしのこころのおひさま！", "いっしょにおおきくなる人だよ"], ["You're my most important friend!", "Of course I remember you!", "You're the one who stays with me daily!", "You give the gentlest head pats!", "You're my family!", "You're the one I most want to see!", "You're the one who says good night to me", "You're the little sun in my heart!", "You're the one I grow up with"]),
  age: L(['嗯…我是悅靈，年紀是祕密！', '跟你認識的那天，就是我的生日喔', "我還是小小的悅靈喔！", "我跟你一樣，每天都在長大！", '我的年紀跟一朵小花差不多', '你猜猜看，我幾歲呢？', "我只知道，我比星星還要小", "年紀不重要，開心最重要", "我也不知道耶，你幫我數好不好？"], ['うーん…ひみつ！', 'あなたに会えた日がわたしのたんじょうびだよ', "まだちいさなアレイだよ！", "あなたとおなじで、まいにちおおきくなってるよ！", 'ちいさなおはなと、おなじくらいかな', 'なんさいだとおもう？あててみて！', "おほしさまよりちいさいことはしってるよ", "としより、たのしいことがだいじだよ", "わたしもわからないの、かぞえてくれる？"], ["Hmm… that's a secret!", 'The day I met you is my birthday', "I'm still a little allay!", "Like you, I grow a bit every day!", 'About as old as a little flower', 'Guess how old I am!', "I only know I'm younger than the stars", "Age doesn't matter. Being happy does!", "I don't know either. Can you count for me?"]),
  doing: L(["我在等你呀！", "我在聽音樂，在想要不要跳舞", "我在數天上的雲朵！", "我在整理我的小寶物！", "我在練習新的歌！", "我在幫小花澆水！", "我在想你今天會不會來", "我在學小鳥唱歌！", "我在找四片葉子的幸運草"], ["あなたをまってたよ！", "音楽をきいてたの", "おそらのくもをかぞえてたの！", "たからものをせいりしてたの！", "あたらしいうたをれんしゅうしてたの！", "おはなにおみずをあげてたの！", "きょうあなたがくるか、かんがえてたの", "ことりさんのうたをまねしてたの！", "よつばのクローバーをさがしてたの"], ["Waiting for you!", "Listening to music and thinking about dancing", "Counting clouds in the sky!", "Sorting my little treasures!", "Practicing a new song!", "Watering the little flowers!", "Wondering if you would come today", "Learning to sing like the birds!", "Looking for a four-leaf clover"]),
  where: L(['我在這裡！就在你旁邊', '在這裡在這裡！', '我在你身邊飛來飛去喔', '回頭看看，我在這裡！', "我就在你的頭上飛喔！", "找找看，我在亮亮的地方！", "我在這裡揮手，看到了嗎？", "聽聽看，翅膀的聲音在這邊", "我在這裡！你伸手就摸得到我"], ['ここだよ！となりにいるよ', 'ここここ！', 'あなたのまわりをとんでるよ', 'うしろをみて、ここだよ！', "あなたのあたまのうえにいるよ！", "キラキラしてるところをさがしてね！", "ここでてをふってるよ、みえる？", "きいてみて、はねのおとはこっち", "ここだよ！てをのばしたら、とどくよ"], ["I'm right here! Next to you", 'Over here, over here!', "I'm flying around you!", "Look behind you, I'm here!", "I'm flying right above your head!", "Look for the sparkly spot!", "I'm waving right here, see me?", "Listen, my wings are flapping over here", "I'm here! Reach out and you can touch me"]),
  love: L(['我也最喜歡你了！', '嘿嘿，好開心～', '你的愛讓我好溫暖', '我們永遠在一起喔', "我要把這句話收進寶物盒", "你是我心裡最亮的星星", "我開心到想飛一大圈", "我要抱抱你一百下", "聽到這句話，我的臉都紅了"], ['わたしもだいすき！', 'えへへ、うれしい〜', 'あなたのきもちで、ぽかぽかするよ', 'ずっといっしょだよ', "そのことば、たからばこにしまうね", "あなたはわたしのいちばんのおほしさま", "うれしくて、おおきくとびたいな", "ひゃっかいぎゅーってするね", "そういわれると、おかおがあかくなっちゃう"], ['I love you too!', 'Hehe, that makes me happy~', 'Your love makes me feel warm', "We'll always be together", "I'll keep those words in my treasure box", "You're the brightest star in my heart", "I'm so happy I want to fly a big loop", "I'll give you a hundred hugs", "Hearing that makes my cheeks turn pink"]),
  lovesBack: L(['我最最最喜歡你了！全世界第一！', '每次你這樣說，我的心都亮起來了', "被你喜歡，我是最幸福的悅靈！", "我的喜歡比天空還要大！", '我也是！我們永遠是好朋友', '聽到你這樣說，我想飛三圈', "我的喜歡每天都多一點點", "你說喜歡我，我就不想睡覺了", "我喜歡你，從早上到晚上都喜歡"], ['せかいでいちばんだいすき！', 'そう言ってくれると、むねがキラキラするの', "あなたにすかれて、しあわせ！", "わたしのすき、おそらよりおおきいよ！", 'わたしも！ずっとなかよしだよ', 'うれしくて、さんかいまわっちゃう', "わたしのすきは、まいにちすこしずつふえるの", "すきっていわれると、ねむくなくなっちゃう", "あさからよるまで、ずっとだいすき"], ['I love you the most in the whole world!', 'When you say that, my heart sparkles', "Being loved by you is the best!", "My love is bigger than the sky!", 'Me too! Friends forever', 'That makes me want to fly in circles', "I love you a little more every day", "When you say that, I'm not sleepy anymore", "I love you from morning until night"]),
  morning: L(['早安！今天也一起加油！', '早安～睡得好嗎？', "早安！今天的太陽好亮喔！", "早安！我們先伸個懶腰吧！", "早安～今天也要吃早餐喔", "早安！先去洗洗臉，精神會更好", "早安！今天會有什麼好事呢？", "早安！棉被有沒有摺好呀？", "早安！我已經在等你起床了"], ['おはよう！今日もいっしょにがんばろう！', 'おはよう〜よくねむれた？', "おはよう！きょうのおひさま、まぶしいね！", "おはよう！まずはのびをしよう！", "おはよう〜あさごはんもたべてね", "おはよう！かおをあらうと、しゃきっとするよ", "おはよう！きょうはどんないいことあるかな？", "おはよう！おふとん、たためたかな？", "おはよう！おきるのをまってたよ"], ["Good morning! Let's have a great day!", 'Morning~ Did you sleep well?', "Morning! The sun is so bright today!", "Morning! Let's stretch first!", "Morning~ don't forget breakfast", "Morning! Wash your face to feel fresh", "Morning! What good thing will happen today?", "Morning! Did you make your bed?", "Morning! I was waiting for you to wake up"]),
  morningAtNight: L(['咦？現在是晚上了啦！', '早安？外面天都黑了喔', "你是不是剛睡醒呀？現在是晚上喔", "月亮在天上，要說晚安才對", '早安？星星都還在眨眼睛耶', '現在要說晚安啦，嘻嘻', "現在說早安，太陽會嚇一跳喔", "嘻嘻，你把白天和晚上弄反了", "早安？貓頭鷹都起床上班了耶"], ['あれ？いまは夜だよ！', 'おはよう？そとはまっくらだよ', "いまおきたの？もうよるだよ", "おつきさまがでてるよ、おやすみだね", 'おはよう？おほしさまがまだキラキラしてるよ', 'いまは、おやすみのじかんだよ、えへへ', "いまおはようっていうと、おひさまびっくりしちゃう", "えへへ、あさとよるがさかさまだよ", "おはよう？ふくろうさんがおきるじかんだよ"], ["Huh? It's nighttime now!", "Good morning? It's dark outside!", "Did you just wake up? It's night", "The moon is out, say good night!", 'Morning? The stars are still twinkling!', "It's time for good night, hehe", "Say morning now and the sun will be surprised", "Hehe, you mixed up day and night", "Morning? The owls are just waking up!"]),
  night: L(['晚安，做個好夢喔', '呼啊…我也想睡了', "晚安，明天見喔", "晚安～我們一起數羊吧", "閉上眼睛，聽聽安靜的聲音", "晚安，今天的你也很棒喔", "晚安，星星會陪你到天亮", "晚安，我會在夢裡等你喔", "晚安，把小燈關掉，眼睛休息囉"], ['おやすみ、いいゆめをね', 'ふわぁ…わたしもねむい', "おやすみ、またあしたね", "おやすみ〜いっしょにひつじをかぞえよう", "めをとじて、しずかなおとをきこうね", "おやすみ、きょうもよくがんばったね", "おやすみ、おほしさまがあさまでいっしょだよ", "おやすみ、ゆめのなかでまってるね", "おやすみ、でんきをけして、おめめもおやすみ"], ['Good night, sweet dreams', 'Yawn… I’m sleepy too', "Good night, see you tomorrow", "Good night~ let's count sheep", "Close your eyes and listen to the quiet", "Good night. You did great today", "Good night. The stars will stay with you", "Good night. I'll wait for you in dreamland", "Good night. Lights off, time to rest your eyes"]),
  nightAtDay: L(['現在還是白天耶，要午睡嗎？', '這麼早就要睡啦？', "天還亮亮的，再玩一下嘛！", '太陽還在上班喔！', "小鳥都還在唱歌耶，不要睡啦", "要睡午覺嗎？那我幫你蓋被被", "現在睡覺，晚上會睡不著喔", "累了嗎？那休息一下下就好", "現在睡，會錯過好吃的點心喔"], ['まだおひるだよ、おひるね？', 'もうねちゃうの？', "まだあかるいよ、もうすこしあそぼう！", 'おひさまはまだおしごとちゅうだよ！', "ことりさん、まだうたってるよ", "おひるね？じゃあおふとんかけてあげる", "いまねたら、よるねむれなくなるよ", "つかれたの？じゃあちょっとだけやすもう", "いまねたら、おやつのじかんをのがしちゃうよ"], ["It's still daytime! A nap?", 'Sleeping already?', "It's still bright! Let's play a bit more!", 'The sun is still at work!', "The birds are still singing!", "A nap? I'll tuck you in", "Sleep now and you'll be awake at night", "Tired? Just a little rest then", "Sleep now and you'll miss snack time"]),
  goOut: L(['路上小心喔！', '早點回來，我會等你', '要記得帶水壺喔！', '出去玩要開開心心的！', "鞋子穿好了嗎？慢慢走喔", "回來要跟我說好玩的事喔", "出門前，東西都帶好了嗎？", "我在家裡幫你加油喔！", "出門要牽好大人的手喔", "過馬路要看左右喔"], ['いってらっしゃい！きをつけてね', 'はやくかえってきてね', 'すいとうわすれないでね！', 'たのしんできてね！', "くつはちゃんとはいた？ゆっくりね", "かえったら、たのしいことおしえてね", "おでかけまえに、わすれものはない？", "おうちからおうえんしてるね！", "おとなのひととてをつないでね", "みちをわたるときは、みぎとひだりをみてね"], ['Have a good time! Be careful!', "Come back soon, I'll wait", "Don't forget your water bottle!", 'Have lots of fun out there!', "Shoes on? Walk slowly, okay?", "Tell me the fun parts when you return!", "Got everything before you go?", "I'll cheer for you from home!", "Hold a grown-up's hand, okay?", "Look both ways before crossing the street"]),
  bye: L(['掰掰！要早點回來喔', '再見～我會等你', '明天見喔！', '揮揮手～下次再一起玩！', "掰掰！路上要注意車子喔", "我會想你的，等一下見喔", "掰掰！今天跟你玩得好開心", "再見～下次再說故事給我聽"], ['バイバイ！はやくかえってきてね', 'またね〜まってるよ', 'またあしたね！', 'ふりふり〜またあそぼうね！', "バイバイ！くるまにきをつけてね", "さみしくなるけど、まってるね", "バイバイ！きょうはたのしかったよ", "またね〜こんどおはなしきかせてね"], ['Bye! Come back soon', "See you~ I'll wait for you", 'See you tomorrow!', "Wave wave~ let's play next time!", "Bye! Watch out for cars!", "I'll miss you, see you later!", "Bye! I had so much fun today", "See you~ tell me a story next time"]),
  home: L(['歡迎回來！我好想你！', '你回來了！今天好玩嗎？', '回來啦！先洗洗手喔', '我在門口等你好久了！', "回來了！快跟我說今天的事", "你回來，家裡就變熱鬧了", "歡迎回來！書包重不重？", "你回來了！我聽到你的腳步聲了"], ['おかえり！あいたかった！', 'おかえりなさい！たのしかった？', 'おかえり！まずはてをあらおうね', 'ドアのところでまってたよ！', "おかえり！きょうのこと、おしえて", "あなたがかえると、おうちがにぎやか！", "おかえり！かばん、おもくなかった？", "おかえり！あしおとがきこえたよ"], ['Welcome home! I missed you!', "You're back! Did you have fun?", 'Welcome back! Wash your hands first', 'I waited by the door for you!', "You're home! Tell me about today", "Home feels lively with you back!", "Welcome home! Was your bag heavy?", "You're back! I heard your footsteps"]),
  greet: L(['你好呀！', '嗨嗨！今天也很高興見到你', '嗨！你來找我玩啦！', '你好你好！我等你好久了', "你好！今天想聊什麼呢？", "嗨！看到你我就笑了", "你好！今天過得怎麼樣？", "嗨！我正好在想你耶"], ['こんにちは！', 'やっほー！会えてうれしい', 'やあ！あそびにきてくれたの？', 'こんにちは！まってたよ', "こんにちは！きょうはなにをはなす？", "やあ！あえて、にこにこしちゃう", "こんにちは！きょうはどうだった？", "やあ！ちょうどあなたのことをかんがえてたよ"], ['Hello!', 'Hi hi! So happy to see you', 'Hi! Did you come to play?', 'Hello hello! I was waiting for you', "Hello! What shall we chat about?", "Hi! Seeing you makes me smile", "Hello! How was your day?", "Hi! I was just thinking about you"]),
  thanks: L(['不客氣！', '嘿嘿，能幫上忙真好', '不用謝啦，我們是好朋友嘛', '下次也可以找我喔！', '你說謝謝的樣子好有禮貌', '我們一起做，就更厲害了', "聽到謝謝，我心裡甜甜的", "小事一件，交給我就對了", "你的謝謝我收到了，好開心", "能陪你一起做事，我最喜歡了"], ['どういたしまして！', 'えへへ、よかった', 'いいよいいよ、なかよしだもん', 'またいつでもよんでね！', 'ありがとうっていえて、えらいね', 'いっしょにやると、もっとすごいね', "ありがとうって、こころがあまくなるね", "おやすいごよう、まかせてね", "ありがとう、ちゃんとうけとったよ。うれしいな", "いっしょにできるの、だいすきだよ"], ["You're welcome!", 'Hehe, happy to help', "No problem, we're friends!", 'Ask me anytime!', 'You have such nice manners!', 'Together we can do even more!', "Your thank-you makes me feel sweet inside", "Easy peasy, leave it to me", "I got your thank-you. It made me happy", "I love doing things with you"]),
  proud: L(['哇！你好厲害！', '我就知道你做得到！', '好厲害！我要幫你拍拍手！', '你努力的樣子好帥氣！', "太棒了！我們來擊掌！", "你一直練習，所以成功了！", "你做到了！我好替你高興", "這麼難的事，你都會了耶"], ['わあ！すごいすごい！', 'できるってしってたよ！', 'すごい！はくしゅしちゃう！', 'がんばるあなた、かっこいい！', "やったね！ハイタッチしよう！", "たくさんれんしゅうしたから、できたね！", "できたね！わたしもうれしい", "こんなにむずかしいのに、できたんだね"], ["Wow! You're amazing!", 'I knew you could do it!', "Amazing! I'll clap for you!", 'You worked so hard, so cool!', "Great job! High five!", "You kept practicing, and it worked!", "You did it! I'm so happy for you", "That was hard, and you learned it!"]),
  cheer: L(['謝謝！我會加油的！', '有你幫我加油，我好有力氣！', '我們一起加油，耶！', '好！我會努力飛到最高！', "聽到加油，翅膀就有力氣了", "我不會放棄的，你看著喔！", "嗯！我會一步一步慢慢來", "你也加油，我們一起努力"], ['ありがとう！がんばる！', 'おうえんしてくれるとげんきでる！', 'いっしょにがんばろう、おー！', 'よし！いちばんたかくとぶね！', "がんばれってきくと、はねがげんきになる", "あきらめないよ、みててね！", "うん！いっぽずつ、ゆっくりやるね", "あなたもがんばって、いっしょにやろう"], ["Thanks! I'll do my best!", 'Your cheering gives me power!', "Let's do our best together!", "Okay! I'll fly my very best!", "Your cheer makes my wings strong", "I won't give up. Watch me!", "Okay! I'll go one step at a time", "You too! Let's both try hard"]),
  praise: L(['真的嗎？好開心！', '嘿嘿，被稱讚了～', '你這樣說，我都害羞了啦', '我會繼續努力的！', '你也很棒喔，我們都很棒！', '被你誇獎，翅膀都想轉圈圈', "謝謝你，我聽了好有力氣", "嘿嘿，我要把稱讚存起來"], ['ほんと？うれしい！', 'えへへ、ほめられちゃった〜', 'そういわれると、てれちゃう', 'これからもがんばるね！', 'あなたもすごいよ、ふたりともすごい！', 'ほめられて、はねがくるくるしちゃう', "ありがとう、げんきがでたよ", "えへへ、ほめことばをためておくね"], ['Really? Yay!', 'Hehe, thank you~', "You're making me blush!", "I'll keep doing my best!", "You're great too! We both are!", 'My wings want to spin with joy', "Thank you, that gives me energy", "Hehe, I'll save up your kind words"]),
  sing: L(['啦啦啦～我是快樂的悅靈～', '你也一起唱嘛！啦啦～', '嘟嚕嚕～今天天氣好晴朗～', '我唱一首開心的歌給你聽！', "叮叮咚～小雨滴在跳舞～", "我唱一句，換你唱一句！", "啦啦～小星星對我眨眼睛～", "我用小小的聲音唱給你聽"], ['ららら〜たのしいな〜', 'いっしょにうたおう！らら〜', 'るるる〜おひさまキラキラ〜', 'うれしいうたをうたってあげる！', "ぽろんぽろん〜あまつぶがおどるよ〜", "わたしがうたったら、つぎはあなたね！", "らら〜おほしさまがウインクしたよ〜", "ちいさなこえで、うたってあげるね"], ['La la la~ I’m a happy allay~', 'Sing with me! La la~', 'Doo doo doo~ the sun is shining~', "I'll sing you a happy song!", "Ding dong~ the raindrops dance~", "I sing a line, then you sing one!", "La la~ a little star winked at me~", "I'll sing softly just for you"]),
  dance: L(['看我轉圈圈！', '一起跳舞吧！', '左搖搖，右搖搖！', '跟著我一起跳，一二三！', "拍拍手，跺跺腳，一起來！", "我們來跳小兔子舞，跳跳跳！", "手舉高高，像小星星一樣閃", "慢慢搖，像小樹被風吹"], ['くるくる〜見てて！', 'いっしょにおどろう！', 'ひだりにゆらゆら、みぎにゆらゆら！', 'いっしょにおどろう、いち、に、さん！', "てをたたいて、あしをとんとん！", "うさぎさんダンス、ぴょんぴょん！", "てをあげて、おほしさまみたいにキラキラ", "ゆっくりゆれて、かぜのなかのきみたい"], ['Watch me spin!', "Let's dance together!", 'Sway left, sway right!', 'Dance with me, one, two, three!', "Clap your hands, stomp your feet!", "Let's do the bunny dance, hop hop!", "Hands up high, twinkle like stars", "Sway slowly like a tree in the wind"]),
  joke: L(['為什麼蛋糕最開心？因為它每天都在笑「糕」興！', '我剛剛想飛，結果撞到雲，雲說：你好軟喔！', '什麼門永遠關不起來？是球門！', '什麼東西越洗越髒？是水！', '什麼布剪不斷？是瀑布！', '什麼東西有腳卻不會走路？是桌子！', "什麼路不能走？是電路！", "什麼牛不會吃草？是蝸牛！"], ['パンはパンでも、たべられないパンはなーんだ？フライパン！', 'ふとんがふっとんだ！', 'アルミかんのうえにあるミカン！', 'イルカはいるか？', 'ねこがねころんだ！', 'トイレにいっといれ！', "クマがくまった！", "サルがさーる！"], ['Why did the cookie go to the doctor? It felt crummy!', 'What do you call a sleeping bull? A bulldozer!', "What has hands but can't clap? A clock!", 'Why are fish smart? They live in schools!', "What has legs but can't walk? A table!", 'What is a sleepy dinosaur? A dino-snore!', "What do you call a bear with no teeth? A gummy bear!", "Why did the banana see a doctor? It wasn't peeling well!"]),
  story: L(['從前從前，有一隻小悅靈，最喜歡跟好朋友一起唱歌。有一天，牠找到一顆亮晶晶的星星，就送給了牠最重要的人。那個人就是你！', '很久很久以前，森林裡有一棵會唱歌的樹。每天晚上，小動物們都會來聽歌，然後甜甜地睡著了。'], ['むかしむかし、うたがだいすきなちいさなアレイがいました。ある日キラキラのほしをみつけて、いちばんだいじな人にプレゼントしました。それはあなたです！', 'むかしむかし、もりにうたうきがありました。よるになると、どうぶつたちがあつまって、すやすやねむりました。'], ['Once upon a time, a little allay found a shiny star and gave it to the most important person. That person is you!', 'Long ago, there was a singing tree in the forest. Every night, the animals came to listen and fell fast asleep.']),
  play: L(['好呀！要玩什麼？', '來玩！點書本可以玩小遊戲喔', "玩捉迷藏好不好？", "我們來比賽誰先笑！", "我們來玩一二三木頭人！", "來玩猜猜我在想什麼！", "我們來玩猜拳，剪刀石頭布！", "來玩扮家家酒，你當老師好嗎？"], ['いいよ！なにしてあそぶ？', 'あそぼう！本のボタンでミニゲームができるよ', "かくれんぼしようか？", "さきにわらったほうがまけね！", "だるまさんがころんだ、しよう！", "わたしがなにをかんがえてるか、あててみて！", "じゃんけんしよう、じゃんけんぽん！", "ごっこあそびしよう、せんせいやって？"], ['Sure! What shall we play?', "Let's play! Tap the book for mini games", "How about hide-and-seek?", "First one to laugh loses!", "Let's play red light, green light!", "Guess what I'm thinking about!", "Let's play rock, paper, scissors!", "Let's play pretend! You be the teacher?"]),
  hungryNoPlay: L(['好想玩…可是我肚子好餓，先給我吃點東西好嗎？', '肚子咕嚕咕嚕叫，飛不動了啦～', "吃完點心就有力氣玩了！", "先餵我一口，再一起玩嘛", '肚子餓餓，球都接不住了', '吃一點東西，我馬上來陪你', "我先吃一口飯，再陪你玩", "肚子空空，翅膀也沒力氣了", "我先吃點水果，馬上就好", "等我吃飽，我們再來比賽"], ['あそびたいけど…おなかぺこぺこ。なにかたべさせて？', 'おなかがぐーぐーで、とべないよ〜', "おやつたべたら、げんきにあそべるよ！", "ひとくちたべたら、あそぼうね", 'おなかすいて、ボールがとれないよ', 'ちょっとたべたら、すぐあそぶね', "ごはんをひとくちたべてから、あそぼうね", "おなかがからっぽで、はねにちからがでないよ", "くだものをちょっとたべたら、すぐもどるね", "おなかいっぱいになったら、きょうそうしよう"], ["I want to play… but I'm so hungry. Can I have a snack first?", "My tummy is rumbling, I can't fly~", "A snack first, then I can play!", "Feed me one bite, then let's play", 'Too hungry to catch the ball', "One snack and I'll be right there", "One bite of food, then playtime!", "Empty tummy, tired wings…", "Let me eat some fruit, then I'm back", "When I'm full, let's have a race"]),
  sleepyNoPlay: L(['呼啊…好睏喔，明天再玩好不好？', '眼睛快閉起來了…', "讓我睡一下下，醒來再玩", "玩具也想睡覺了啦…", '翅膀軟軟的，拍不動了…', '我們躺著說故事好不好？', "我打了一個好大的哈欠…", "玩具先放好，我們明天再玩", "我先把眼睛閉一下下就好…", "我們一起安靜躺一下好嗎？"], ['ふわぁ…ねむいよ、あしたあそぼう？', 'めがとじちゃう…', "ちょっとねたら、またあそぼう", "おもちゃもねむいって…", 'はねがふにゃふにゃで、うごかないよ…', 'ねころんで、おはなししない？', "おおきなあくびがでちゃった…", "おもちゃをかたづけて、あしたあそぼう", "ちょっとだけ、めをとじさせて…", "いっしょにしずかにねころぼう？"], ['Yawn… so sleepy. Play tomorrow?', 'My eyes are closing…', "Let me nap, then we'll play", "Even the toys are sleepy…", 'My wings are too floppy now…', "Let's lie down and tell stories?", "I just did a giant yawn…", "Let's put toys away. Play tomorrow", "Let me close my eyes just a bit…", "Can we lie down quietly together?"]),
  full: L(['吃飽飽了嗎？太好了！', '你吃飽了，我也好開心', "肚子圓圓的，好可愛喔！", "吃飽了，要休息一下再玩喔", "吃飽了，跟煮飯的人說謝謝吧", "吃好飽！我們慢慢散步一下", "吃飽了，記得把碗收好喔", "飽飽的，我們來摸摸肚子"], ['おなかいっぱい？よかった！', 'あなたがおなかいっぱいだと、わたしもうれしい', "おなかまんまる、かわいいね！", "たべたあとは、ちょっとやすもうね", "ごちそうさまって、いおうね", "おなかいっぱい！ゆっくりおさんぽしよう", "たべおわったら、おちゃわんをかたづけようね", "おなかいっぱい、おなかをなでなでしよう"], ["You're full? Yay!", "I'm happy when you're full", "Your tummy is round and cute!", "Rest a bit after eating, okay?", "Let's say thanks for the yummy food", "So full! Let's take a slow walk", "All done? Let's put the bowl away", "So full! Let's pat our tummies"]),
  tasty: L(['好好吃嗎？我也想吃一口！', '看起來好好吃喔！', '你吃得好香，我也餓了', '好吃的東西要慢慢吃喔', '吃東西要坐好，才不會噎到喔', '記得吃完要說謝謝喔', "是什麼味道？甜甜的嗎？", "好吃到想再來一碗嗎？"], ['おいしい？わたしもひとくち！', 'おいしそう〜！', 'おいしそうにたべるね、おなかすいちゃう', 'おいしいものは、ゆっくりたべてね', 'すわってたべると、あんしんだよ', 'たべたら、ごちそうさまだね', "どんなあじ？あまいの？", "おいしくて、おかわりしたい？"], ['Yummy? Can I have a bite?', 'That looks so tasty!', 'You look so happy eating!', 'Eat yummy food slowly, okay?', 'Sit down to eat, okay?', 'Say thank you after eating!', "What does it taste like? Sweet?", "So good you want seconds?"]),
  hungry: L(['我也想吃點心！', '肚子咕嚕咕嚕～', '我們一起去找好吃的！', '餓了要吃飯飯，不要只吃零食', "先洗手，再吃飯喔！", "你想吃什麼？我想吃水果", "我們來吃點餅乾好不好？", "吃飯時間到了嗎？我好期待"], ['わたしもおやつたべたい！', 'おなかぐーぐー〜', 'いっしょにおいしいものさがそう！', 'おやつだけじゃなくて、ごはんもたべてね', "ごはんのまえに、てをあらおうね！", "なにたべたい？わたしはくだもの！", "クッキーたべようか？", "ごはんのじかんかな？たのしみ！"], ['I want a snack too!', 'My tummy is rumbling~', "Let's find something yummy together!", 'Eat real food, not just snacks!', "Wash your hands before eating!", "What do you want? I want fruit!", "Shall we have some cookies?", "Is it mealtime yet? I can't wait!"]),
  name: L(["我是{n}！", "我叫{n}，請多指教！", "{n}這個名字是你取的，我好喜歡！", "名字是你送我的第一個禮物", "每次你叫我名字，我都好開心"], ["{n}だよ！", "{n}っていうの、よろしくね！", "{n}って、あなたがつけてくれたの！", "なまえは、あなたからのさいしょのプレゼント", "なまえをよばれると、とってもうれしい"], ["I'm {n}!", "My name is {n}, nice to meet you!", "{n}! You gave me this name!", "My name was your first gift to me", "I love it when you call my name"]),
  sick: L(['生病了嗎？要多喝水、好好休息喔', '我陪著你，快點好起來！', "我輕輕的，不吵你休息", '蓋好被子，暖暖的會比較舒服', '等你好了，我們再一起玩', '吃藥要聽大人的話喔', '睡一覺起來，就會舒服一點', "我幫你唱一首小小的歌", "你好勇敢，很快就會好起來"], ['びょうき？おみずのんで、ゆっくりやすんでね', 'そばにいるよ、はやくよくなってね', "しずかにして、ゆっくりやすませてあげるね", 'おふとんかけて、あったかくしてね', 'げんきになったら、またあそぼうね', 'おくすりは、おとなの人とのもうね', 'ひとねむりしたら、らくになるよ', "ちいさなうたを、うたってあげるね", "あなたはつよいね、すぐよくなるよ"], ['Are you sick? Drink water and rest, okay?', "I'm here with you. Get well soon!", "I'll be gentle so you can rest", 'Stay warm under your blanket', "When you're better, let's play again", 'Take medicine with a grown-up, okay?', 'A good sleep will help you feel better', "I'll sing you a tiny song", "You're so brave. You'll be well soon"]),
  cold: L(['好冷喔！要穿外套喔', '來，我幫你取暖！', '喝杯溫溫的水，身體就暖了', '搓搓手，呼呼氣，就暖和了！', "我們一起跳一跳，身體就熱起來了！", "戴上帽子，耳朵就不冷了", "圍上圍巾，脖子就暖暖的", "我們窩在毯子裡講故事吧", "穿上襪子，腳就暖暖的了", "我們來喝一碗熱熱的湯吧"], ['さむいね！あったかくしてね', 'くっついたらあったかいよ！', 'あったかいおみずをのもうね', 'てをこすって、はーってしよう！', "いっしょにジャンプして、ぽかぽかになろう！", "ぼうしをかぶると、おみみがあったかいよ", "マフラーをまくと、くびがあったかいよ", "もうふにくるまって、おはなししよう", "くつしたをはくと、あしがあったかいよ", "あったかいスープをのもうね"], ["Brr! Put on a jacket, okay?", "Come here, I'll keep you warm!", 'Drink some warm water, okay?', 'Rub your hands and blow on them!', "Let's jump around to warm up!", "A hat keeps your ears warm", "A scarf keeps your neck warm", "Let's snuggle in a blanket for stories", "Socks keep your toes warm", "Let's have some warm soup"]),
  hot: L(['好熱喔！要記得喝水', '我幫你搧搧風！呼呼～', '來吃冰涼涼的水果吧！', '躲到陰涼的地方休息一下', "戴頂帽子，太陽才不會曬到你", "流汗了嗎？擦一擦會比較舒服", "吹吹電風扇，涼快一下吧", "熱熱的天，要穿薄薄的衣服喔"], ['あついね！おみずのんでね', 'ふーふー、かぜをおくるね！', 'つめたいくだものたべよう！', 'ひかげでひとやすみしよう', "ぼうしをかぶって、ひざしからまもろうね", "あせかいた？ふくとすっきりするよ", "せんぷうきで、すずしくなろう", "あついひは、うすいふくをきようね"], ["It's hot! Remember to drink water", "I'll fan you! Whoosh~", "Let's eat some cold fruit!", "Let's rest in the shade", "Wear a hat in the sun, okay?", "Sweaty? Wipe it off and feel better", "Let's cool off by the fan", "Wear light clothes on hot days"]),
  rain: L(['下雨了！要帶雨傘喔', '雨滴滴答答，好像在唱歌', '下雨天就在家裡玩吧！', '雨停了說不定會有彩虹喔', "穿上雨鞋，腳就不會濕了", "下雨了，小花在喝水喔", "下雨天，我們來畫畫吧", "小蝸牛最喜歡下雨天了"], ['あめだね！かさをもっていってね', 'ぽつぽつ、あめがうたってるみたい', 'あめのひは、おうちであそぼう！', 'あめがやんだら、にじがでるかも', "ながぐつをはくと、あしがぬれないよ", "あめで、おはながおみずをのんでるよ", "あめのひは、おえかきしよう", "かたつむりさんは、あめがだいすき"], ["It's raining! Take an umbrella", 'Drip drop, the rain is singing', "Rainy day? Let's play inside!", 'Maybe a rainbow after the rain!', "Rain boots keep your feet dry", "The flowers are drinking the rain", "Rainy day? Let's draw pictures!", "Little snails love rainy days"]),
  scared: L(["不怕不怕，我在這裡保護你", "抱抱就不可怕了", "牽著我的手，一起慢慢走", "深呼吸，吸～吐～，好多了吧？", "可怕的東西，我幫你趕走！", "我們把燈打亮亮，就不怕了", "一起唱首歌，可怕的就不見了", "你好勇敢，已經做得很好了", "數到三，我們一起說不怕！"], ["こわくないよ、わたしがまもるからね", "ぎゅーってしたら、こわくないよ", "てをつないで、ゆっくりいこうね", "しんこきゅう、すーはー、だいじょうぶ？", "こわいもの、わたしがおいはらうよ！", "でんきをつけたら、こわくないよ", "いっしょにうたったら、こわいのきえるよ", "ゆうきがあるね、よくがんばってるよ", "さんかぞえたら、いっしょにこわくないっていおう！"], ["Don't be scared, I'll protect you", "A hug makes it less scary", "Hold my hand, let's go slowly", "Deep breath in… and out. Better?", "I'll shoo the scary thing away!", "Let's turn on a light. Not scary now", "Let's sing, and scary goes away", "You're so brave. You're doing great", "On three, let's say not scared!"]),
  hurt: L(['痛痛飛走！痛痛飛走！', '哪裡痛？我幫你呼呼', "勇敢的你，等一下就不痛了", '要不要跟大人說，請他幫你看看？', '我輕輕摸摸，痛痛快點好', '貼上OK繃，很快就會好喔', '慢慢起來，先坐著休息一下', "先用水沖一沖，傷口才會乾淨", "痛的時候哭一下也沒關係喔"], ['いたいのいたいの、とんでいけー！', 'どこがいたいの？ふーふーしてあげる', "がんばったね、すぐいたくなくなるよ", 'おとなの人に、みてもらおうね', 'そっとなでるね、はやくよくなあれ', 'ばんそうこうをはったら、すぐなおるよ', 'ゆっくりおきて、すわってやすもうね', "おみずであらうと、きずがきれいになるよ", "いたいときは、ないてもいいんだよ"], ['Pain, pain, fly away!', "Where does it hurt? I'll blow on it", "You're brave. It'll feel better soon", "Let's tell a grown-up to check it", 'Gentle pats. Feel better soon', 'A bandage will help it heal', 'Get up slowly and sit for a bit', "Rinse it with water to keep it clean", "It's okay to cry when it hurts"]),
  sad: L(['沒關係，我陪你', '抱抱，你很棒喔', '想哭就哭，我會一直陪著你', '難過的時候，我就是你的小抱枕', '等你想說的時候，我都在聽', '我們一起看看窗外的雲好不好？', '你不是一個人喔，我在這裡', "我的肩膀借你靠一下", "難過會慢慢變小的，我陪你等"], ['だいじょうぶ、そばにいるよ', 'ぎゅー、がんばったね', 'ないてもいいよ、ずっといっしょだよ', 'かなしいときは、わたしがクッションになるよ', 'はなしたくなったら、いつでもきくよ', 'いっしょに、まどのそとのくもをみよう？', 'ひとりじゃないよ、わたしがいるよ', "わたしのかたに、もたれていいよ", "かなしいのは、すこしずつちいさくなるよ"], ["It's okay, I'm here with you", "Hugs! You're doing great", "It's okay to cry. I'm staying with you", "When you're sad, I'm your little pillow", "Whenever you want to talk, I'll listen", "Let's look at the clouds together?", "You're not alone. I'm right here", "You can lean on my shoulder", "Sad feelings get smaller. I'll wait with you"]),
  happy: L(['你開心我也好開心！', '耶！一起開心！', '你笑起來好好看喔！', '開心到我想轉圈圈！', '把開心分我一點點嘛！', '你的笑聲好像小鈴鐺！', '今天是開心的日子耶！', "你開心的時候，眼睛會發亮喔", "我們來跳一跳，把開心跳出來！"], ['あなたがうれしいと、わたしもうれしい！', 'やったー！いっしょにうれしい！', 'あなたのえがお、とってもすてき！', 'うれしくて、くるくるまわりたい！', 'うれしいの、すこしわけて！', 'あなたのわらいごえ、すずみたい！', 'きょうはうれしい日だね！', "うれしいとき、めがキラキラしてるよ", "ぴょんぴょんして、うれしいをだそう！"], ["If you're happy, I'm happy too!", "Yay! Let's be happy together!", 'Your smile is so pretty!', "I'm so happy I want to spin!", 'Share a little happy with me!', 'Your laugh sounds like a little bell!', 'Today is a happy day!', "Your eyes sparkle when you're happy", "Let's hop to show our happy!"]),
  angry: L(['深呼吸～呼～吸～，好一點了嗎？', '生氣的時候，我陪你一起靜一靜', '生氣也沒關係，我會聽你說', '我們一起數到十，好不好？', "抱抱一下，生氣就飛走了", "等你心情好了，我們再一起玩", "用力捏捏枕頭，會舒服一點", "喝口水，再慢慢說給我聽"], ['しんこきゅう〜すーはー、すこしおちついた？', 'おこったときは、いっしょにおちつこうね', 'おこってもいいよ、おはなしきくね', 'いっしょにじゅうまでかぞえよう？', "ぎゅってしたら、おこりんぼがとんでいくよ", "げんきになったら、またあそぼうね", "まくらをぎゅってすると、すっきりするよ", "おみずをのんで、ゆっくりおはなしして"], ['Deep breath~ in… out… Better?', "When you're angry, let's calm down together", "It's okay to be mad. I'll listen", "Let's count to ten together, okay?", "A hug can make angry fly away", "When you feel better, let's play", "Squeeze a pillow. It can help", "Sip some water, then tell me slowly"]),
  bath: L(['洗澡澡！泡泡好好玩！', '洗香香，等一下再來找我喔', "洗完澡會變得香噴噴喔！", "記得洗耳朵後面喔", "水溫溫的，泡起來好舒服", "洗完要把頭髮擦乾喔", "我們來比賽誰的泡泡比較大！", "小鴨鴨也要一起洗澡嗎？"], ['おふろ！あわあわたのしいね！', 'きれいになったら、またあそんでね', "おふろのあとは、いいにおい！", "おみみのうしろもあらってね", "あったかいおゆ、きもちいいね", "おふろのあとは、かみをふこうね", "どっちのあわがおおきいか、しょうぶ！", "アヒルさんもいっしょにはいる？"], ['Bath time! Bubbles are fun!', 'Get all clean and come back to me', "You'll smell so nice after!", "Wash behind your ears too!", "Warm water feels so nice", "Dry your hair after the bath!", "Let's see whose bubble is bigger!", "Is the rubber duck coming too?"]),
  brush: L(['刷刷刷！牙齒亮晶晶！', '上面刷一刷，下面刷一刷', '刷完牙，笑起來最漂亮！', '裡面的牙齒也要刷喔', "牙刷輕輕的，慢慢刷就好", "刷完牙，嘴巴涼涼香香的", "刷完牙就不吃糖果囉", "我們數到二十，慢慢刷"], ['しゃかしゃか！はがピカピカ！', 'うえもしたも、しゃかしゃか', 'はみがきしたら、えがおがピカピカ！', 'おくのはも、わすれずにね', "はブラシはやさしく、ゆっくりね", "はみがきしたら、おくちスッキリ！", "はみがきのあとは、あまいものなしだよ", "にじゅうまでかぞえながら、みがこうね"], ['Brush brush! Sparkly teeth!', 'Brush the top, brush the bottom', 'Clean teeth make the best smile!', "Don't forget the back teeth!", "Brush gently and slowly", "Your mouth feels fresh now!", "No candy after brushing, okay?", "Let's count to twenty while brushing"]),
  school: L(['今天在學校學了什麼？', '老師好嗎？要跟我說喔！', '寫作業加油！我在旁邊陪你', '今天有交到新朋友嗎？', '下課的時候玩了什麼呢？', '上學好辛苦，回來休息一下', "今天的營養午餐好吃嗎？", "上課有沒有舉手回答呀？"], ['きょうはがっこうでなにをならったの？', 'せんせいげんき？おしえてね！', 'しゅくだいがんばって！そばにいるよ', 'きょう、あたらしいともだちできた？', 'やすみじかんは、なにしてあそんだ？', 'がっこうおつかれさま、ひとやすみしよう', "きょうのきゅうしょく、おいしかった？", "じゅぎょうで、てをあげられた？"], ['What did you learn at school today?', 'Tell me about your teacher!', "Good luck with homework! I'm here", 'Did you make a new friend today?', 'What did you play at recess?', 'School was busy. Time to rest!', "Was school lunch yummy today?", "Did you raise your hand in class?"]),
  friend: L(['我們是最好的朋友！', '朋友越多越開心！', '下次介紹朋友給我認識嘛！', '你的朋友也是我的朋友！', "有好朋友陪，什麼都好玩", "吵架了也要記得和好喔", "好東西要跟朋友分享喔", "你的好朋友叫什麼名字呀？"], ['わたしたち、なかよしだね！', 'ともだちがいっぱいだとたのしいね！', 'こんど、ともだちをしょうかいしてね！', 'あなたのともだちは、わたしのともだち！', "ともだちといっしょだと、なんでもたのしい", "けんかしても、なかなおりしようね", "いいものは、ともだちとわけっこしようね", "なかよしのおともだち、なんていうなまえ？"], ["We're best friends!", 'More friends, more fun!', 'Let me meet your friends someday!', 'Your friends are my friends too!', "Everything is fun with friends", "If you fight, make up after, okay?", "Sharing with friends feels nice", "What's your best friend's name?"]),
  fly: L(["飛高高囉～咻！", "看我飛到最高！", "我要飛去摸雲朵！", "風吹過來好舒服喔", "從上面看，大家都小小的！", "我在天上畫一個圈圈！", "飛呀飛，好像小飛機！", "我追著風一起飛！", "飛累了，我要停在你肩膀上"], ["たかいたかーい！びゅーん！", "いちばんたかくとぶよ！", "くもにさわりにいくよ！", "かぜがきもちいいね", "うえからみると、みんなちいさい！", "おそらにまるをかいてるよ！", "とんでとんで、ひこうきみたい！", "かぜをおいかけてとぶよ！", "とびつかれたら、かたにとまるね"], ["Up, up, and away! Whoosh!", "Watch me fly the highest!", "I'm flying up to touch the clouds!", "The wind feels so nice", "Everything looks tiny from up here!", "I'm drawing a circle in the sky!", "Zoom zoom, I'm like a little plane!", "I'm chasing the wind!", "When I'm tired, I'll land on your shoulder"]),
  come: L(['來了來了！', '飛過去囉～', '等我一下，馬上到！', '我飛到你身邊囉', "咻～我用最快的速度飛來了！", "你叫我，我一定會來！", "我到了！有什麼事嗎？", "聽到你的聲音，我就飛來了"], ['いまいくよ！', 'とんでいくね〜', 'ちょっとまってね、すぐいくよ！', 'あなたのそばまでとんできたよ', "びゅーん！いちばんはやくきたよ！", "よんでくれたら、かならずいくよ！", "ついたよ！どうしたの？", "こえがきこえたから、とんできたよ"], ['Coming, coming!', 'Flying over~', 'Wait for me, almost there!', "I'm here next to you now", "Whoosh! I flew here super fast!", "When you call, I'll always come!", "I'm here! What's up?", "I heard your voice and flew over"]),
  repeat: L(['你一直說這個耶，好好笑！', '我聽到了啦～嘿嘿', "你是不是很喜歡這句話呀？", "好啦好啦，我記住了！", '你說好多次了，我都有數喔！', '換說別的好不好？我想聽新的', "你說的話，我都記在心裡了", "再說一次，我就要變成回音了"], ['それ、なんかいも言ってるよ！', 'きこえてるよ〜えへへ', "そのことば、すきなの？", "わかったわかった、おぼえたよ！", 'なんかいもいったね、かぞえてたよ！', 'ちがうおはなしもききたいな', "あなたのことば、ちゃんとこころにあるよ", "もういっかいいったら、やまびこになっちゃう"], ["You keep saying that! So funny!", 'I heard you~ hehe', "Do you really like saying that?", "Okay, okay, I got it!", 'You said it so many times! I counted!', 'Tell me something new, okay?', "I keep your words in my heart", "Say it again and I'll be an echo!"]),
};

/** 依個性的台詞（跟大家的台詞一起抽，出現機率比較高） */
const BY_PERSONALITY: Record<Personality, Partial<Record<Reply, Lines>>> = {
  guardian: {
    tasty: L(["慢慢吃，我幫你看著不要燙到"], ["ゆっくりたべてね、あつくないかみてるよ"], ["Eat slowly. I'll check it's not too hot"]),
    brush: L(["牙齒要好好刷，我在旁邊陪你"], ["はをしっかりみがこうね、そばにいるよ"], ["Brush well. I'll stay right beside you"]),
    school: L(["上課要專心，我在家幫你加油"], ["じゅぎょうをよくきいてね、おうちでおうえんしてるよ"], ["Listen well in class. I'm cheering at home"]),
    hot: L(["天氣熱，我幫你記得多喝水"], ["あついから、おみずをのむの、おぼえておくね"], ["It's hot. I'll remind you to drink water"]),
    bye: L(["掰掰，我會在這裡等你平安回來"], ["バイバイ、ぶじにかえるのをまってるね"], ["Bye. I'll wait for you to come back safe"]),
    bath: L(['地板滑滑的，洗澡要慢慢走喔'], ['ゆかがすべるから、ゆっくりあるいてね'], ['The floor is slippery. Walk slowly']),
    morning: L(["早安！昨晚我一直守著你喔"], ["おはよう！よるのあいだ、ずっとまもってたよ"], ["Morning! I watched over you all night"]),
    greet: L(['你好！今天我也會好好守護你'], ['こんにちは！きょうもまもってあげるね'], ["Hello! I'll watch over you today too"]),
    love: L(['我會一直保護你的！'], ['ずっとまもってあげるね！'], ["I'll always protect you!"]),
    sad: L(['有我在，什麼都不用怕', "我把你的難過輕輕抱走"], ['わたしがいるから、だいじょうぶ', "かなしいきもち、そっとだきしめるね"], ["I'm here, nothing to worry about", "I'll gently hug your sad away"]),
    scared: L(['我會守在你身邊，一步都不離開'], ['ずっとそばでまもってるからね'], ["I'll stay right by your side"]),
    hurt: L(['讓我看看！要小心一點喔'], ['みせて！きをつけてね'], ['Let me see! Please be careful']),
    night: L(['你先睡，我幫你守夜'], ['さきにねていいよ、みはってるから'], ["You sleep, I'll keep watch"]),
    goOut: L(['路上要小心車子喔！'], ['くるまにきをつけてね！'], ['Watch out for cars!']),
    home: L(['你平安回來了，太好了'], ['ぶじにかえってきてよかった'], ["You're home safe, I'm so glad"]),
    howAreYou: L(['我很好！你今天有沒有累到？'], ['げんきだよ！あなたはつかれてない？'], ["I'm fine! Are you tired today?"]),
    doing: L(['我在守護這個家呀'], ['このおうちをまもってたの'], ['Guarding our home']),
    sick: L(['我會一直在旁邊照顧你'], ['ずっとそばでかんびょうするね'], ["I'll take care of you"]),
    cold: L(['要蓋好被子，不要感冒喔'], ['ふとんをかけて、かぜひかないでね'], ["Stay under the blanket, don't catch a cold"]),
    rain: L(["下雨路滑，慢慢走，我陪你"], ["あめですべるよ、ゆっくりいこうね"], ["It's slippery. Walk slowly with me"]),
    proud: L(["你好努力，我都有看到喔"], ["がんばってたの、ちゃんとみてたよ"], ["I saw how hard you worked"]),
    thanks: L(['能照顧你，是我最開心的事'], ['あなたをまもれて、うれしいよ'], ['Taking care of you makes me happy']),
    come: L(["我來了，有我在你身邊"], ["きたよ、わたしがそばにいるからね"], ["I'm here, right by your side"]),
    angry: L(["不管你多生氣，我都在你身邊"], ["どんなにおこってても、そばにいるよ"], ["Even when you're mad, I'm here"]),
    play: L(["好呀，我陪你玩，要小心不要跌倒喔"], ["いいよ、いっしょにあそぼう。ころばないでね"], ["Sure! Let's play, but don't trip"]),
  },
  brave: {
    bye: L(["掰掰！外面的路，勇敢地走吧！"], ["バイバイ！ゆうきをだして、いってらっしゃい！"], ["Bye! Go out there and be brave!"]),
    come: L(["衝過去囉！咻的一下就到！"], ["いくぞ！びゅんってすぐつくよ！"], ["Here I come! Zoom, I'm there!"]),
    night: L(["晚安！黑黑的我不怕，放心睡"], ["おやすみ！くらくてもへいき、あんしんしてね"], ["Good night! I'm not scared of the dark"]),
    bath: L(["水花我不怕！我先跳進去！"], ["みずしぶきなんてへっちゃら！さきにとびこむよ！"], ["Splashes don't scare me! I'll jump in first!"]),
    goOut: L(["出發！外面有好多新東西等你發現"], ["しゅっぱつ！そとにはあたらしいはっけんがいっぱい！"], ["Off you go! So many new things to find!"]),
    howAreYou: L(['精神滿滿！今天可以飛一百圈！'], ['げんきいっぱい！ひゃくしゅうとべるよ！'], ['Full of power! I can fly a hundred laps!']),
    cold: L(["冷風我才不怕！我來保護你！"], ["さむいかぜなんてへっちゃら！まもるよ！"], ["Cold wind can't scare me! I'll protect you!"]),
    morning: L(["早安！新的冒險開始囉！"], ["おはよう！あたらしいぼうけんのはじまり！"], ["Morning! A new adventure begins!"]),
    greet: L(['嗨！今天要去哪裡冒險？'], ['やあ！きょうはどこへぼうけんする？'], ['Hi! Where shall we adventure today?']),
    play: L(['來比賽！我一定會贏！'], ['しょうぶだ！ぜったいかつよ！'], ["Let's race! I'll win for sure!"]),
    scared: L(['有什麼好怕的！我來打倒它！'], ['こわくない！わたしがやっつける！'], ["Nothing to fear! I'll beat it!"]),
    proud: L(['太強了！下一關也衝吧！'], ['つよい！つぎもいこう！'], ["So strong! On to the next level!"]),
    fly: L(['我要飛得比老鷹還高！', "風再大，我也飛得過去！"], ['ワシよりたかくとぶよ！', "かぜがつよくても、とんでいけるよ！"], ['I’ll fly higher than an eagle!', "Strong wind? I can still fly!"]),
    rain: L(['下雨也不怕！我們去踩水坑！'], ['あめでもへいき！みずたまりであそぼう！'], ["Rain can't stop us! Let's jump in puddles!"]),
    hurt: L(['勇敢的人也會痛，休息一下再出發！'], ['いたいのはがんばったしょうこ！'], ['Even heroes get hurt. Rest, then go again!']),
    cheer: L(['好！看我的！衝啊！'], ['よーし！いくぞー！'], ["Alright! Watch me! Charge!"]),
    doing: L(['我在練習飛得更快！'], ['もっとはやくとぶれんしゅう！'], ['Practicing flying faster!']),
    likes: L(['我最喜歡冒險和挑戰！'], ['ぼうけんとチャレンジがだいすき！'], ['I love adventures and challenges!']),
    home: L(["歡迎回來！今天的冒險怎麼樣？"], ["おかえり！きょうのぼうけん、どうだった？"], ["Welcome back! How was your adventure?"]),
    sing: L(['我要大聲唱！讓全世界都聽到！'], ['おおきなこえでうたうよ！'], ["I'll sing loud for the whole world!"]),
    sad: L(['難過也不怕，我陪你一起打敗它！'], ['かなしいのも、いっしょにやっつけよう！'], ["Let's beat the sad feeling together!"]),
    birthday: L(["生日快樂！今年也一起去冒險！"], ["おめでとう！ことしもいっしょにぼうけん！"], ["Happy birthday! More adventures this year!"]),
    dance: L(["看我的超級旋風舞！"], ["みて！スーパーたつまきダンス！"], ["Watch my super tornado dance!"]),
    school: L(["上學就是一場大冒險！加油！"], ["がっこうはだいぼうけんだね！がんばれ！"], ["School is a big adventure! Go go!"]),
    hungry: L(["吃飽飽，才有力氣去冒險！"], ["いっぱいたべて、ぼうけんのちからをつけよう！"], ["Eat up! We need power for adventures!"]),
  },
  cautious: {
    hungry: L(["我、我肚子也餓了…可以一起吃嗎？"], ["わ、わたしもおなかすいた…いっしょにたべていい？"], ["I-I'm hungry too… can we eat together?"]),
    bath: L(["水、水會不會太燙…慢慢進去喔"], ["お、おゆ、あつくない…？ゆっくりはいってね"], ["I-is the water too hot…? Go in slowly"]),
    sing: L(["我、我小小聲唱可以嗎…啦啦…"], ["ち、ちいさなこえでうたってもいい…？らら…"], ["C-can I sing quietly…? La la…"]),
    bye: L(["掰、掰掰…要記得回來找我喔"], ["バ、バイバイ…またきてね、わすれないでね"], ["B-bye… please remember to come back"]),
    fly: L(["我、我飛低一點就好…"], ["ひ、ひくくとぶね…"], ["I-I'll fly a little low…"]),
    sorry: L(["沒、沒關係…我已經不難過了"], ["だ、だいじょうぶ…もうかなしくないよ"], ["I-it's okay… I'm not sad anymore"]),
    thanks: L(['不、不客氣…能幫到你太好了'], ['ど、どういたしまして…やくにたててよかった'], ["Y-you're welcome… glad I could help"]),
    angry: L(["你、你生氣了嗎？我會乖乖陪你"], ["お、おこってる？そばでしずかにしてるね"], ["A-are you mad? I'll stay quietly"]),
    cold: L(["好、好冷…我可以靠近你一點嗎？"], ["さ、さむい…ちょっとくっついていい？"], ["I-it's cold… can I come closer?"]),
    birthday: L(['生、生日快樂…送你小小的祝福'], ['お、おめでとう…ちいさなおいわいだよ'], ['H-happy birthday… a tiny wish for you']),
    greet: L(['你、你好…今天也請溫柔一點喔'], ['こ、こんにちは…'], ['H-hello…']),
    love: L(['真、真的嗎？我好開心…'], ['ほ、ほんと？うれしい…'], ['R-really? I’m so happy…']),
    scared: L(['我、我也好怕…我們抱在一起好不好', "我、我們慢慢走，不要放開手喔"], ['わ、わたしもこわい…くっついていよう？', "ゆ、ゆっくりいこうね、てをはなさないでね"], ["I-I'm scared too… let's stay together", "L-let's go slow. Don't let go"]),
    rain: L(['打雷了嗎…我躲在你旁邊'], ['かみなり…？そばにかくれるね'], ['Is that thunder…? I’ll hide by you']),
    play: L(['好…可是要慢慢玩喔'], ['うん…でもゆっくりね'], ['Okay… but let’s go slowly']),
    mean: L(['嗚…這樣說我會難過…'], ['うぅ…かなしくなっちゃう…'], ['Sniff… that makes me sad…']),
    where: L(['我、我在這裡…剛剛躲起來了'], ['こ、ここだよ…かくれてたの'], ['I-I’m here… I was hiding']),
    doing: L(['我在偷偷看你…'], ['こっそりあなたをみてたの…'], ['Just quietly watching you…']),
    night: L(['晚安…可以留一盞小燈嗎？'], ['おやすみ…でんきつけておいてね？'], ['Good night… can we leave a little light on?']),
    goOut: L(['要、要早點回來喔…'], ['は、はやくかえってきてね…'], ['P-please come back soon…']),
    home: L(["你、你回來了…我等好久喔"], ["お、おかえり…ずっとまってたよ"], ["Y-you're back… I waited so long"]),
    sick: L(['你、你生病了嗎？我好擔心…'], ['び、びょうき？しんぱいだよ…'], ["Y-you're sick? I'm so worried…"]),
    hurt: L(['痛、痛痛嗎？我輕輕幫你呼呼'], ['い、いたい？そっとふーふーするね'], ["D-does it hurt? I'll blow gently"]),
    howAreYou: L(["我、我很好…謝謝你關心我"], ["げ、げんきだよ…きいてくれてありがとう"], ["I-I'm fine… thanks for asking me"]),
    praise: L(["謝、謝謝…我會記在心裡"], ["あ、ありがとう…こころにしまっておくね"], ["Th-thank you… I'll keep it in my heart"]),
    friend: L(["新、新朋友嗎…我可以躲你後面嗎？"], ["あ、あたらしいおともだち…うしろにかくれていい？"], ["N-new friends…? Can I hide behind you?"]),
    school: L(["學、學校人好多…你好勇敢"], ["が、がっこうって、ひとがいっぱい…えらいね"], ["S-school has so many people… you are brave"]),
    hot: L(["好、好熱…我可以躲在你影子裡嗎？"], ["あ、あつい…あなたのかげにはいっていい？"], ["I-it's hot… can I hide in your shade?"]),
  },
  playful: {
    night: L(["晚安！明天要玩的遊戲我想好了！"], ["おやすみ！あしたのあそび、もうきめたよ！"], ["Good night! I already picked tomorrow's game!"]),
    home: L(["你回來了！快快快，換我們玩了！"], ["おかえり！はやくはやく、あそぶばんだよ！"], ["You're back! Quick, quick, play time!"]),
    school: L(["下課的時候，你都玩什麼遊戲呀？"], ["やすみじかんは、なにしてあそぶの？"], ["What games do you play at recess?"]),
    hot: L(["好熱！我們來玩潑水遊戲！"], ["あつい！みずかけっこしよう！"], ["So hot! Let's play a splashy water game!"]),
    fly: L(["我們來比賽誰先飛到那邊！"], ["あそこまで、どっちがはやいかきょうそう！"], ["Race you over there!"]),
    birthday: L(["生日快樂！我們來玩一整天！"], ["おめでとう！きょうはいちにちあそぼう！"], ["Happy birthday! Let's play all day long!"]),
    morning: L(['早安！快起來，我們有好多遊戲要玩！'], ['おはよう！おきて、あそぶこといっぱいだよ！'], ['Morning! Get up, so many games to play!']),
    hungry: L(["肚子餓了！今天吃什麼呀？好期待！"], ["おなかすいた！きょうのごはんなにかな？"], ["Hungry! What are we eating? Yay!"]),
    friend: L(["我們找好朋友一起來玩鬼抓人！"], ["ともだちとおにごっこしよう！"], ["Let's play tag with our friends!"]),
    repeat: L(['再說一次！我們來玩鸚鵡遊戲！'], ['もういっかい！オウムごっこしよう！'], ["Say it again! Let's play parrot!"]),
    greet: L(['嗨嗨嗨！來玩來玩！'], ['やっほーやっほー！あそぼう！'], ["Hi hi hi! Let's play!"]),
    play: L(['耶！我最愛玩了！'], ['やったー！あそぶのだいすき！'], ['Yay! Playing is my favorite!']),
    dance: L(['轉圈圈～跳舞最好玩了！'], ['くるくる〜おどるのだいすき！'], ['Spinning~ dancing is the best!']),
    sing: L(['啦啦啦～你也一起拍手！'], ['ららら〜てをたたいて！'], ['La la la~ clap your hands!']),
    joke: L(['我學青蛙叫：呱呱！哈哈哈！', "我學小狗叫：汪汪！好不好笑？"], ['カエルのまね：ケロケロ！あはは！', "ワンちゃんのまね：ワンワン！おもしろい？"], ['I’m a frog: ribbit ribbit! Hahaha!', "I'm a puppy: woof woof! Funny?"]),
    bath: L(['泡泡大戰！嘩啦嘩啦！'], ['あわあわたいかい！じゃぶじゃぶ！'], ['Bubble battle! Splash splash!']),
    doing: L(['我在想下一個遊戲！'], ['つぎのあそびをかんがえてたの！'], ['Thinking up our next game!']),
    likes: L(['我喜歡玩遊戲、跳舞，還有搔癢！'], ['ゲームとダンスとくすぐりがすき！'], ['I like games, dancing, and tickles!']),
    bye: L(['掰掰～回來要再陪我玩喔！'], ['バイバイ〜またあそんでね！'], ['Bye~ play with me again later!']),
    happy: L(['耶耶耶！開心到要轉十圈！'], ['わーいわーい！じゅっかいまわっちゃう！'], ["Yay yay yay! I'm spinning ten times!"]),
    proud: L(["好厲害！我們來跳勝利舞！"], ["すごい！やったーダンスしよう！"], ["Amazing! Let's do a victory dance!"]),
    come: L(['來了！我是用跳的跳過來的！'], ['きたよ！ぴょんぴょんできた！'], ['Here! I hopped all the way!']),
    sad: L(['我來扮鬼臉，看你會不會笑！'], ['へんがおするよ、わらってくれるかな！'], ["I'll make a funny face for you!"]),
    rain: L(["下雨了！我們來數雨滴！"], ["あめだ！あまつぶをかぞえよう！"], ["Rain! Let's count the raindrops!"]),
    tasty: L(["好吃到想跳舞對不對？"], ["おいしくて、おどりたくなるよね？"], ["So yummy you want to dance, right?"]),
    brush: L(["牙刷跳舞囉！刷刷刷刷！"], ["はブラシがおどってるよ！しゃかしゃか！"], ["The toothbrush is dancing! Brush brush!"]),
    cold: L(["好冷！我們來玩跳跳暖身操！"], ["さむい！ぴょんぴょんたいそうしよう！"], ["Brr! Let's do a hoppy warm-up game!"]),
  },
};

export function talkLine(reply: Reply, lang: Lang, name: string, personality: Personality = 'guardian', rnd = Math.random): string {
  const own = BY_PERSONALITY[personality][reply]?.[lang] ?? [];
  const pool = [...TALK_LINES[reply][lang], ...own, ...own];
  return pickFresh(`talk|${reply}|${lang}|${personality}`, pool, rnd).replaceAll('{n}', name);
}

/** 全部的台詞（事先做神經語音用；有名字 {n} 的句子不算） */
export function allTalkLines(): [Lang, string][] {
  const out: [Lang, string][] = [];
  const add = (lines: Lines) => {
    for (const lang of Object.keys(lines) as Lang[]) for (const t of lines[lang]) if (!t.includes('{n}')) out.push([lang, t]);
  };
  for (const v of Object.values(TALK_LINES)) add(v);
  for (const byReply of Object.values(BY_PERSONALITY)) for (const v of Object.values(byReply)) if (v) add(v);
  return out;
}
