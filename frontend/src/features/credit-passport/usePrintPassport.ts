import { useCallback, useEffect, useRef } from 'react';

// Printing also works from the browser menu, so this listens to the print events
// and does not depend on the button.
export function usePrintPassport(businessName: string | undefined) {
  const documentRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!businessName) return;
    let opened: HTMLDetailsElement[] = [];
    let oldTitle: string | null = null;

    const beforePrint = () => {
      if (oldTitle !== null) return;
      opened = Array.from(
        documentRef.current?.querySelectorAll<HTMLDetailsElement>('details:not([open])') ?? [],
      );
      opened.forEach((item) => {
        item.open = true;
      });
      // the browser suggests the page title as the PDF file name
      oldTitle = document.title;
      document.title = `Credit Passport - ${businessName}`;
    };

    const afterPrint = () => {
      opened.forEach((item) => {
        item.open = false;
      });
      opened = [];
      if (oldTitle !== null) document.title = oldTitle;
      oldTitle = null;
    };

    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    return () => {
      afterPrint();
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
    };
  }, [businessName]);

  const print = useCallback(() => window.print(), []);
  return { documentRef, print };
}
