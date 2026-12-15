import mongoose from 'mongoose';
import { expectTypeOf } from 'vite-plus/test';

import { RegisterMongooseService } from '#src/decorators/RegisterMongooseService';
import { MongooseService } from '#src/MongooseService';

import type { MongooseDocument } from '#src/types/MongooseDocument';
import type { MongooseServices } from '#src/types/MongooseServices';

interface IOrder extends MongooseDocument<string> {
    total: number;
}

const orderSchema = new mongoose.Schema<IOrder>({ _id: String, total: Number });

class Orders extends MongooseService<IOrder> {
    public static schema = orderSchema;
}

// the row that seedcord codegen writes for this plugin
declare module '@seedcord/core/plugin' {
    interface PluginTypes {
        '@seedcord/plugin-mongoose': { services: { orders: typeof Orders } };
    }
}

@RegisterMongooseService('orders')
class RegistersGenerated extends MongooseService<IOrder> {
    public static schema = orderSchema;
}

// @ts-expect-error codegen found no invoices service
@RegisterMongooseService('invoices')
class Unknown extends MongooseService<IOrder> {
    public static schema = orderSchema;
}

void RegistersGenerated;
void Unknown;

expectTypeOf<MongooseServices['orders']>().toEqualTypeOf<Orders>();

declare const service: MongooseService;
expectTypeOf(service.model.findOne().lean().exec())
    .resolves.exclude<null>()
    .toHaveProperty('_id')
    .toEqualTypeOf<mongoose.Types.ObjectId>();

declare const orders: MongooseServices['orders'];
expectTypeOf(orders.model.findOne().lean().exec())
    .resolves.exclude<null>()
    .toHaveProperty('_id')
    .toEqualTypeOf<string>();
