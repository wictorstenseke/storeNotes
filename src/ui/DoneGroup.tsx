import { CheckIcon } from 'lucide-react';
import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { Item } from '../domain/types';
import { useSlide } from './useSlide';
import { Button } from '@/components/ui/button';

type Props = { items: Item[]; onUncheck(id: string): void; onClear(): void };

export function DoneGroup({ items, onUncheck, onClear }: Props) {
  const slide = useSlide<HTMLDivElement>();
  // Clearing is confirmed in a dialog, away from the button: the button moves as
  // lines come and go, so a second press in the same place proves nothing.
  const [confirming, setConfirming] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="mt-2 bg-field/40 py-3 sm:mx-2 sm:rounded-lg">
      <div ref={slide.ref}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="checkbox"
            aria-checked
            aria-label={`Avmarkera ${item.text}`}
            className="flex min-h-[32px] w-full items-start gap-2.5 px-5 text-left sm:px-3"
            onClick={() => onUncheck(item.id)}
          >
            <span className="mt-[5px] grid size-[22px] shrink-0 place-items-center rounded-full bg-done text-white">
              <CheckIcon className="size-3.5" strokeWidth={3} />
            </span>
            <span className="py-[5px] text-[16px] leading-[22px] text-ink-2">{item.text}</span>
          </button>
        ))}
      </div>
      <Button
        variant="outline"
        size="sm"
        className="ml-5 mt-2 bg-page sm:ml-3"
        onClick={() => setConfirming(true)}
      >
        Rensa klara
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rensa klara varor?</AlertDialogTitle>
            <AlertDialogDescription>
              Alla avbockade varor i listan tas bort.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Avbryt</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirming(false);
                onClear();
              }}
            >
              Rensa
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
