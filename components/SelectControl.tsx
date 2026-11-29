import type { ComponentPropsWithoutRef } from 'react';
import { ChevronDown } from 'lucide-react';

export default function SelectControl(props: Omit<ComponentPropsWithoutRef<'select'>, 'className'>) {
  return (
    <span className="relative block">
      <select {...props} className="block w-full appearance-none rounded-lg border border-neutral-700 bg-neutral-900 py-2.5 pl-3 pr-10 text-sm text-white focus-visible:border-yellow-400 focus-visible:outline-none disabled:opacity-60" />
      <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-300" />
    </span>
  );
}
