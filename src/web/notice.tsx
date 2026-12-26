import { useEffect, useState } from 'react';
import styles from './App.module.css';

let show: (text: string) => void = () => {};

/** A short message that stays on screen across screens. */
export const notify = (text: string) => show(text);

export function Notice() {
  const [text, setText] = useState('');
  useEffect(() => {
    show = setText;
  }, []);
  useEffect(() => {
    if (!text) return;
    const timer = setTimeout(() => setText(''), 8000);
    return () => clearTimeout(timer);
  }, [text]);

  // A popover is drawn above open dialogs.
  const ref = (element: HTMLDivElement | null) => {
    if (element && !element.matches(':popover-open')) element.showPopover();
  };
  return (
    <div role="status" data-testid="notice">
      {text && (
        <div key={text} ref={ref} popover="manual" className={styles.notice}>
          <span>{text}</span>
          <button type="button" aria-label="Dismiss message" onClick={() => setText('')}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}
