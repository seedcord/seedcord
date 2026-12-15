import type { Types } from 'mongoose';

/**
 * The identifier shared by documents in a Mongoose service.
 *
 * @typeParam TId - The schema's `_id` type. Mongoose defaults to `Types.ObjectId`.
 * Use `MongooseDocument<string>` when your schema declares `_id: String`.
 */
export interface MongooseDocument<TId = Types.ObjectId> {
    /** MongoDB document identifier */
    _id: TId;
}
