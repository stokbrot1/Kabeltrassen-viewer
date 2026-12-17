// Vitest setup: the opening book is loaded lazily in the app; tests use it synchronously.
import { loadBook } from './scoring/book';

await loadBook();
