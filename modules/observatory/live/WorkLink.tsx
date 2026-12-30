import type { ComponentProps } from 'react';

// A workspace history update can cancel a pending App Router transition while
// evidence loads. Let the browser own navigation from the office to a review or run.
export function WorkLink(props: ComponentProps<'a'> & { href: string }) {
  return <a {...props} />;
}
