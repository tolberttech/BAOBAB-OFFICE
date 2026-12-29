import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ease, languageOf, proof, sentences, type Lang } from '../src/proof/index.ts';

/** The text after taking the first piece of advice everywhere. */
const mend = (s: string, lang: Lang, formal = false) => { let out = s; for (const h of proof(s, lang).filter((x) => x.better.length && (formal || x.rule !== 'formal') ).reverse()) out = out.slice(0, h.from) + h.better[0] + out.slice(h.to); return out; };
const plain = (s: string) => s.replaceAll('’', "'"), pairs = (lang: Lang, all: string, formal = false) => { for (const l of all.trim().split('\n')) { const [bad, good] = l.trim().split(' => ') as [string, string]; assert.equal(plain(mend(bad, lang, formal)), plain(good), bad); if (!formal) assert.equal(mend(good, lang), good, `again: ${good}`); } };
const fine = (lang: Lang, all: string) => { for (const l of all.trim().split('\n').map((x) => x.trim())) assert.deepEqual(proof(l, lang).filter((h) => h.rule !== 'formal').map((h) => `${h.rule}: ${l.slice(h.from, h.to)}`), [], l); };

test('English mistakes are found and mended', () => pairs('en', `
  The the farmers came. => The farmers came.
  She bought a orange and an mango. => She bought an orange and a mango.
  It takes a hour to reach an university. => It takes an hour to reach a university.
  You could of told me. => You could have told me.
  Their is no water left. => There is no water left.
  The cow lost it's own calf. => The cow lost its own calf.
  Its a good harvest. => It's a good harvest.
  Maize is cheaper then the rice. => Maize is cheaper than the rice.
  We must not loose hope. => We must not lose hope.
  I recieved the payement. => I received the payment.
  Seperate rooms are availble. => Separate rooms are availble.
  He gave us many informations. => He gave us much information.
  How much people came? => How many people came?
  The amount of students grew. => The number of students grew.
  We waited three day before the rain. => We waited three days before the rain.
  He don't know. => He doesn't know.
  They was late. => They were late.
  She have two sons. => She has two sons.
  We has a plan. => We have a plan.
  People is waiting. => People are waiting.
  There is many reasons. => There are many reasons.
  He did not went home. => He did not go home.
  She has went home. => She has gone home.
  I am agree with you. => I agree with you.
  He can goes now. => He can go now.
  You must to pay. => You must pay.
  I am looking forward to hear from you. => I am looking forward to hearing from you.
  We discussed about the price. => We discussed the price.
  Despite of the rain we went. => Despite the rain we went.
  I have lived here since 3 years. => I have lived here for 3 years.
  This one is more better. => This one is better.
  We meet on monday in ghana. => We meet on Monday in Ghana.
  My brother and i went. => My brother and I went.
  The rain stopped. then we left. => The rain stopped. Then we left.
  Bring rice , beans and oil . => Bring rice, beans and oil.
  Bring rice,beans and oil. => Bring rice, beans and oil.
  Two  spaces are one too many. => Two spaces are one too many.
  We sold it,, then left. => We sold it, then left.
  THE THE MARKET IS OPEN. => THE MARKET IS OPEN.
  We met in order to talk. => We met to talk.
  In order to talk, we met. => To talk, we met.
  They utilised old sacks. => They used old sacks.`));
test('right English is left alone', () => fine('en', `
  I had had enough, and I know that that is true.
  An hour is a unit; a European, a one-day visit, a Ugandan and an heir.
  An 8-year-old took a 10-day trip on an 11 o'clock bus with an 80 kg bag and a 100 kg sack.
  She has an MBA, an SMS from an NGO, a UN pass and a UNESCO badge.
  Vitamin A is good, and a and b are letters.
  Let him have it. Does she have it? I suggest that he go. If it have none, so be it.
  You and I are friends. What we want is peace.
  They went to Lagos and came back. I used to go there.
  Its colour is red. Its difficult parts are over. Your welcome speech was good.
  If it is wet, then go home. It got better then.
  Dr. Mensah and Mr. Okoro met at approx. five.
  See www.example.com, write to ama@example.com or open notes.docx now.
  The people of Accra are kind. The number of people is large.
  He is married with two children. The request for help came late.
  Is it a) red, b) blue or c) green? I am glad :) really.
  They ate chicken (with rice) and [some] fish.
  It costs 1,000.50 and starts at 10:30.
  He was in Mali in May. Will you march in March?
  The will to win is strong. She might, too.
  How many people have you seen? Bye bye!`));
test('French mistakes are found and mended', () => pairs('fr', `
  Le le marché est ouvert. => Le marché est ouvert.
  Je ai vu que il pleut. => J’ai vu qu’il pleut.
  Beaucoup de eau et la école. => Beaucoup d’eau et l’école.
  Je ne sais pas si il vient. => Je ne sais pas s’il vient.
  C'est ma amie Awa. => C'est mon amie Awa.
  Il va à le marché. => Il va au marché.
  Le prix de les tomates monte. => Le prix des tomates monte.
  Il à mangé. => Il a mangé.
  Ils a mangé. => Ils ont mangé.
  Il sont partis. => Ils sont partis.
  Sa va bien. => Ça va bien.
  Ses est vrai. => C’est vrai.
  Si j'aurais su, je serais venu. => Si j'avais su, je serais venu.
  Si vous seriez là, ce serait bien. => Si vous étiez là, ce serait bien.
  Malgré que ce soit loin, il vient. => Bien que ce soit loin, il vient.
  Parmis les élèves, un language simple. => Parmi les élèves, un langage simple.
  Nous venons le Lundi 3 Mars. => Nous venons le lundi 3 mars.
  Il vient en Janvier. => Il vient en janvier.
  Il pleut. le champ est mouillé. => Il pleut. Le champ est mouillé.
  Voulez-vous du riz? => Voulez-vous du riz\u202f?
  Du riz , des haricots. => Du riz, des haricots.
  C'est à dire demain. => C'est-à-dire demain.
  Ce homme parle. => Cet homme parle.
  Les gens est partis. => Les gens sont partis.
  Nous plantons dans le but de vendre. => Nous plantons pour vendre.`));
test('right French is left alone', () => fine('fr', `
  Nous nous sommes levés tôt, et vous vous reposez.
  Le onze mars, le oui l’emporte. La une du journal est belle.
  Il commence à le faire et refuse de les prendre. Il finit de le lire.
  Puis-je entrer\u202f? Donne-le à Awa. Dois-je aller là-bas\u202f?
  Le héros et la haine, le haricot et la hache.
  Pense-t-il à moi\u202f? Est-il à la maison\u202f? Il est à Dakar.
  Je me demande si vous seriez d’accord. Je ne sais pas si je pourrais venir.
  Le yaourt et la yole\u00a0; de A à Z.
  Il a peur, elle a faim, on a soif, tu as raison.
  Ce à quoi je pense est simple. Cela dépend de elle-même.
  Rendez-vous à 10:30, au 3 rue des Jardins.
  Sa voiture est à lui. Ça va. Ses enfants sont là.
  Le Mardi gras est une fête. Lundi, nous partons.
  C’est «\u00a0bien\u00a0» (très bien).
  La plupart des élèves sont là. Quant à moi, je reste.`.replace('Cela dépend de elle-même', 'Cela dépend d’elle-même')));
test('other languages keep their own ways', () => {
  fine('other', `
    Ó ń lọ díẹ̀ díẹ̀, kíákíá ni wọ́n dé.
    Haraka haraka haina baraka, pole pole ndio mwendo.
    I a an a the the.`); assert.equal(mend('Habari , rafiki  yangu.', 'other'), 'Habari, rafiki yangu.');
});
test('style: long sentences, the same beginning, the passive, and formal letters', () => {
  const long = `We walked ${'and walked along the road '.repeat(8)}home.`; assert.deepEqual(proof(long, 'en').map((h) => [h.rule, h.from, h.to]), [['long', 0, long.length]]);
  assert.deepEqual(proof('We came home. We ate rice. We went out.', 'en').map((h) => [h.rule, h.from]), [['begin', 27]]); const p = 'The field was ploughed by my brother.', [h] = proof(p, 'en'); assert.equal(h!.rule, 'passive'); assert.equal(p.slice(h!.from, h!.to), 'was ploughed by my'); assert.deepEqual(h!.better, []);
  pairs('en', `I can't come and we won't ask. => I cannot come and we will not ask.
    It's a pity, they're late. => It is a pity, they are late.`, true); pairs('fr', 'Ça suffit, du coup je pars. => Cela suffit, donc je pars.', true);
});
test('places stay true: a picture, a curly apostrophe, and advice that keeps it', () => {
  const s = 'Look \ufffc at a apple, he don’t care'; assert.deepEqual(proof(s, 'en').map((h) => [s.slice(h.from, h.to), h.better[0]]), [['a', 'an'], ['he don’t', 'he doesn’t']]);
});
test('the language is told by small words, sentences know abbreviations, and ease is counted', () => {
  assert.equal(languageOf('The farmers of the valley planted maize before the rain.'), 'en'); assert.equal(languageOf('Les agriculteurs de la vallée ont planté le maïs avant la pluie.'), 'fr'); assert.equal(languageOf('Wakulima wa bonde walipanda mahindi kabla ya mvua kunyesha sana mwaka huu shambani kwao'), 'other'); assert.equal(languageOf('Harvest 2026'), null);
  assert.equal(sentences('Dr. Mensah came. He sat down, e.g. here. “Good!” she said.').length, 3); const easy = ease([{ text: 'The cat sat on the mat. The dog ran to the man. '.repeat(10), lang: 'en' }]), hard = ease([{ text: 'Institutional responsibility necessitates comprehensive administrative accountability throughout participating organisations. '.repeat(12), lang: 'en' }]);
  assert.deepEqual([easy.words, easy.sentences, easy.length], [120, 20, 6]); assert.ok(easy.score! > 90); assert.ok(hard.score! < 10); const fr = ease([{ text: 'Le chat dort sur le lit. Le chien court dans la cour. '.repeat(10), lang: 'fr' }]); assert.ok(fr.score! > 80, String(fr.score)); assert.equal(ease([{ text: 'Short text.', lang: 'en' }]).score, null);
});
test('no text makes it slow', () => {
  const begun = performance.now(); for (const s of ['a '.repeat(6000), '('.repeat(6000), 'he have '.repeat(2000), ',;'.repeat(1500), "l'a de le ".repeat(1500), 'x'.repeat(15000), ' '.repeat(9000), 'est aimé par le '.repeat(1000)]) for (const l of ['en', 'fr', 'other'] as const) { const t0 = performance.now(); proof(s, l); const ms = performance.now() - t0; assert.ok(ms < 1500, `${l} ${s.slice(0, 10)} ${Math.round(ms)} ms`); } assert.ok(performance.now() - begun < 20000);
});
