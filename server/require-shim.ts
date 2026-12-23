import { createRequire } from "node:module";

// O AWS SDK traz módulos CommonJS, e o pacote do plugin é um único ESM: sem `require`, o bundle
// falha ao carregar. Precisa ser o primeiro import do servidor.
globalThis.require ??= createRequire(import.meta.url);
