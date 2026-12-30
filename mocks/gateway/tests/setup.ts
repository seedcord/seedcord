import mongoose from 'mongoose';
import { vi } from 'vitest';

vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);
