import { cn } from '@seedcord/ui';

import { MemberDetailGroup } from '#components/docs/entity/member/MemberDetailGroup';

import type { TypeModel } from '#lib/docs/types';
import type { ReactElement } from 'react';

export function renderType(model: TypeModel): ReactElement {
    return (
        <div className={cn('space-y-6')}>
            {model.typeParameters.length > 0 ? (
                <MemberDetailGroup items={model.typeParameters} prefix="typeParameter" />
            ) : null}
        </div>
    );
}
