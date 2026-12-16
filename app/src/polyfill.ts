// The CODEPIN SDK uses Node's Buffer. Loaded before everything else.
import { Buffer } from "buffer";
(globalThis as { Buffer?: unknown }).Buffer ??= Buffer;
