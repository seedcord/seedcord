import { SeedcordErrorCode } from '@seedcord/errors';
import mongoose from 'mongoose';
import { describe, it, expect, expectTypeOf, vi } from 'vite-plus/test';

import { RegisterMongooseService } from '#src/decorators/RegisterMongooseService';
import { MongooseService } from '#src/MongooseService';

import type { MongooseDocument } from '#src/types/MongooseDocument';

interface IUser extends MongooseDocument {
    username: string;
}

declare module '#src/types/MongooseServices' {
    interface MongooseServices {
        users: WithSchema;
        products: WithProducts;
    }
}

@RegisterMongooseService('users')
class WithSchema extends MongooseService<IUser> {
    public static schema = new mongoose.Schema<IUser>({ username: { type: String, required: true } });
    public findUser(): void {}
}

@RegisterMongooseService('products')
class WithProducts extends MongooseService<IUser> {
    public static schema = new mongoose.Schema<IUser>({ username: { type: String, required: true } });
    public findProduct(): void {}
}

// @ts-expect-error decorated under 'products' while its shape matches the users service
@RegisterMongooseService('products')
class WrongKey extends MongooseService<IUser> {
    public static schema = new mongoose.Schema<IUser>({ username: { type: String, required: true } });
    public findUser(): void {}
}

void WithProducts;
void WrongKey;

@RegisterMongooseService('users', { modelName: 'app_users' })
class WithOverride extends MongooseService<IUser> {
    public static schema = new mongoose.Schema<IUser>({ username: { type: String, required: true } });
    public findUser(): void {}
}

// @ts-expect-error a service class declaring no static schema is rejected
@RegisterMongooseService('users')
class WithoutSchema extends MongooseService<IUser> {}

void WithOverride;
void WithoutSchema;

type FoundUser = NonNullable<Awaited<ReturnType<WithSchema['model']['findOne']>>>;
expectTypeOf<FoundUser>().toHaveProperty('id').toEqualTypeOf<string>();
expectTypeOf<FoundUser>().toHaveProperty('username').toEqualTypeOf<string>();

it('types the default _id like the value Mongoose creates', async () => {
    const { Mongoose, Types } = await vi.importActual<typeof mongoose>('mongoose');
    const db = new Mongoose();
    const User = db.model('User', new db.Schema({ username: String }));
    const user = new User({ username: 'ada' }).toObject();

    expect(user._id).toBeInstanceOf(Types.ObjectId);
    expectTypeOf<FoundUser['_id']>().toEqualTypeOf<typeof user._id>();
});

describe('empty override', () => {
    it('rejects an empty modelName at decoration time', () => {
        expect(() => {
            @RegisterMongooseService('users', { modelName: '' })
            class Empty extends MongooseService<IUser> {
                public static schema = new mongoose.Schema<IUser>({ username: { type: String, required: true } });
                public findUser(): void {}
            }
            void Empty;
        }).toThrow(expect.objectContaining({ code: SeedcordErrorCode.PluginMongooseModelNameMissing }));
    });
});
