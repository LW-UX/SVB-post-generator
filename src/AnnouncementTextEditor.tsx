import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useId, useRef } from "react";
import type { KeyboardEvent } from "react";
import type { Editor } from "@tiptap/react";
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

const formats = [
  { id: "paragraph", icon: "A", label: "Normaltext" },
  { id: "heading", icon: "A", label: "Große Überschrift" },
  { id: "bulletList", icon: "–", label: "Liste mit Strichen" },
  { id: "orderedList", icon: "1.", label: "Nummerierte Liste" },
] as const;

type Format = typeof formats[number]["id"];

function currentFormat(editor: Editor): Format {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const type = $from.node(depth).type.name;
    if (type === "bulletList" || type === "orderedList") return type;
  }
  return $from.parent.type.name === "heading" ? "heading" : "paragraph";
}

type Props = {
  value: AnnouncementText;
  onChange: (value: AnnouncementText) => void;
  label?: string;
  placeholder?: string;
};

export default function AnnouncementTextEditor({
  value,
  onChange,
  label = "Fließtext",
  placeholder = "Text für Seite 2",
}: Props) {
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
      format: currentFormat(editor),
      bold: editor.isActive("bold"),
      empty: editor.isEmpty,
    }),
  });
  useEffect(() => {
    if (!editor || lastValue.current === value) return;
    editor.commands.setContent(announcementTextDocument(value), { emitUpdate: false });
    lastValue.current = value;
  }, [editor, value]);

  const format = active?.format ?? "paragraph";

  function changeFormat(next: Format, focusEditor: boolean) {
    if (!editor) return;
    const chain = editor.chain();
    if (focusEditor) chain.focus();
    if (next === "paragraph" || next === "heading") {
      chain.clearNodes();
      if (next === "heading") chain.setHeading({ level: 2 });
    } else if (currentFormat(editor) !== next) {
      if (next === "bulletList") chain.toggleBulletList();
      else chain.toggleOrderedList();
    }
    chain.run();
  }

  function handleFormatKeys(event: KeyboardEvent<HTMLButtonElement>) {
    const current = formats.findIndex((option) => option.id === format);
    const last = formats.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowUp":
        next = current === 0 ? last : current - 1;
        break;
      case "ArrowRight":
      case "ArrowDown":
        next = current === last ? 0 : current + 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    changeFormat(formats[next].id, false);
    event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
  }

  return (
    <div className="field-block">
      <span className="field-label" id={labelId}>{label}</span>
      <div className="announcement-text-editor">
        <div className="announcement-text-actions" role="group" aria-label="Textformatierung">
          <div
            className="announcement-text-formats"
            role="radiogroup"
            aria-label="Absatzformat"
          >
            {formats.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                data-format={option.id}
                aria-checked={format === option.id}
                aria-label={option.label}
                title={option.label}
                tabIndex={format === option.id ? 0 : -1}
                disabled={!editor}
                onMouseDown={(event) => event.preventDefault()}
                onKeyDown={handleFormatKeys}
                onClick={(event) => changeFormat(option.id, event.detail > 0)}
              >
                <span aria-hidden="true">
                  {option.icon}
                </span>
              </button>
            ))}
          </div>
          <button
            className="announcement-text-bold"
            type="button"
            aria-label="Fett"
            title="Fett"
            aria-pressed={active?.bold ?? false}
            disabled={!editor}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <strong aria-hidden="true">B</strong>
          </button>
        </div>
        <div className="announcement-text-surface">
          {active?.empty && <span className="announcement-text-placeholder" aria-hidden="true">{placeholder}</span>}
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
