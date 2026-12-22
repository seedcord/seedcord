import type { Types } from 'mongoose';

/**
 * A document with Mongoose's default `_id`. {@link MongooseService} uses it when you don't pass a document type.
 * Your own interface doesn't need to extend it because Mongoose adds the same `_id` to any type without one.
 */
export interface MongooseDocument {
    _id: Types.ObjectId;
}
