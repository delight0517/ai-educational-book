import clsx from 'clsx';
import React, { useCallback, useEffect, useRef, useImperativeHandle, forwardRef } from 'react';

interface TextEditorProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onSave?: () => void;
  onEscape?: () => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  spellCheck?: boolean;
  disabled?: boolean;
  maxRows?: number;
  minRows?: number;
  autoResize?: boolean;
  ariaLabel?: string;
  onSelect?: (start: number, end: number) => void;
  onCompositionStart?: () => void;
  onCompositionEnd?: (value: string) => void;
}

export interface TextEditorRef {
  focus: () => void;
  blur: () => void;
  getValue: () => string;
  setValue: (value: string) => void;
  getElement: () => HTMLTextAreaElement | null;
}

const TextEditor = forwardRef<TextEditorRef, TextEditorProps>(
  (
    {
      value,
      onChange,
      onBlur,
      onSave,
      onEscape,
      placeholder,
      className,
      autoFocus = false,
      spellCheck = false,
      disabled = false,
      maxRows,
      minRows = 1,
      autoResize = true,
      ariaLabel,
      onSelect,
      onCompositionStart,
      onCompositionEnd,
    },
    ref,
  ) => {
    const editorRef = useRef<HTMLTextAreaElement>(null);
    const resizeRafRef = useRef<number | null>(null);

    const adjustHeight = useCallback(() => {
      if (!editorRef.current) return;
      editorRef.current.style.height = 'auto';
      const scrollHeight = editorRef.current.scrollHeight;

      const computedLineHeight = parseInt(getComputedStyle(editorRef.current).lineHeight) || 20;
      const maxHeight = maxRows ? computedLineHeight * maxRows : Infinity;
      const minHeight = computedLineHeight * minRows;

      const finalHeight = Math.min(Math.max(scrollHeight, minHeight), maxHeight);
      editorRef.current.style.height = `${finalHeight}px`;
    }, [maxRows, minRows]);

    const scheduleAdjustHeight = useCallback(() => {
      if (resizeRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(resizeRafRef.current);
      }
      if (typeof requestAnimationFrame === 'function') {
        resizeRafRef.current = requestAnimationFrame(() => {
          resizeRafRef.current = null;
          adjustHeight();
        });
      } else {
        adjustHeight();
      }
    }, [adjustHeight]);

    useEffect(() => {
      return () => {
        if (resizeRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(resizeRafRef.current);
          resizeRafRef.current = null;
        }
      };
    }, []);

    useImperativeHandle(ref, () => ({
      focus: () => {
        editorRef.current?.focus();
      },
      blur: () => {
        editorRef.current?.blur();
      },
      getValue: () => {
        return editorRef.current?.value || '';
      },
      setValue: (newValue: string) => {
        if (editorRef.current) {
          editorRef.current.value = newValue;
          if (autoResize) scheduleAdjustHeight();
        }
      },
      getElement: () => editorRef.current,
    }));

    useEffect(() => {
      if (autoFocus && editorRef.current) {
        editorRef.current.focus();
      }
    }, [autoFocus]);

    useEffect(() => {
      if (autoResize && editorRef.current) {
        if (editorRef.current.value !== value) {
          editorRef.current.value = value;
        }
        scheduleAdjustHeight();
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      if (autoResize) scheduleAdjustHeight();
      onChange(e.target.value);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Escape' && onEscape) {
        onEscape();
        return;
      }

      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && onSave) {
        e.preventDefault();
        onSave();
        return;
      }
    };

    return (
      <textarea
        ref={editorRef}
        className={clsx(
          'textarea textarea-ghost min-h-[1em] resize-none outline-hidden!',
          'inset-0 w-full rounded-none border-0 bg-transparent p-0',
          'content font-size-sm',
          className,
        )}
        // Read Aloud stops following the voice while a note editor has focus.
        data-note-editor=''
        dir='auto'
        rows={minRows}
        spellCheck={spellCheck}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={handleChange}
        onBlur={onBlur}
        onKeyDown={handleKeyDown}
        onSelect={(event) =>
          onSelect?.(event.currentTarget.selectionStart, event.currentTarget.selectionEnd)
        }
        onCompositionStart={onCompositionStart}
        onCompositionEnd={(event) => onCompositionEnd?.(event.currentTarget.value)}
        defaultValue={value}
        placeholder={placeholder || ''}
      />
    );
  },
);

TextEditor.displayName = 'TextEditor';

export default TextEditor;
