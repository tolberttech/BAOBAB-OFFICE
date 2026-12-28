import type { Editor } from '@tiptap/core';
import { t } from '../i18n.ts';
import { Button, Dialog } from '../ui/kit.tsx';

const GROUPS: [string, string][] = [
  ['Money', '₦ ₵ ₣ £ € $ ¥ ₹ ₿ ¢ ‰ %'], ['African letters', 'Ɛ ɛ Ɔ ɔ Ŋ ŋ Ɖ ɖ Ɗ ɗ Ɓ ɓ Ƙ ƙ Ƒ ƒ Ɣ ɣ Ʋ ʋ Ẹ ẹ Ọ ọ Ṣ ṣ Ị ị Ụ ụ Ɩ ɩ Ʊ ʊ Ǝ ǝ Ɲ ɲ Ƴ ƴ ʼ ǀ ǁ ǂ ǃ'],
  ['Letters with accents', 'À à Á á Â â Ã ã Ä ä Ç ç È è É é Ê ê Ë ë Ì ì Í í Î î Ï ï Ñ ñ Ò ò Ó ó Ô ô Õ õ Ö ö Ù ù Ú ú Û û Ü ü Ÿ ÿ Œ œ Æ æ ß'],
  ['Numbers and signs', '± × ÷ = ≠ ≈ < > ≤ ≥ √ ∞ ∑ ∏ ∫ ∂ ∆ π µ Ω α β γ δ θ λ σ φ ° ¹ ² ³ ⁴ ½ ¼ ¾ ⅓ ⅔ ∈ ∉ ⊂ ∪ ∩ ∀ ∃ ∅'],
  ['Arrows and marks', '← → ↑ ↓ ↔ ⇐ ⇒ ⇔ ✓ ✔ ✗ ✘ ★ ☆ ● ○ ■ □ ▲ ▼ ◆ ☐ ☑ ☎ ✉'], ['Writing', '– — … “ ” ‘ ’ « » ‹ › • · § ¶ † ‡ © ® ™ № ª º ¿ ¡'],
];
export const Symbols = ({ editor, onClose }: { editor: Editor; onClose: () => void }) => (
  <Dialog title={t('Symbols')} onClose={onClose}><div className="symbols">{GROUPS.map(([name, all]) => <section key={name} aria-label={t(name)}><h3>{t(name)}</h3><div>{all.split(' ').map((c) => <button type="button" key={c} onClick={() => editor.commands.insertContent({ type: 'text', text: c })}>{c}</button>)}</div></section>)}</div><footer><Button look="primary" onClick={onClose}>{t('Done')}</Button></footer></Dialog>
);
