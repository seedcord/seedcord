'use client';

import { SignatureSelector } from '#components/docs/entity/signatures/SignatureSelector';
import { useActiveSignatureList } from '#components/docs/entity/utils/useActiveSignatureList';

import type { FunctionSignatureModel } from '#lib/docs/types';
import type { ReactElement } from 'react';

export function FunctionSignaturesInline({
    signatures
}: {
    signatures: readonly FunctionSignatureModel[];
}): ReactElement | null {
    const [activeSignatureId, setActiveSignatureId] = useActiveSignatureList(signatures);
    if (signatures.length === 0) return null;
    return (
        <div>
            <SignatureSelector
                signatures={signatures}
                activeSignatureId={activeSignatureId}
                onChange={setActiveSignatureId}
                legend={signatures.length === 1 ? 'Signature' : 'Overloads'}
            />
        </div>
    );
}
