import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useId, useRef } from "react";
import { announcementTextDocument } from "./announcement-text";
import type { AnnouncementText } from "./announcement-text";

const extensions = [
  StarterKit.configure({
    blockquote: false,
    code: false,
    codeBlock: false,
    heading: { levels: [2] },
    horizontalRule: false,
    italic: false,
    link: false,
    strike: false,
    underline: false,
  }),
];

type Props = {
  value: AnnouncementText;
  onChange: (value: AnnouncementText) => void;
};

export default function AnnouncementTextEditor({ value, onChange }: Props) {
  const labelId = useId();
  const lastValue = useRef(value);
  const editor = useEditor({
    content: announcementTextDocument(value),
    extensions,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "announcement-text-input",
        role: "textbox",
        "aria-labelledby": labelId,
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor }) => {
      const next = editor.getJSON();
      lastValue.current = next;
      onChange(next);
    },
  });
  const active = useEditorState({
    editor,
    selector: ({ editor }) => editor && ({
      normal: editor.isActive("paragraph"),
      heading: editor.isActive("heading"),
      bold: editor.isActive("bold"),
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      inList: editor.isActive("listItem"),
      empty: editor.isEmpty,
    }),
  });
  useEffect(() => {
    if (!editor || lastValue.current === value) return;
    editor.commands.setContent(announcementTextDocument(value), { emitUpdate: false });
    lastValue.current = value;
  }, [editor, value]);

  return (
    <div className="field-block">
      <span className="field-label" id={labelId}>Fließtext</span>
      <div className="announcement-text-editor">
        <div className="announcement-text-actions" role="group" aria-label="Textformatierung">
          <button type="button" aria-pressed={active?.normal ?? false} disabled={!editor}
            onClick={() => editor?.chain().focus().setParagraph().run()}>Normal</button>
          <button type="button" aria-pressed={active?.heading ?? false} disabled={!editor || active?.inList}
            onClick={() => editor?.chain().focus().setHeading({ level: 2 }).run()}>Groß</button>
          <button type="button" aria-pressed={active?.bold ?? false} disabled={!editor}
            onClick={() => editor?.chain().focus().toggleBold().run()}><strong>Fett</strong></button>
          <button type="button" aria-pressed={active?.bulletList ?? false} disabled={!editor}
            aria-label="Liste mit Strichen"
            onClick={() => editor?.chain().focus().toggleBulletList().run()}>– Liste</button>
          <button type="button" aria-pressed={active?.orderedList ?? false} disabled={!editor}
            aria-label="Nummerierte Liste"
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}>1. Liste</button>
        </div>
        <div className="announcement-text-surface">
          {active?.empty && <span className="announcement-text-placeholder" aria-hidden="true">Text für Seite 2</span>}
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
