import { cn } from 'cn';
import { X } from 'lucide-react';

import { Kbd } from '#src/hotkeys/Kbd';
import { Icon } from '#src/icons/Icon';

import { Button } from './Button';

import type { ReactElement } from 'react';

// phones don't have an Esc key
export function CloseControls({ onClose, label }: { onClose: () => void; label: string }): ReactElement {
    return (
        <>
            <Button
                variant="ghost"
                size="none"
                onClick={onClose}
                aria-label={label}
                className={cn(
                    'text-subtle relative border-0 hover:bg-transparent hover:text-(--text) sm:hidden',
                    'after:absolute after:-inset-2.5'
                )}
            >
                <Icon icon={X} size={16} aria-hidden />
            </Button>
            <Button
                variant="ghost"
                size="none"
                onClick={onClose}
                aria-label={label}
                className={cn('group hidden hover:bg-transparent sm:inline-flex')}
            >
                <Kbd className={cn('uppercase group-hover:text-(--text)')}>Esc</Kbd>
            </Button>
        </>
    );
}
