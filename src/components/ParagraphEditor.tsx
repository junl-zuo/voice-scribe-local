import React, { useEffect, useRef } from 'react';

interface ParagraphEditorProps {
  value: string;
  readOnly?: boolean;
  className?: string;
  placeholder?: string;
  onChange: (nextText: string) => void;
  onSelectionChange: (start: number, end: number) => void;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function textToHtml(text: string): string {
  if (!text) {
    return '<p><br></p>';
  }
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return lines.map((line) => `<p>${line.length > 0 ? escapeHtml(line) : '<br>'}</p>`).join('');
}

function extractPlainText(root: HTMLElement): string {
  const paragraphs: string[] = [];
  const children = Array.from(root.childNodes);

  if (children.length === 0) return '';

  for (const child of children) {
    if (child.nodeType === Node.TEXT_NODE) {
      paragraphs.push(child.textContent || '');
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as HTMLElement;
      // If a <p> only contains a <br>, it represents an empty line
      if (el.tagName === 'BR') {
        paragraphs.push('');
      } else {
        const txt = (el.textContent || '').replace(/\u00a0/g, ' ');
        paragraphs.push(txt);
      }
    }
  }

  // Single empty <p><br></p> means empty document
  if (paragraphs.length === 1 && paragraphs[0] === '') {
    return '';
  }

  return paragraphs.join('\n');
}

function getLinearOffset(root: HTMLElement, targetNode: Node, targetOffset: number): number {
  let offset = 0;
  const blocks = Array.from(root.childNodes);

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (i > 0) offset += 1; // newline between paragraphs

    if (block === targetNode) {
      if (block.nodeType === Node.TEXT_NODE) {
        return offset + targetOffset;
      }
      // targetNode is the <p> element itself; targetOffset is child index
      const childNodes = Array.from(block.childNodes);
      for (let c = 0; c < Math.min(targetOffset, childNodes.length); c++) {
        offset += (childNodes[c].textContent || '').length;
      }
      return offset;
    }

    if (block.contains(targetNode)) {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        if (node === targetNode) {
          return offset + targetOffset;
        }
        offset += (node.textContent || '').length;
        node = walker.nextNode();
      }
      return offset;
    }

    offset += (block.textContent || '').length;
  }

  return offset;
}

export const ParagraphEditor: React.FC<ParagraphEditorProps> = ({
  value,
  readOnly = false,
  className = '',
  placeholder = '',
  onChange,
  onSelectionChange
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const composingRef = useRef(false);
  const lastRenderedValueRef = useRef<string | null>(null);

  // Sync external value changes (chapter switch, voice insert, AI polish, one-click format)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (composingRef.current) return;

    const prevText = lastRenderedValueRef.current || '';
    const currentDomText = extractPlainText(el);
    if (lastRenderedValueRef.current === value && currentDomText === value) {
      return;
    }

    const wasAppendedAtEnd =
      prevText.length > 0 && value.length > prevText.length && value.startsWith(prevText);

    el.innerHTML = textToHtml(value);
    lastRenderedValueRef.current = value;

    // When voice/AI appends text at the bottom of a long chapter, smoothly keep it in view
    if (wasAppendedAtEnd && document.activeElement !== el) {
      const scrollHost = el.closest('.doc-editor-wrap');
      if (scrollHost) {
        const distFromBottom =
          scrollHost.scrollHeight - scrollHost.scrollTop - scrollHost.clientHeight;
        if (distFromBottom < 360) {
          scrollHost.scrollTo({ top: scrollHost.scrollHeight, behavior: 'smooth' });
        }
      }
    }
  }, [value]);

  const emitSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return;

    const start = getLinearOffset(el, range.startContainer, range.startOffset);
    const end = getLinearOffset(el, range.endContainer, range.endOffset);
    onSelectionChange(Math.min(start, end), Math.max(start, end));
  };

  const handleInput = () => {
    if (readOnly || composingRef.current) return;
    const el = editorRef.current;
    if (!el) return;
    const nextText = extractPlainText(el);
    lastRenderedValueRef.current = nextText;
    onChange(nextText);
    emitSelection();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (readOnly) return;
    e.preventDefault();
    const raw = e.clipboardData.getData('text/plain');
    if (!raw) return;
    const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    // Insert as plain text and immediately normalize DOM paragraphs if multi-line
    document.execCommand('insertText', false, normalized);
    if (normalized.includes('\n')) {
      const el = editorRef.current;
      if (el) {
        const cleanText = extractPlainText(el);
        lastRenderedValueRef.current = cleanText;
        el.innerHTML = textToHtml(cleanText);
        onChange(cleanText);
      }
    }
  };

  const isEmpty = !value.trim();

  return (
    <div className="paragraph-editor-wrap">
      {isEmpty && placeholder && (
        <div className={`paragraph-placeholder ${className}`}>{placeholder}</div>
      )}
      <div
        ref={editorRef}
        className={`paragraph-editor ${className}`}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        spellCheck={false}
        onInput={handleInput}
        onPaste={handlePaste}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={() => {
          composingRef.current = false;
          handleInput();
        }}
        onMouseUp={emitSelection}
        onKeyUp={emitSelection}
      />
    </div>
  );
};
