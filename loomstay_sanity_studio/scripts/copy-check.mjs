// Layer 1 of the "invents nothing" check for generated stay copy (Plan 09). Deterministic, no model.
// checkCopy(facts, {summary, description, highlights}) -> {ok, violations: [{rule, text}]}
// The logic lives in the app's server module so the script and the host stay routes share one copy.
export {allowedFor, checkCopy} from '../../src/features/stays/server/stay-copy.ts'
