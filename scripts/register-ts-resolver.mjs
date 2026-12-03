// Lets `node --test` import the app's pure TypeScript files, which use extensionless relative
// imports (what Metro and tsc expect). Node's own type stripping handles the types.
//   node --import ./scripts/register-ts-resolver.mjs --test scripts/understand-query.test.mjs
import { register } from "node:module";

const hooks = `
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (specifier.startsWith(".") && !/\\.[a-z]+$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    throw error;
  }
}
`;

register("data:text/javascript," + encodeURIComponent(hooks));
