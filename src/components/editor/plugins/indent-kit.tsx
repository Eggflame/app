"use client";

import { IndentPlugin } from "@platejs/indent/react";
import { KEYS } from "platejs";

const escaped = new WeakSet<object>();

export const IndentKit = [
  IndentPlugin.configure({
    inject: {
      targetPlugins: [
        ...KEYS.heading,
        KEYS.p,
        KEYS.blockquote,
        KEYS.codeBlock,
        KEYS.toggle,
        KEYS.img,
      ],
    },
    handlers: {
      onBlur: ({ editor }) => {
        escaped.delete(editor);
      },
      onKeyDown: ({ editor, event }) => {
        if (event.key !== "Escape" && event.key !== "Tab") {
          escaped.delete(editor);
        }
      },
    },
    options: {
      offset: 24,
    },
  }).overrideEditor(({ editor, tf: { escape: onEscape, tab } }) => ({
    transforms: {
      escape() {
        escaped.add(editor);
        return onEscape();
      },
      tab(options) {
        if (escaped.delete(editor)) return false;
        if (!editor.api.block()?.[0][KEYS.listType]) return false;
        return tab(options);
      },
    },
  })),
];
