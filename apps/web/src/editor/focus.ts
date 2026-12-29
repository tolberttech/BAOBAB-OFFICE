import { commands, Extension } from '@tiptap/core';

/**
 * The editor's own `focus` waits for the next picture on the screen. On a slow computer that is long enough to lose the
 * first letters someone types after pressing a button. This one gives the focus back at once: as soon as the change is
 * made and the dialog it came from is gone, and before the next key.
 */
export const FocusNow = Extension.create({
  name: 'focusNow',
  addCommands() {
    return { focus: (position, options) => (props) => {
      const done = commands.focus(position, options)(props), { editor, dispatch } = props;
      if (done && dispatch && position !== false) queueMicrotask(() => queueMicrotask(() => { if (!editor.isDestroyed && !editor.view.hasFocus()) editor.view.focus(); }));
      return done;
    } };
  },
});
